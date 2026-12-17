# Lumina Chatbot Capabilities & Step-by-Step Workflows

Lumina Chatbot combines AI reasoning, local research retrieval, visual diagramming, and live web tools in one desktop workspace.

## Conversational Intelligence & Rich Output
- Supports deep reasoning for software architecture, coding, writing, math, and research synthesis.
- Renders rich Markdown with syntax-highlighted code blocks (with 1-click Copy), structured tables, math equations, and interactive zoomable Mermaid diagrams.
- Hover any assistant message to **Copy**, **Regenerate**, or click **To Whiteboard** / **Apply to Whiteboard** to turn the answer into an editable canvas diagram.
- Hover any of your previous messages to **Edit** and resend from that point in the conversation.

## Bidirectional Chat ↔ Whiteboard Diagram Sync
Turn conversations into diagrams and diagrams back into Chat in 1 click:
1. **Chat → Whiteboard (Mermaid blocks)**: On any rendered Mermaid diagram in Chat, click **Open in Whiteboard**, or click **Apply to Whiteboard** below the assistant message to insert live editable nodes, frames, and arrows onto the canvas.
2. **Chat → Whiteboard (Any structured answer)**: Even without a Mermaid block, click **To Whiteboard** below an assistant message to convert bulleted steps, numbered pipelines, or structured notes into editable Whiteboard elements automatically.
3. **Whiteboard → Chat (Ask Lumina)**: On the Whiteboard, select a specific subgraph (or leave nothing selected to send the whole board), then click **Ask** in the top-right header (or right-click → **Ask Lumina**). Choose **Critique**, **Expand → Mermaid**, **Implement**, or **Find related research papers** — Lumina attaches your diagram context straight into the Chat composer.

## Voice Input & Automatic Grammar Polish
How to dictate messages hands-free:
1. Click the round **Microphone** button in the Chat composer (or press **`Ctrl + Shift + V`**).
2. Speak naturally while watching the live audio waveform.
3. Press **Enter**, click the waveform, or click the checkmark (**✓**) to transcribe, clean up filler words, polish grammar, and insert the text into the composer.
4. Press **Esc** or click **✕** to cancel recording anytime.

## Live Online Discovery & Web Reading
- **YouTube Search**: Ask Lumina to find tutorials, lectures, or channels — clickable video cards appear right above the answer.
- **Web, GitHub, arXiv & Wikipedia Search**: Ask Lumina to search the web, find GitHub repos, look up papers, or inspect specific sites.
- **Direct URL Reading**: Paste any `https://` URL directly into Chat to read and summarize the page, and optionally save scraped web pages into your local PostgreSQL library.

## AI Providers & Offline Local Models
Configure providers anytime in **Settings → AI & Retrieval** or **Settings → Local Models**:
- **Cloud Providers**: Switch seamlessly between **DeepSeek** (default `deepseek-flash`), **Gemini**, **Anthropic Claude**, and **OpenRouter**. Each provider's API key is saved independently and encrypted with AES-256-GCM; switching providers automatically reloads that provider's saved key.
- **Offline Local Models**: Run local GGUF / Ollama / llama.cpp models in **Settings → Local Models** for 100% offline inference with zero cloud calls.
