# Memory & Privacy

## Local-First Privacy
Lumina Chatbot stores your settings, encrypted credentials, personal memory, and self-knowledge brain locally on your device inside your OS application data directory (`%APPDATA%\ai.lumina.chatbot\` on Windows, `~/Library/Application Support/ai.lumina.chatbot/` on macOS, `~/.config/ai.lumina.chatbot/` on Linux). API credentials are encrypted at rest with AES-256-GCM.

## Smart 4-Tier Selective Memory
Lumina Chatbot remembers what genuinely matters across chats without cluttering memory with random daily chatter:
1. **Identity & Biography**: Your name and background (e.g., `"My name is ..."`, `"I study ..."`, `"I work as ..."`) save immediately and update cleanly in-place.
2. **Pinned Facts & Style Rules**: Explicitly tell Lumina Chatbot `"Remember that ..."` or `"Always explain with ..."` to pin permanent facts or response preferences.
3. **Engagement-Scored Interests & Projects**: Casual one-off mentions are tracked quietly without cluttering permanent memory, and only graduate into long-term memory when you revisit them or express strong commitment (like your thesis or flagship project).
4. **Full Control (Update or Forget Anytime)**:
   - Say **"Forget my name"**, **"Delete my bio"**, **"Forget that I like ..."**, or **"Delete your memory"** / **"Forget everything"** to remove specific items or clear all memory.
   - When memory changes, a subtle inline **Remembered** or **Forgotten** label appears beside the response (hover to see the exact detail).
