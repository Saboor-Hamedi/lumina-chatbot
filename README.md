# Lumina Chatbot

Offline-capable AI research assistant and hybrid-search workspace for
Windows, macOS, and Linux. Chat with cloud or fully local LLMs over a corpus
you build yourself: ingest arXiv papers (PDFs included), chunk and embed
them into a local PostgreSQL `pgvector` index, then query with four
retrieval algorithms — dense vector, BM25, weighted hybrid, and reciprocal
rank fusion (RRF) — with an AI or human judge picking the closest result.

**Desktop app only** (Tauri). There is no hosted web version: the frontend
ships inside the app, and the backend is a local API server bundled as a
sidecar process on `127.0.0.1:3000`.

## Layout

Flat, edge-to-edge shell — no floating cards, shadows, or gaps.

```text
┌──────────────────────────────────────────────────────────────────┐ 38px
│ λ lumina-chatbot        <active thread / tab>      ─   □   ✕    │ Titlebar (+ Update button)
├────┬────────────┬──────────────────────────────────┬─────────────┤
│ A  │  Sidebar   │                                  │             │ A
│ c  │  new thread│   Chat / Search Lab / Library    │  Right      │ c
│ t  │  history   │   (main area)                    │  sidebar    │ t
│ .  │            │                                  │  (Analytics)│ .  Right activity bar
├────┴────────────┴──────────────────────────────────┴─────────────┤
│ Chat · gemini · <model> · hybrid            12 papers · 340 vec… │ Statusbar
└──────────────────────────────────────────────────────────────────┘
```

Settings is a **modal** (gear icon in the activity bar or chat header).
Its header is the main window `Titlebar` itself (38px, close button full
height), and each feature is its own component in `src/components/settings/`:
`SettingAi`, `SettingMigration`, `SettingLocalModels`, `SettingAccount`,
`SettingUpdates`, composed by `SettingContainer`.

## Releases &amp; auto-update

```bash
npm run publish -- patch --push   # bump + checks + commit + tag + push
```

`npm run publish` takes care of everything: typecheck + build, version bump
(`package.json`, `tauri.conf.json`, `Cargo.toml`), updater public-key +
GitHub endpoint injection, commit, tag, push. The tag triggers
`.github/workflows/release.yml`, which builds **signed installers and
updater artifacts for Windows, macOS (arm64 + x64), and Linux**, then
publishes a GitHub Release with `latest.json`.

Installed apps check for updates **silently** at startup (and every 6h).
When a new version is ready, an **Update** button appears in the
**titlebar**; the same flow (check / download progress / restart) is in
**Settings → App Update**.

One-time signing setup (required for updates to work):

```bash
npm run updater:keygen   # writes ~/.tauri/lumina.key (+ .pub) — back it up!
```

