# Research Library, PDF Evidence Clipping, Paper Graph & RAG Guide

Open the Research Library anytime via the **arXiv & PDFs** icon in the left Activity Bar or by pressing **`Ctrl + 2`**.

## Searching Academic Papers & Uploading Local Files
1. **Search Online (Paper Search tab)**: Select a source (**All Free Sources**, **arXiv Preprints**, **OpenAlex Scholar**, or **Semantic Scholar**), filter by faculty, press **`/`** to focus search, and press **Enter**. Click **Read PDF** to view inline or **Ingest & Embed** to save and index chunks into local PostgreSQL.
2. **Upload Local PDFs, Markdown & TXT**: Click **Upload PDF / MD** in the header — or simply drag and drop `.pdf`, `.md`, or `.txt` files anywhere onto the Library window — to parse, chunk, and embed them locally offline.
3. **Offline Library tab**: View all locally indexed papers, open offline PDFs without internet, place paper cards onto the Whiteboard, or delete papers.
4. **Upload & Notes tab**: Paste thesis chapters, lecture notes, or raw excerpts to tokenize and embed directly into PostgreSQL.

## Side-by-Side PDF Reader & Page-Linked Evidence Clipping
How to clip quotes, claims, metrics, or code from a PDF straight onto the Whiteboard with exact page deep-linking:
1. Open any online or offline paper in the right-side **PDF Reader** pane (drag the divider to resize smoothly; double-click the divider to reset).
2. Click **Clip** in the PDF Reader header to open the **Evidence Clipper** bar.
3. Enter the **Page** number (you can also click **Jump to p.N** to verify the page), pick a card type (**Claim**, **Metric**, **Paper**, or **Code**), paste your key quote or equation, and click **Pin Evidence**.
4. Lumina switches to the Whiteboard and places a color-coded Evidence Card linked to that exact paper and page number (`p.N`).
5. **Jump Back to the Exact PDF Page**: Anytime later on the Whiteboard, select that Evidence Card and click **Open Linked PDF · p.N** (at the bottom chip, in the right-side Style Inspector, or via right-click → **Open linked PDF**) — Lumina jumps directly back to the PDF Reader scrolled to `#page=N`.

## Visual Paper Knowledge Graph & Comparison Matrix (100% Local)
Inside **arXiv & PDFs**, open the **Graph & Matrix** sub-tab to analyze your locally indexed papers with zero LLM calls and zero API keys required:
1. **Knowledge Graph view**:
   - Automatically extracts domain concepts from your local papers and connects related papers by shared keywords and faculty clusters.
   - Hover any node to highlight its connections; click a node to inspect extracted concepts, open its offline PDF, or send a single card to the Whiteboard.
   - Click **Export Graph to Whiteboard** to spawn editable Knowledge Cards and bound labeled arrows onto the Whiteboard in 1 click.
2. **Comparison Matrix view**:
   - Click paper pills along the top bar to select which local papers to compare side-by-side (Paper, Faculty & Year, Key Concepts, Core Focus, and editable Comparison Notes).
   - Click **Copy Markdown** to copy a ready-to-paste Markdown table, or click **Export Table to Whiteboard** to insert a live editable table onto the Whiteboard.

## Local PostgreSQL Setup & Database Explorer (`Ctrl + 3`)
1. Open **Settings → Migration & Database** (or click **One-Click Setup** if PostgreSQL isn't connected yet) to connect and run schema migrations for `pgvector` and full-text search tables.
2. Open **Database Explorer (`Ctrl + 3`)** to inspect tables, search rows, preview chunk text, and manage documents at scale using fast keyset pagination and virtualized rendering.

## RAG Mode (ON vs. OFF), Hybrid Search Lab & Judges
Toggle Develop Mode (`Ctrl + Shift + D`) to access full Information Retrieval controls:
- **RAG OFF (`Ctrl + Shift + R`)**: Pure 100% local PostgreSQL search — zero LLM calls, zero API key required, zero tokens consumed; matching database rows return immediately.
- **RAG ON**: Retrieves top local PostgreSQL chunks using your selected algorithm (**Hybrid**, **RRF**, **Semantic**, **BM25**, or **Keyword**), streams a grounded AI answer, displays collapsible retrieved chunks on the message, and runs **AI Judge** or **Human Judge** evaluation.
- **Search Lab (`Ctrl + 4`)**: Run a single query across all 4 algorithms simultaneously to inspect overlap (4×4 Jaccard Coherency Matrix), latency, and ranking differences side-by-side.
