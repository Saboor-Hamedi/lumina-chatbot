# Lumina Whiteboard & Visual Diagramming Guide

Open the Whiteboard anytime by clicking the **Whiteboard** icon in the left Activity Bar or pressing **`Ctrl + 5`**.

## Drawing Shapes, Connectors, Icons & Reusable Stamps
1. **Pick a Tool**: Use the top floating toolbar (or press numeric/letter keys: `V` Select, `H` Hand/Pan, `R` Rectangle, `D` Diamond, `O` Ellipse, `T` Text, `A` Arrow, `L` Line, `P` Freedraw, `S` Sticky Note, `K` Knowledge Card, `F` Slide Frame, `E` Eraser, `G` Table). Press **`Q`** to lock the active tool for repeated drawing.
2. **Swap Shapes & Flip Arrows**: Select any shape or connector to open the single unified right-side **Style Inspector** (`I`), where you can morph shapes into rectangles, diamonds, cylinders, clouds, pills, callouts, or triangles without losing text or bindings, and flip arrow direction in 1 click.
3. **Smart Connectors & Waypoints**: Drag from a shape's glowing magnetic port to create a bound arrow that stays attached when shapes move. Drag the midpoint **`+`** handle on an arrow to add a custom bend waypoint; double-click a diamond waypoint (`◇`) to remove it.
4. **Architecture Icons & Reusable Stamps (`Shift + L`)**: Click the **Icons & Stamps** button in the top-right header to insert crisp vector architecture icons (Database, API, LLM, GPU, Vector DB, Queue, Cache, Cloud, User, Agent) or save any canvas selection as a reusable stamp.
5. **Auto-Tidy Layout**: Select connected nodes (or use the Canvas Menu `☰`) and click **Auto-tidy board layout** to arrange nodes topologically; click **Reset align & tidy** anytime to revert.

## Editable Tables (Add & Delete Specific Rows or Columns)
How to create and edit tables on the Whiteboard:
1. Select the **Table** tool from the toolbar and drag on the canvas to create an editable grid with a header row.
2. **Edit Cells**: Double-click any cell to type directly inside it.
3. **Add or Delete Any Specific Row or Column**:
   - **Via Right-Click Menu**: Right-click directly on the exact cell whose row or column you want to modify, hover or tap **Table**, and choose **Insert Row Above/Below**, **Delete This Row**, **Insert Column Left/Right**, or **Delete This Column**.
   - **Via Right-Side Style Inspector**: Select the table and use the **Table Structure** buttons in the right-side Style Inspector to add/remove rows and columns or toggle the header row.

## One-Click Diagram Themes & Custom Style Presets
How to restyle diagrams instantly:
1. Click the **Palette** icon in the Whiteboard header (or press `/` to open the Canvas Command Palette and type `themes`).
2. Choose your scope at the top of the right-side panel: **Selection** (only selected items) or **Whole board** (all unlocked items).
3. Click any of the 5 built-in themes to restyle immediately (full `Ctrl + Z` Undo supported):
   - **Academic IEEE** (clean publication figures)
   - **Blueprint** (technical CAD schematic)
   - **Dark Neon** (high-contrast cyber palette)
   - **Minimal Mono** (crisp monochrome ink)
   - **Warm Sketch** (hand-drawn studio notebook)
4. **Save Custom Style Presets**: Type a preset name under **Saved Style Presets** and click **Save** to store your current stroke, fill, font, and roughness combo permanently in local app settings (`settings.json`). Click any saved preset to apply it to selected items or set it as your active drawing style.

## Find & Replace on the Whiteboard
How to search and batch-replace text across your entire diagram:
1. Press **`Ctrl + F`** on the Whiteboard to open the floating Find & Replace bar at the top-right.
2. Type your search query to find matches across shape labels, standalone text, sticky notes, Knowledge Card titles/sources, and individual table cells (table matches display exact coordinates like `R2·C1`).
3. Click the **Aa** toggle for case-sensitive matching, and press **Enter** / **Shift + Enter** to jump between matches.
4. Click the small left chevron (`>`) to expand the **Replace** row, enter replacement text, and click **Replace** (current match) or **All** (every match on the board, fully undoable with `Ctrl + Z`).

## Canvas Version History & Snapshots
How to checkpoint and restore earlier versions of any drawing:
1. Click the **Clock (Version History)** icon in the Whiteboard header (or open Command Palette `/` → **Version History**).
2. Enter an optional checkpoint name (e.g., `"Before refactoring pipeline"`) and click **Save Checkpoint**. Snapshots are stored locally in `.lumina-history/` inside your Drawing Vault (up to 30 snapshots per drawing) with miniature SVG previews, timestamps, and item counts.
3. Click **Restore** on any snapshot to roll your canvas back. Lumina automatically creates a safety backup snapshot of your current canvas before restoring, and you can also press `Ctrl + Z` to undo.

## Local Drawing Vault, Project Board & Fullscreen Presentation Mode
- **Local Drawing Vault**: Use the center Vault switcher in the Whiteboard header to create drawings, organize drawings into project folders, switch recent drawings, or move your vault root directory anywhere on disk (default `~/Documents/lumina-chatbot`).
- **Project Board**: Click **Board** in the header to view visual thumbnail cards of all drawings grouped by project folder, search drawings, duplicate/move files, or launch multi-drawing project slideshows.
- **Fullscreen Slideshow / Presentation Mode (`Shift + P`)**: Add 16:9 Slide Frames (`F` or Display menu → **Add 16:9 Slide Frame**) and click **Display** (or press **`Shift + P`**) to present slides fullscreen. Includes arrow-key or 1-finger swipe navigation, live red/color ink annotation over slides, overview grid, auto-play, and 1-click **Export PDF Deck**.

## Touch-Screen & Stylus Support
Lumina Whiteboard is tuned for touchscreens, 2-in-1 laptops, and styluses:
- **Pinch-to-Zoom & Pan**: Use two fingers to pinch-zoom smoothly and drag the canvas simultaneously.
- **Palm-Safe Pen-Only Mode**: Enable Pen-Only draw mode when using a stylus so finger touches pan the canvas while your stylus draws cleanly.
- **Touch Editing Gestures**: Double-tap any shape, text, or table cell to edit; press and hold (~0.5s) anywhere to open the context menu; tap submenu rows (like **Table** or **Arrange**) to toggle them open; in Presentation Mode, swipe left/right with one finger to change slides.

## Importing & Exporting Diagrams
- **Import**: Open `.lumina.json` or `.excalidraw` files from the Canvas Menu (`☰`), drag-and-drop images/JSON onto the canvas, paste Mermaid/Markdown bullet lists directly (`Ctrl + V`), or click **Build from Mermaid / arXiv**.
- **Export**: Click **Export** in the top-right header to export 2× PNG, Copy PNG, Vector SVG (with optional transparent background), Mermaid flowchart code (full board or current selection), `.lumina.json`, or `.excalidraw`.