Then add the private key contents as the GitHub Actions secret
`TAURI_SIGNING_PRIVATE_KEY` (and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if you
set a password). `publish --push` reads the `.pub` key and injects it into
`src-tauri/tauri.conf.json` automatically. (Until then, the pubkey in the
config is a valid-format throwaway placeholder so builds don't fail —
updates simply won't verify against it.)

## Features

- **Chat with citations** — streaming SSE chat grounded in your corpus;
  each answer shows the retrieved passages behind it.
- **4 retrieval algorithms** — weighted hybrid (α·lexical + (1−α)·dense),
  RRF, dense vector (384-d cosine), BM25 (+ PostgreSQL FTS). Switch live
  and re-rank the same question instantly.
- **Search Lab** — run and compare all algorithms side by side on any query.
- **arXiv &amp; PDF library** — search arXiv, ingest papers/PDFs into the local
  index, read PDFs in-app, or add your own research notes as text.
- **AI / Human Judge** — an AI judge (or you) picks which retrieved result
  is closest to the answer, with the quoted result and rationale.
- **Providers** — Gemini, OpenRouter, DeepSeek, Anthropic, or a local daemon
  (Ollama / llama.cpp), including HuggingFace GGUF model downloads.
- **Optional sign-in** — works fully offline/local; Firebase Google sign-in
  is optional and only scopes data per user.

## Requirements

- Node.js 20+ (or Bun)
- Rust toolchain (Tauri desktop build)
- PostgreSQL with the [`pgvector`](https://github.com/pgvector/pgvector)
  extension (plus `pg_trgm`, applied by the migrations in `migration/`)
- At least one AI provider key, or a local LLM (Ollama/llama.cpp)

## Quick start

```bash
npm install --legacy-peer-deps   # or: bun install
cp .env.example .env             # PostgreSQL + at least one API key

# Create the database and apply migrations/001–003
# (or start the app and use Settings → Migration & Database one-click setup)
psql "$SQL_DB_NAME" -f migration/001_extensions.sql
psql "$SQL_DB_NAME" -f migration/002_hybrid_search_core.sql
psql "$SQL_DB_NAME" -f migration/003_users_papers_chat.sql

npm run dev          # desktop app window (Tauri; first run compiles Rust, takes a few minutes)
```

Production desktop builds (per-OS installers):

```bash
npm run tauri build  # runs: vite build + API sidecar bundling, then Tauri bundle
```

## Configuration

All configuration is via `.env` — see [`.env.example`](.env.example). In the
packaged app, place `.env` in the app-data folder (Settings → Migration shows
the active database; provider keys can also point at local daemons). The
essentials:

| Variable | Purpose |
| --- | --- |
| `PORT` | Local API port (default `3000`, loopback only) |
| `GEMINI_API_KEY` / `OPENROUTER_API_KEY` / `DEEPSEEK_API_KEY` / `ANTHROPIC_API_KEY` | Cloud AI providers (any subset) |
| `LOCAL_LLM_BASE_URL` | Local LLM daemon, default `http://127.0.0.1:11434` |
| `SQL_HOST` / `SQL_PORT` / `SQL_USER` / `SQL_PASSWORD` / `SQL_DB_NAME` | PostgreSQL/pgvector connection |
| `APP_URL` | Public URL of the app (OpenRouter referer) |

Firebase (optional sign-in) is configured in `firebase.config.json`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm run dev:tauri` | Desktop app window with live reload (Tauri; API+frontend auto-start) |
| `npm run build` | Build the frontend to `dist/` |
| `npm run build:sidecar` | Bundle the API server + Node binary as the Tauri sidecar |
| `npm run build:tauri` | Build production desktop installers (`tauri build`) |
| `npm run server` | Local API server only (`server.ts`, :3000) |
| `npm run tauri dev` / `build` | Desktop app dev / production installers |
| `npm run publish` | Release: checks + bump (+ `--push` commit/tag/push → CI builds all OSes) |
| `npm run updater:keygen` | One-time updater signing keypair generation |
| `npm run lint` | Typecheck (`tsc --noEmit`) |
| `npm run clean` | Remove build outputs and sidecar copies |

## Project structure

```text
server.ts                  Local API server (loopback :3000, no frontend serving)
index.html                 Entry page (loaded by Tauri / Vite)
migration/                 SQL: 001 extensions · 002 hybrid-search core · 003 users/papers/chat
scripts/
  dev.mjs                  Dev launcher (API + frontend)
  prepare-sidecar.mjs      Bundles server.cjs + Node binary + migrations for Tauri
  publish.mjs              Release: checks, bump, updater injection, tag/push
  updater-keygen.mjs       Updater signing keypair (one-time)
.github/workflows/release.yml   Cross-platform signed release + updater artifacts
src-tauri/                 Tauri desktop shell (frameless, updater, sidecar, capabilities)
src/
  App.tsx                  Window shell + layout + settings modal state
  main.tsx                 React entry
  index.css                Tailwind v4 theme, prose, scrollbars, select pop-in
  contexts/                Theme, Auth (optional), Updater (silent checks)
  components/
    titlebar/              Titlebar.tsx (38px, update button) · css/titlebar.css · utils/
    activitybar/           Left icon rail + WorkspaceTab type
    sidebar/               Thread history (virtualized)
    rightsidebar/          Retrieval Analytics panel
    rightactivitybar/      Right icon rail (analytics toggle)
    statusbar/             Bottom status strip
    settings/              SettingContainer (modal w/ main titlebar) + SettingAi,
                           SettingMigration, SettingLocalModels, SettingAccount, SettingUpdates
    ChatWorkspace.tsx      Chat UI + inline retrieved results & judge
    HybridSearchLab.tsx    Algorithm comparison lab
    ArxivLibrary.tsx       arXiv search, ingestion, PDF reader
    LocalModelsDashboard.tsx     Local model management
    LuminaSelect.tsx       The one select (trigger-width dropdown) · RichMarkdown · ToastHost
  db/                      Drizzle schema, pool, users
  lib/                     Firebase clients, API/SSE client, base-URL handling
  middleware/              Optional-auth middleware
  services/                Hybrid search, BM25, embeddings, arXiv, AI providers, migrations
  types/                   Shared types (lumina.ts)
```

## API overview

Served by the local API server (`server.ts`, also bundled as the sidecar);
chat streams over SSE.

- Workspace/sessions: `GET /api/bootstrap`, `GET|POST /api/sessions`,
  `PATCH|DELETE /api/sessions/:id`, `GET /api/sessions/:id/messages`
- Chat: `POST /api/chat/stream` (SSE), `POST /api/chat/retrieve`,
  `POST /api/chat/judge`, `POST /api/chat/messages/:id/judge`
- Search: `POST /api/search`, `POST /api/search/compare`, `GET /api/search/logs`
- Library: `GET /api/arxiv/search`, `GET /api/arxiv/pdf/:arxivId`,
  `GET /api/papers`, `POST /api/papers/ingest`,
  `POST /api/papers/ingest-text`, `DELETE /api/papers/:id`
- Providers: `GET /api/providers`, `POST /api/providers/local/config`,
  `POST /api/providers/local/probe`, `POST /api/providers/local/download`,
  `DELETE /api/providers/local/models/:id`, `GET /api/providers/huggingface/search`
- Database: `GET /api/db/status`, `POST /api/db/migrate`, `POST /api/db/reindex`

## Tech stack

React 19 · Vite 8 · Tailwind CSS v4 · Tauri 2 (desktop, updater, sidecar) ·
Express 4 (local API) · TypeScript · PostgreSQL + pgvector + pg_trgm
(Drizzle ORM) · Firebase Auth (optional) · Lucide icons ·
`@tanstack/react-virtual`

## License

Private project (`"private": true` in `package.json`).
