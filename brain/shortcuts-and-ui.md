# Lumina Chatbot Keyboard Shortcuts, Command Palette & Interface Guide

## Global Keyboard Shortcuts (Customizable in Settings)
Every global shortcut can be viewed, rebound, or reset to defaults in **Settings → Keyboard Shortcuts** (or press **`Ctrl + Shift + K`**):
- **Ctrl + K**: Open the **Global Command Palette** (jump to any chat, Vault drawing, offline paper, workspace tab, or action).
- **Ctrl + ,**: Open **Settings**.
- **Ctrl + Shift + K**: Open the **Keyboard Shortcuts** editor.
- **Ctrl + N**: Start a **New Chat Thread**.
- **Ctrl + L**: Focus the **Chat Composer** immediately from anywhere.
- **Ctrl + Shift + V**: Start or finish **Voice Input** dictation.
- **Ctrl + Shift + .**: **Stop Generating** an active streaming response.
- **Ctrl + .**: Toggle **Zen Mode** (hides sidebars and chrome for distraction-free writing or diagramming).
- **Ctrl + \\**: Toggle the **Left History Sidebar**.
- **Ctrl + B**: Toggle the **Right Retrieval Analytics Sidebar** (Develop Mode).
- **Ctrl + 1 / 2 / 3 / 4 / 5**: Switch directly to **Chat (`1`)**, **arXiv & PDFs (`2`)**, **Database Explorer (`3`)**, **Search Lab (`4`, Develop Mode)**, or **Whiteboard (`5`)**.
- **Ctrl + Shift + T**: Cycle theme (**System → Light → Dark**).
- **Ctrl + Shift + D**: Toggle **Develop Mode** (Clean Smart Mode vs. IR Research Mode).
- **Ctrl + Shift + R**: Toggle **RAG Mode** (Develop Mode).
- **Enter / Shift + Enter / Esc**: Send message (or finish voice dictation) / insert newline / cancel voice recording or close open dialogs and menus.

## Whiteboard Shortcuts
Press **`?`** on the Whiteboard anytime to view the full interactive cheat sheet:
- **`/`**: Open the **Canvas Command Palette** (search tools, architecture icons, themes, version history, templates, and exports).
- **`I`**: Toggle the unified right-side **Style Inspector**.
- **`Ctrl + F`**: Open **Find & Replace** (shapes, cards, and table cells).
- **`Shift + L`**: Toggle **Icons & Reusable Stamps Library**.
- **`Ctrl + Shift + O`**: Toggle **Layers & Groups** panel.
- **`Shift + M`**: Toggle **Minimap**.
- **`Shift + P`**: Start fullscreen **Presentation / Slideshow Mode**.
- **`'` (apostrophe)**: Cycle canvas surface (**Dots → Lines → Clean**).
- **`Shift + 1` / `Shift + 2`**: Zoom to fit all / Zoom to selection (`Ctrl + 0` resets to 100%).
- **`Ctrl + G` / `Ctrl + Shift + G`**: Group / Ungroup selection; double-click a group to edit inside it; `Ctrl + Click` deep-selects inside a group.
- **`Ctrl + Alt + C` / `Ctrl + Alt + V`**: Copy style / Paste style; **`F2`** renames a shape or group; **`Ctrl + Z` / `Ctrl + Y`** Undo / Redo.

## Island Desktop Layout & Navigation
- **Unified Island Shell**: Left Sidebar and Main Workspace float as clean rounded islands with smooth 8px resize gaps. Drag any gap to resize without squishing inner content; double-click a divider to reset its default width.
- **Clean 3-Section Left Sidebar**: Starts with a minimal **New chat** button followed by three collapsible sections—**Chats** (agent conversations), **Canvas** (local vault folders & drawings), and **PDFs** (saved papers & local PDFs)—with zero search boxes (use **`Ctrl + K`** to search across everything).
- **Single Right Panel on Whiteboard**: Style Inspector, Layers, Icons & Stamps, Diagram Themes & Presets, and Version History share one clean right-side slot so panels never clutter or overlap your canvas.
- **Lightweight Statusbar Error Indicator**: Any app warnings or errors collect quietly into a single Statusbar badge with copyable `ERR-xxxx` codes and 1-click contextual actions (such as **Open Settings**).

## Settings Sections Overview
Open **Settings** (`Ctrl + ,` or bottom-left gear icon) and use the built-in Settings search bar to jump to any option:
1. **AI & Retrieval**: Choose provider & model, save encrypted API keys, toggle Develop Mode and RAG Mode, pick search algorithm (`Hybrid`, `RRF`, `Semantic`, `BM25`, `Keyword`), alpha balance, result count, and AI/Human Judge.
2. **Keyboard Shortcuts**: Rebind any global shortcut with conflict detection and 1-click reset.
3. **Migration & Database**: Connect, create, switch, and migrate local PostgreSQL databases.
4. **Local Models**: Configure offline GGUF / local model inference settings.
5. **Appearance**: Switch Light/Dark/System theme, shell accent color, UI density, and font scale.
6. **App Update**: Check version status and apply desktop updates in 1 click.
