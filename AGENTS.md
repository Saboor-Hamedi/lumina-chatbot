---
description: Lumina Chatbot desktop architecture, Tauri/Windows GNU build guardrails, Island UI invariants, encrypted app-data persistence, and RAG vs. PostgreSQL semantics.
---

# Lumina Chatbot — Engineering & UI Rules

## 1. Desktop-First, 100% Local Architecture
- **Desktop app only (Tauri + local loopback API)**: Never add web-only modes (`dev:web`), cloud login popups, or Firebase (`firebase`, `firebase-admin`).
- **Encrypted App-Data Settings (never `localStorage`)**: Persist theme, active provider/model, retrieval algorithm, RAG toggle, judge mode, and AES-256-GCM encrypted API keys in OS app-data (`%APPDATA%/ai.lumina.chatbot/settings.json` via `src/services/appSettingsStore.ts`). Switching providers must automatically reload that provider's saved key (masked with a show/hide eye toggle).
- **Non-DB API routes stay DB-free**: `/api/settings`, `/api/providers*`, `/api/arxiv/search`, `/api/system/open-url`, and `/api/db/*` must never require PostgreSQL or `optionalAuth` so Settings and arXiv search always work before DB migration.

## 2. Tauri + Windows GNU (`x86_64-pc-windows-gnu`) Build Guardrails
- **MSRV & Resolver**: Keep `rust-version = "1.91"` and `resolver = "3"` in `src-tauri/Cargo.toml`.
- **Desktop-only `crate-type`**: Keep `crate-type = ["rlib"]` in `src-tauri/Cargo.toml` — never add `cdylib`/`staticlib`, which exceed MinGW's 65,535 PE DLL export ordinal limit (`export ordinal too large`).
- **Dynamic Host Triple for Sidecar**: `scripts/prepare-sidecar.mjs` and `scripts/dev.mjs` must detect the active Rust host triple via `rustc -vV` rather than hardcoding `x86_64-pc-windows-msvc`.
- **Vite Watcher Exclusions**: `vite.config.ts` must ignore `**/src-tauri/**`, `**/.env`, and `**/.env.*` in `server.watch.ignored` to prevent `EBUSY` file-lock errors and full-app reloads on config writes.
- **External Browser Launch on Windows**: Never use `window.open()` inside Tauri WebView2 or `cmd /c start` for URLs with `&` query params (such as OpenRouter OAuth PKCE). Launch via `rundll32 url.dll,FileProtocolHandler <url>` and keep `"shell:allow-open"` in `src-tauri/capabilities/default.json`.

## 3. Island Desktop UI Invariants
- **Unified Gradient Chrome + Identical Islands**: `Titlebar`, `Activitybar`, `RightActivitybar`, and `Statusbar` share the same transparent shell chrome over `.lumina-shell`'s bottom-weighted gradient backdrop. Left Sidebar, Main Workspace, and Right Analytics Sidebar all share `.lumina-island` with `8px` resize gaps.
- **Cover-Not-Shrink Resizing**: Resizable islands and the PDF reader pane must use `useIslandResize` (pointer capture + `pointer-events-none` on iframes while dragging) with a stable inner minimum width inside an `overflow-hidden` frame so resizing clips/covers instead of squishing content.
- **No Viewport Jump**: Lock `html, body, #root` to `overflow: hidden; overscroll-behavior: none` and scroll inner containers via `el.scrollTop = el.scrollHeight` — never call `scrollIntoView()` inside the desktop shell.
- **Portal Dropdowns**: All `LuminaSelect` menus render via `createPortal(..., document.body)` with fixed viewport coordinates and auto-flip upward so dropdowns never clip inside modals or show scrollbars on short lists.
- **Lightweight Global Error Menu**: Show only a single compact error badge in the Statusbar (zero layout shift). Clicking it toggles a lightweight floating popover menu anchored parallel above the Statusbar with 1-click copyable error codes (`ERR-xxxx`) and contextual action buttons (e.g., **Open Settings**).
- **Native Desktop Feel**: Disable WebView2 default right-click menu, `Ctrl+P` print, and `Ctrl+S` save-page; support `Ctrl+B` (toggle Right Analytics sidebar) and `Ctrl+L` (focus composer). Apply global thin pill scrollbars (`*::-webkit-scrollbar`) and justified prose (`.lumina-prose p, li`).

## 4. RAG vs. PostgreSQL Search & Token Discipline
- **RAG OFF = Pure Local PostgreSQL Search**: Zero LLM/AI calls, zero API key required, zero tokens consumed — returns matching local DB rows directly (expanded).
- **RAG ON = DB Retrieval + AI & Judge**: Retrieves from PostgreSQL, streams grounded AI response, shows retrieved results in a collapsed dropdown on the response, and runs AI Judge or Human Judge.
- **No Silent Auto-Seeding**: Never auto-seed starter papers into PostgreSQL on startup; the database must contain only user-ingested data.
- **Million-Chunk Scalability**: Database Explorer must use O(log N) keyset cursor pagination (`WHERE id < $cursor ORDER BY id DESC`), `pg_class.reltuples` estimates for tables >= 50k rows, and virtualized rendering (`@tanstack/react-virtual`).
- **Cheapest Default & Token Caps**: Default to the cheapest cloud model (`deepseek-flash`), cap output tokens (`max_tokens: 1024`), and limit chat history sent to LLMs (last 8 messages, older messages truncated to 1,200 chars).
