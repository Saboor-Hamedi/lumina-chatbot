# About Lumina Chatbot

Lumina Chatbot is a calm, 100% local, desktop-first AI assistant, research workspace, and visual whiteboard built by Saboor Hamedi. It runs natively on Windows, macOS, and Linux via Tauri + a local loopback API with zero cloud login required.

## The Five Workspaces
Navigate between workspaces using the left Activity Bar icons or keyboard shortcuts:
1. **Chat (`Ctrl + 1`)**: Primary conversational AI workspace with Markdown, LaTeX math, syntax-highlighted code blocks, zoomable Mermaid diagrams, voice input, live web/YouTube search, and 1-click **To Whiteboard** diagram sync.
2. **arXiv & PDFs (`Ctrl + 2`)**: Search free academic sources (arXiv, OpenAlex, Semantic Scholar), upload local `.pdf`/`.md`/`.txt` files, read PDFs side-by-side, clip page-linked evidence cards to the Whiteboard, and explore your local papers in the **Graph & Matrix** studio.
3. **Database Explorer (`Ctrl + 3`)**: Browse, filter, inspect, and manage your local PostgreSQL + pgvector tables and chunks with fast keyset pagination and virtualized scrolling.
4. **Search Lab (`Ctrl + 4`, Develop Mode)**: Run live side-by-side 4-algorithm retrieval benchmarks (Hybrid, RRF, Semantic, BM25/Keyword) with latency analytics and 4×4 Jaccard coherency matrices.
5. **Whiteboard (`Ctrl + 5`)**: Full hand-drawn Excalidraw-style diagramming canvas with shapes, connectors, editable tables, one-click themes, custom style presets, version history snapshots, local Drawing Vault, touchscreen/stylus support, and fullscreen slideshow presentations.

## Two Workspace Modes (Clean Mode vs. Develop Mode)
Switch modes anytime via **Settings → AI & Retrieval → Develop Mode** or press **`Ctrl + Shift + D`**:
- **Clean Mode (default, Develop Mode OFF)**: A calm, distraction-free workspace focused on Chat, Voice Input, Whiteboard, arXiv & PDFs, and personal memory.
- **Develop Mode (Develop Mode ON)**: Unlocks the full Information Retrieval evaluation suite — Search Lab, Right Retrieval Analytics sidebar (`Ctrl + B`), RAG ON/OFF toggle (`Ctrl + Shift + R`), per-message retrieved chunk drawers, and AI Judge / Human Judge scoring.

## Appearance, Density & Themes
Customize the visual look in **Settings → Appearance**:
1. **Theme**: Choose **System**, **Light**, or **Dark** (or press **`Ctrl + Shift + T`** to cycle instantly).
2. **Shell Accent**: Pick your atmospheric Island gradient backdrop (*Ocean*, *Indigo*, *Emerald*, *Amber*, or *Slate*).
3. **UI Density**: Switch between **Comfortable** and **Compact** spacing.
4. **Font Scale**: Adjust reading size between **Small**, **Medium**, and **Large**.

## Quick Scratchpad & Automatic Updates
- **Quick Scratchpad**: Open the right-side Scratchpad icon in the Right Activity Bar to jot persistent local notes (saved automatically in app-data) and send your notes straight into Chat with one click.
- **Automatic Updates**: Lumina checks for desktop releases silently in the background. When ready, a **Restart** button appears in the Titlebar and **Settings → App Update** to upgrade in one click.
