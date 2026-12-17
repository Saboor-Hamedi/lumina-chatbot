# Memory, Storage & Local-First Privacy

## 100% Local-First Privacy & Where Data Lives
Lumina Chatbot has no cloud login and stores all user data locally on your computer:
- **App Settings & Encrypted API Keys**: Stored in your OS app-data folder (`%APPDATA%\ai.lumina.chatbot\settings.json` on Windows, `~/Library/Application Support/ai.lumina.chatbot/settings.json` on macOS, `~/.config/ai.lumina.chatbot/settings.json` on Linux). All cloud API keys are encrypted at rest with **AES-256-GCM** using a local master key (never stored in browser `localStorage`).
- **Custom Whiteboard Style Presets & Scratchpad**: Persisted directly inside local `settings.json` so they survive restarts.
- **Self-Knowledge Brain**: Mirrored and locally indexed (384-d vectors + BM25) inside `<appData>/ai.lumina.chatbot/brain/index.json`.
- **Local Drawing Vault & Version History**: Your `.lumina.json` and `.excalidraw` files live in your chosen vault folder (default `~/Documents/lumina-chatbot`), with bounded version history snapshots stored privately inside `.lumina-history/`.
- **Local Research Corpus**: Your ingested papers, PDFs, and 384-d embeddings live in your local PostgreSQL database — Lumina never silently auto-seeds unwanted starter papers.

## Smart 4-Tier Selective Memory
Lumina remembers what genuinely matters across chats without cluttering memory with casual chatter:
1. **Identity & Biography**: Tell Lumina your name, studies, or role (e.g., `"My name is ..."`, `"I work as ..."`) to save and update in-place automatically.
2. **Pinned Facts & Style Rules**: Say `"Remember that ..."` or `"Always explain with ..."` to pin permanent preferences or rules.
3. **Engagement-Scored Interests & Projects**: One-off mentions stay quiet until you revisit them or express strong commitment (such as your thesis or flagship project).
4. **Full Control (Update or Forget Anytime)**:
   - Say **"Forget my name"**, **"Delete my bio"**, **"Forget that I like ..."**, or **"Delete your memory"** / **"Forget everything"** to remove items or clear memory completely.
   - Whenever memory changes, an inline **Remembered** or **Forgotten** badge appears beside the response (hover it to inspect the exact summary).
