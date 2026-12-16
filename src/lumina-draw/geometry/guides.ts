import type { AlignmentGuide, Bounds, DrawElement } from '../types/draw';
import { getElementBounds } from './math';

export interface SnapResult {
  snapDx: number;
  snapDy: number;
  guides: AlignmentGuide[];
}

/**
 * Compute magnetic edge/center alignment snapping against non-selected shapes
 * and emit crisp dashed guide segments for visual feedback.
 */
export function computeAlignmentSnap(
  movingBox: Bounds,
  elements: DrawElement[],
  movingIds: Set<string>,
  zoom: number
): SnapResult {
  const threshold = 6 / Math.max(0.25, zoom);

  const mLeft = movingBox.x;
  const mCenterX = movingBox.x + movingBox.width / 2;
  const mRight = movingBox.x + movingBox.width;
  const mTop = movingBox.y;
  const mCenterY = movingBox.y + movingBox.height / 2;
  const mBottom = movingBox.y + movingBox.height;

  let bestDx = Infinity;
  let bestXMatch: { targetX: number; refBounds: Bounds } | null = null;
  let bestDy = Infinity;
  let bestYMatch: { targetY: number; refBounds: Bounds } | null = null;

  for (const el of elements) {
    if (movingIds.has(el.id)) continue;
    const b = getElementBounds(el);
    const tXs = [b.x, b.x + b.width / 2, b.x + b.width];
    const tYs = [b.y, b.y + b.height / 2, b.y + b.height];

    for (const mx of [mLeft, mCenterX, mRight]) {
      for (const tx of tXs) {
        const diff = tx - mx;
        if (Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestDx)) {
          bestDx = diff;
          bestXMatch = { targetX: tx, refBounds: b };
        }
      }
    }

    for (const my of [mTop, mCenterY, mBottom]) {
      for (const ty of tYs) {
        const diff = ty - my;
        if (Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestDy)) {
          bestDy = diff;
          bestYMatch = { targetY: ty, refBounds: b };
        }
      }
    }
  }

  const snapDx = Number.isFinite(bestDx) ? bestDx : 0;
  const snapDy = Number.isFinite(bestDy) ? bestDy : 0;
  const guides: AlignmentGuide[] = [];

  if (bestXMatch) {
    const minY = Math.min(movingBox.y + snapDy, bestXMatch.refBounds.y) - 16 / zoom;
    const maxY =
      Math.max(
        movingBox.y + movingBox.height + snapDy,
        bestXMatch.refBounds.y + bestXMatch.refBounds.height
      ) +
      16 / zoom;
    guides.push({ orientation: 'vertical', pos: bestXMatch.targetX, start: minY, end: maxY });
  }

  if (bestYMatch) {
    const minX = Math.min(movingBox.x + snapDx, bestYMatch.refBounds.x) - 16 / zoom;
    const maxX =
      Math.max(
        movingBox.x + movingBox.width + snapDx,
        bestYMatch.refBounds.x + bestYMatch.refBounds.width
      ) +
      16 / zoom;
    guides.push({ orientation: 'horizontal', pos: bestYMatch.targetY, start: minX, end: maxX });
  }

  return { snapDx, snapDy, guides };
}
