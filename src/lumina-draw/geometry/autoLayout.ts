import { syncBoundConnectors } from './arrows';
import { getElementBounds } from './math';
import type { DrawElement } from '../types/draw';

const LAYOUTABLE_TYPES = new Set<DrawElement['type']>([
  'rectangle',
  'diamond',
  'ellipse',
  'sticky',
  'card',
  'text',
  'image',
]);

/**
 * Tidy & auto-layout connected diagram nodes into clean topological layers
 * (left-to-right or top-to-bottom), preserving element sizes and re-anchoring all bound arrows.
 */
export function autoLayoutElements(
  elements: DrawElement[],
  selectedIds: string[],
  direction: 'LR' | 'TB' = 'LR'
): DrawElement[] {
  const scopeIds =
    selectedIds.length >= 2
      ? new Set(selectedIds)
      : new Set(elements.filter((el) => LAYOUTABLE_TYPES.has(el.type) && !el.isLocked).map((el) => el.id));

  const nodes = elements.filter((el) => scopeIds.has(el.id) && LAYOUTABLE_TYPES.has(el.type) && !el.isLocked);
  if (nodes.length < 2) return elements;

  const nodeIds = new Set(nodes.map((n) => n.id));
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const n of nodes) {
    inDegree.set(n.id, 0);
    outgoing.set(n.id, []);
  }

  for (const el of elements) {
    if (el.type !== 'arrow' && el.type !== 'line') continue;
    const src = el.startBinding?.elementId;
    const dst = el.endBinding?.elementId;
    if (src && dst && src !== dst && nodeIds.has(src) && nodeIds.has(dst)) {
      outgoing.get(src)?.push(dst);
      inDegree.set(dst, (inDegree.get(dst) ?? 0) + 1);
    }
  }

  const hasEdges = Array.from(inDegree.values()).some((d) => d > 0);

  // Anchor top-left near original bounding box
  let anchorX = Infinity;
  let anchorY = Infinity;
  for (const n of nodes) {
    const b = getElementBounds(n);
    anchorX = Math.min(anchorX, b.x);
    anchorY = Math.min(anchorY, b.y);
  }

  const nextPos = new Map<string, { x: number; y: number }>();

  if (!hasEdges) {
    // Clean grid arrangement for disconnected cards/notes/shapes
    const cols = Math.max(2, Math.ceil(Math.sqrt(nodes.length)));
    const sorted = [...nodes].sort((a, b) => (a.y - b.y) * 0.5 + (a.x - b.x));
    const colGap = 36;
    const rowGap = 32;
    let curY = anchorY;
    for (let r = 0; r < Math.ceil(sorted.length / cols); r += 1) {
      const rowNodes = sorted.slice(r * cols, (r + 1) * cols);
      let curX = anchorX;
      let maxH = 0;
      for (const n of rowNodes) {
        nextPos.set(n.id, { x: Math.round(curX), y: Math.round(curY) });
        curX += n.width + colGap;
        maxH = Math.max(maxH, n.height);
      }
      curY += maxH + rowGap;
    }
  } else {
    // Topological BFS layering
    const layerOf = new Map<string, number>();
    const queue: string[] = [];
    for (const n of nodes) {
      if ((inDegree.get(n.id) ?? 0) === 0) {
        layerOf.set(n.id, 0);
        queue.push(n.id);
      }
    }
    if (queue.length === 0) {
      layerOf.set(nodes[0].id, 0);
      queue.push(nodes[0].id);
    }

    let steps = 0;
    while (queue.length > 0 && steps < nodes.length * 16) {
      steps += 1;
      const curr = queue.shift()!;
      const cl = layerOf.get(curr) ?? 0;
      for (const next of outgoing.get(curr) ?? []) {
        const ex = layerOf.get(next);
        if (ex === undefined || (ex < cl + 1 && cl < nodes.length)) {
          layerOf.set(next, cl + 1);
          queue.push(next);
        }
      }
    }

    for (const n of nodes) {
      if (!layerOf.has(n.id)) layerOf.set(n.id, 0);
    }

    const layers = new Map<number, DrawElement[]>();
    for (const n of nodes) {
      const l = layerOf.get(n.id) ?? 0;
      const list = layers.get(l) ?? [];
      list.push(n);
      layers.set(l, list);
    }

    const sortedLayers = Array.from(layers.keys()).sort((a, b) => a - b);
    const primaryGap = direction === 'LR' ? 76 : 64;
    const secondaryGap = 36;

    // Measure max cross-axis span to center layers nicely
    const layerCrossSpans = new Map<number, number>();
    let maxCrossSpan = 0;
    for (const l of sortedLayers) {
      const bucket = layers.get(l) ?? [];
      const span =
        bucket.reduce((acc, n) => acc + (direction === 'LR' ? n.height : n.width), 0) +
        Math.max(0, bucket.length - 1) * secondaryGap;
      layerCrossSpans.set(l, span);
      maxCrossSpan = Math.max(maxCrossSpan, span);
    }

    let primaryCursor = direction === 'LR' ? anchorX : anchorY;
    for (const l of sortedLayers) {
      const bucket = layers.get(l) ?? [];
      const crossSpan = layerCrossSpans.get(l) ?? 0;
      let crossCursor = (direction === 'LR' ? anchorY : anchorX) + (maxCrossSpan - crossSpan) / 2;
      let maxPrimarySize = 0;

      for (const n of bucket) {
        if (direction === 'LR') {
          nextPos.set(n.id, { x: Math.round(primaryCursor), y: Math.round(crossCursor) });
          crossCursor += n.height + secondaryGap;
          maxPrimarySize = Math.max(maxPrimarySize, n.width);
        } else {
          nextPos.set(n.id, { x: Math.round(crossCursor), y: Math.round(primaryCursor) });
          crossCursor += n.width + secondaryGap;
          maxPrimarySize = Math.max(maxPrimarySize, n.height);
        }
      }
      primaryCursor += maxPrimarySize + primaryGap;
    }
  }

  const moved = elements.map((el) => {
    const pos = nextPos.get(el.id);
    if (!pos) return el;
    return { ...el, x: pos.x, y: pos.y, updatedAt: Date.now() };
  });

  return syncBoundConnectors(moved, new Set(nextPos.keys()));
}
