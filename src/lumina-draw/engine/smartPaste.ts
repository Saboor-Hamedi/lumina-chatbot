import { getSelectionBounds, randomSeed, uid } from '../geometry/math';
import { measureTextBlock } from '../geometry/textMetrics';
import type { DrawElement, Point, StyleConfig } from '../types/draw';
import { parseDiagramTextToElements } from './mermaidImport';

export interface SmartPasteResult {
  kind: 'mermaid' | 'list' | 'text';
  elements: DrawElement[];
  label: string;
}

const STICKY_PALETTE = ['#fef08a', '#dbeafe', '#d1fae5', '#fce7f3', '#ede9fe'];

const BULLET_LINE_RE = /^\s*(?:[-*•]|(?:\d+[.)])|(?:-\s*\[[ xX]\]))\s+(.+)$/;
const MERMAID_HEADER_RE = /^\s*(?:flowchart|graph)\s+(?:LR|RL|TD|TB|BT)\b/i;
const EDGE_LINE_RE = /^[^-\n]{1,64}\s*(?:-->|-.->|==>|->)\s*(?:\|[^|]+\|\s*)?[^-\n]{1,64}/;

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:mermaid|text|md|markdown)?\s*\r?\n([\s\S]*?)\r?\n```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function centerElementsAt(elements: DrawElement[], centerPt: Point): DrawElement[] {
  const bounds = getSelectionBounds(elements);
  if (!bounds) return elements;
  const dx = Math.round(centerPt.x - (bounds.x + bounds.width / 2));
  const dy = Math.round(centerPt.y - (bounds.y + bounds.height / 2));
  return elements.map((el) => ({
    ...el,
    x: el.x + dx,
    y: el.y + dy,
  }));
}

function looksLikeMermaidOrQuickFlow(text: string): boolean {
  if (MERMAID_HEADER_RE.test(text)) return true;
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('%%'));
  if (lines.length === 0) return false;
  if (lines.length === 1) {
    // Quick flow shorthand like "Query -> Retrieve -> Answer"
    return (lines[0].match(/(?:-->|-.->|==>|->)/g)?.length ?? 0) >= 2;
  }
  const edgeLines = lines.filter((l) => EDGE_LINE_RE.test(l)).length;
  return edgeLines >= 2 && edgeLines / lines.length >= 0.5;
}

/**
 * Intelligently convert pasted plain clipboard text into live canvas elements:
 * 1. Mermaid / quick-flow syntax -> parsed diagram nodes, frames & connectors
 * 2. Markdown bullet / numbered lists (2-16 items) -> tidy grid of sticky notes
 * 3. Plain text / URLs / paragraphs -> auto-wrapped standalone text block
 */
export function parseSmartPasteText(
  rawText: string,
  centerPt: Point,
  styleConfig: StyleConfig
): SmartPasteResult | null {
  const cleaned = stripMarkdownFences(rawText);
  if (!cleaned) return null;

  // 1. Mermaid flowchart or quick-flow shorthand
  if (looksLikeMermaidOrQuickFlow(cleaned)) {
    const parsed = parseDiagramTextToElements(cleaned, 0, 0);
    if (parsed.elements.length > 0 && (parsed.edgeCount > 0 || MERMAID_HEADER_RE.test(cleaned))) {
      return {
        kind: 'mermaid',
        elements: centerElementsAt(parsed.elements, centerPt),
        label: `Pasted Mermaid diagram (${parsed.nodeCount} node${parsed.nodeCount === 1 ? '' : 's'}, ${parsed.edgeCount} edge${parsed.edgeCount === 1 ? '' : 's'})`,
      };
    }
  }

  // 2. Markdown bullet / numbered / checklist items -> tidy sticky note grid
  const rawLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (rawLines.length >= 2 && rawLines.length <= 16) {
    const matchedItems: string[] = [];
    for (const line of rawLines) {
      const m = line.match(BULLET_LINE_RE);
      if (m && m[1].trim()) matchedItems.push(m[1].trim());
    }
    if (matchedItems.length >= 2 && matchedItems.length / rawLines.length >= 0.75) {
      const cols = Math.min(4, matchedItems.length);
      const cardW = 210;
      const gap = 22;
      const now = Date.now();
      const measuredHeights = matchedItems.map((item) => {
        const m = measureTextBlock(item, 'sans', 15, cardW - 32);
        return Math.max(108, Math.min(220, m.height + 40));
      });

      const stickies: DrawElement[] = [];
      const rowCount = Math.ceil(matchedItems.length / cols);
      let cursorY = 0;
      for (let r = 0; r < rowCount; r += 1) {
        const startIdx = r * cols;
        const endIdx = Math.min(matchedItems.length, startIdx + cols);
        const rowH = Math.max(...measuredHeights.slice(startIdx, endIdx));
        for (let c = 0; c < endIdx - startIdx; c += 1) {
          const idx = startIdx + c;
          stickies.push({
            id: uid(),
            type: 'sticky',
            x: c * (cardW + gap),
            y: cursorY,
            width: cardW,
            height: rowH,
            angle: 0,
            seed: randomSeed(),
            strokeColor: '#1e293b',
            backgroundColor: STICKY_PALETTE[idx % STICKY_PALETTE.length],
            fillStyle: 'solid',
            strokeWidth: 1.5,
            strokeStyle: 'solid',
            roughness: 0,
            roundness: 'round',
            opacity: 100,
            text: matchedItems[idx],
            fontFamily: 'sans',
            fontSize: 15,
            textAlign: 'left',
            updatedAt: now,
          });
        }
        cursorY += rowH + gap;
      }

      return {
        kind: 'list',
        elements: centerElementsAt(stickies, centerPt),
        label: `Pasted ${stickies.length} sticky notes from list`,
      };
    }
  }

  // 3. Regular plain text / URL / paragraph -> cleanly auto-wrapped text block
  const fontFamily = styleConfig.fontFamily;
  const fontSize = styleConfig.fontSize;
  const maxWrapW = 440;
  const measured = measureTextBlock(cleaned, fontFamily, fontSize, maxWrapW);
  const wrappedText = measured.lines.join('\n');
  const textEl: DrawElement = {
    id: uid(),
    type: 'text',
    x: Math.round(centerPt.x - measured.width / 2),
    y: Math.round(centerPt.y - measured.height / 2),
    width: measured.width,
    height: measured.height,
    angle: 0,
    seed: randomSeed(),
    strokeColor: styleConfig.strokeColor,
    backgroundColor: 'transparent',
    fillStyle: styleConfig.fillStyle,
    strokeWidth: styleConfig.strokeWidth,
    strokeStyle: styleConfig.strokeStyle,
    roughness: 0,
    roundness: 'round',
    opacity: styleConfig.opacity,
    text: wrappedText,
    fontFamily,
    fontSize,
    textAlign: 'left',
    updatedAt: Date.now(),
  };

  return {
    kind: 'text',
    elements: [textEl],
    label: 'Pasted text onto canvas',
  };
}
