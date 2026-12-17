import type { AlignmentGuide, Bounds, DrawElement } from '../types/draw';
import { getElementBounds } from './math';

export interface SnapResult {
  snapDx: number;
  snapDy: number;
  guides: AlignmentGuide[];
}

function verticalOverlap(a: Bounds, b: Bounds): boolean {
  return Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > -24;
}

function horizontalOverlap(a: Bounds, b: Bounds): boolean {
  return Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > -24;
}

/**
 * Compute magnetic edge/center alignment snapping AND equal-spacing guides against
 * non-selected visible shapes, emitting crisp guide lines with optional pixel-gap labels.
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

  const refBoxes: Bounds[] = [];

  for (const el of elements) {
    if (
      movingIds.has(el.id) ||
      el.isHidden ||
      el.type === 'arrow' ||
      el.type === 'line' ||
      el.type === 'freedraw'
    ) {
      continue;
    }
    const b = getElementBounds(el);
    const enclosesMoving =
      el.type === 'frame' &&
      movingBox.x >= b.x - 4 &&
      movingBox.y >= b.y - 4 &&
      movingBox.x + movingBox.width <= b.x + b.width + 4 &&
      movingBox.y + movingBox.height <= b.y + b.height + 4;
    if (!enclosesMoving) {
      refBoxes.push(b);
    }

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

  let snapDx = Number.isFinite(bestDx) ? bestDx : 0;
  let snapDy = Number.isFinite(bestDy) ? bestDy : 0;
  const guides: AlignmentGuide[] = [];

  // Equal-spacing horizontal snap: (1) centered between two neighbors OR (2) matching gap of immediate adjacent pair
  if (!bestXMatch && refBoxes.length >= 2) {
    const rowPeers = refBoxes
      .filter((b) => verticalOverlap(movingBox, b))
      .sort((a, b) => a.x - b.x);
    let nearestLeftIdx = -1;
    let nearestRightIdx = -1;
    for (let i = 0; i < rowPeers.length; i += 1) {
      const b = rowPeers[i];
      if (b.x + b.width <= mLeft + threshold) {
        if (
          nearestLeftIdx === -1 ||
          b.x + b.width > rowPeers[nearestLeftIdx].x + rowPeers[nearestLeftIdx].width
        ) {
          nearestLeftIdx = i;
        }
      } else if (b.x >= mRight - threshold) {
        if (nearestRightIdx === -1 || b.x < rowPeers[nearestRightIdx].x) {
          nearestRightIdx = i;
        }
      }
    }
    const nearestLeft = nearestLeftIdx >= 0 ? rowPeers[nearestLeftIdx] : null;
    const nearestRight = nearestRightIdx >= 0 ? rowPeers[nearestRightIdx] : null;

    let matchedHorizontalSpacing = false;
    if (nearestLeft && nearestRight) {
      const gapSpace = nearestRight.x - (nearestLeft.x + nearestLeft.width) - movingBox.width;
      if (gapSpace >= 4) {
        const idealLeft = nearestLeft.x + nearestLeft.width + gapSpace / 2;
        const diff = idealLeft - mLeft;
        if (Math.abs(diff) <= threshold) {
          snapDx = diff;
          matchedHorizontalSpacing = true;
          const midY = movingBox.y + snapDy + movingBox.height / 2;
          const gapPx = Math.round(gapSpace / 2);
          guides.push(
            {
              orientation: 'horizontal',
              pos: midY,
              start: nearestLeft.x + nearestLeft.width,
              end: idealLeft,
              kind: 'spacing',
              label: `${gapPx}px`,
            },
            {
              orientation: 'horizontal',
              pos: midY,
              start: idealLeft + movingBox.width,
              end: nearestRight.x,
              kind: 'spacing',
              label: `${gapPx}px`,
            }
          );
        }
      }
    }

    // Chain equal-gap horizontal snap strictly against the immediate adjacent neighbor pair
    if (!matchedHorizontalSpacing && rowPeers.length >= 2) {
      let bestChainDiff = Infinity;
      let bestChainGuides: AlignmentGuide[] | null = null;
      const midY = movingBox.y + snapDy + movingBox.height / 2;

      // Candidate 1: [prevLeft] --gap-- [nearestLeft] --gap-- [dragging]
      if (nearestLeft && nearestLeftIdx > 0) {
        const prevLeft = rowPeers[nearestLeftIdx - 1];
        const pairGap = nearestLeft.x - (prevLeft.x + prevLeft.width);
        if (pairGap >= 4) {
          const idealLeft = nearestLeft.x + nearestLeft.width + pairGap;
          const fitsBeforeRight = !nearestRight || idealLeft + movingBox.width <= nearestRight.x - 2;
          const diff = idealLeft - mLeft;
          if (fitsBeforeRight && Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestChainDiff)) {
            bestChainDiff = diff;
            const gapPx = Math.round(pairGap);
            const pairMidY =
              (Math.max(prevLeft.y, nearestLeft.y) +
                Math.min(prevLeft.y + prevLeft.height, nearestLeft.y + nearestLeft.height)) /
                2 || midY;
            bestChainGuides = [
              {
                orientation: 'horizontal',
                pos: pairMidY,
                start: prevLeft.x + prevLeft.width,
                end: nearestLeft.x,
                kind: 'spacing',
                label: `${gapPx}px`,
              },
              {
                orientation: 'horizontal',
                pos: midY,
                start: nearestLeft.x + nearestLeft.width,
                end: idealLeft,
                kind: 'spacing',
                label: `${gapPx}px`,
              },
            ];
          }
        }
      }

      // Candidate 2: [dragging] --gap-- [nearestRight] --gap-- [nextRight]
      if (nearestRight && nearestRightIdx < rowPeers.length - 1) {
        const nextRight = rowPeers[nearestRightIdx + 1];
        const pairGap = nextRight.x - (nearestRight.x + nearestRight.width);
        if (pairGap >= 4) {
          const idealLeft = nearestRight.x - pairGap - movingBox.width;
          const fitsAfterLeft = !nearestLeft || idealLeft >= nearestLeft.x + nearestLeft.width + 2;
          const diff = idealLeft - mLeft;
          if (fitsAfterLeft && Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestChainDiff)) {
            bestChainDiff = diff;
            const gapPx = Math.round(pairGap);
            const pairMidY =
              (Math.max(nearestRight.y, nextRight.y) +
                Math.min(nearestRight.y + nearestRight.height, nextRight.y + nextRight.height)) /
                2 || midY;
            bestChainGuides = [
              {
                orientation: 'horizontal',
                pos: midY,
                start: idealLeft + movingBox.width,
                end: nearestRight.x,
                kind: 'spacing',
                label: `${gapPx}px`,
              },
              {
                orientation: 'horizontal',
                pos: pairMidY,
                start: nearestRight.x + nearestRight.width,
                end: nextRight.x,
                kind: 'spacing',
                label: `${gapPx}px`,
              },
            ];
          }
        }
      }

      if (bestChainGuides && Number.isFinite(bestChainDiff)) {
        snapDx = bestChainDiff;
        guides.push(...bestChainGuides);
      }
    }
  }

  // Equal-spacing vertical snap: (1) centered between two neighbors OR (2) matching gap of immediate adjacent pair
  if (!bestYMatch && refBoxes.length >= 2) {
    const colPeers = refBoxes
      .filter((b) => horizontalOverlap(movingBox, b))
      .sort((a, b) => a.y - b.y);
    let nearestTopIdx = -1;
    let nearestBottomIdx = -1;
    for (let i = 0; i < colPeers.length; i += 1) {
      const b = colPeers[i];
      if (b.y + b.height <= mTop + threshold) {
        if (
          nearestTopIdx === -1 ||
          b.y + b.height > colPeers[nearestTopIdx].y + colPeers[nearestTopIdx].height
        ) {
          nearestTopIdx = i;
        }
      } else if (b.y >= mBottom - threshold) {
        if (nearestBottomIdx === -1 || b.y < colPeers[nearestBottomIdx].y) {
          nearestBottomIdx = i;
        }
      }
    }
    const nearestTop = nearestTopIdx >= 0 ? colPeers[nearestTopIdx] : null;
    const nearestBottom = nearestBottomIdx >= 0 ? colPeers[nearestBottomIdx] : null;

    let matchedVerticalSpacing = false;
    if (nearestTop && nearestBottom) {
      const gapSpace = nearestBottom.y - (nearestTop.y + nearestTop.height) - movingBox.height;
      if (gapSpace >= 4) {
        const idealTop = nearestTop.y + nearestTop.height + gapSpace / 2;
        const diff = idealTop - mTop;
        if (Math.abs(diff) <= threshold) {
          snapDy = diff;
          matchedVerticalSpacing = true;
          const midX = movingBox.x + snapDx + movingBox.width / 2;
          const gapPx = Math.round(gapSpace / 2);
          guides.push(
            {
              orientation: 'vertical',
              pos: midX,
              start: nearestTop.y + nearestTop.height,
              end: idealTop,
              kind: 'spacing',
              label: `${gapPx}px`,
            },
            {
              orientation: 'vertical',
              pos: midX,
              start: idealTop + movingBox.height,
              end: nearestBottom.y,
              kind: 'spacing',
              label: `${gapPx}px`,
            }
          );
        }
      }
    }

    // Chain equal-gap vertical snap strictly against the immediate adjacent neighbor pair
    if (!matchedVerticalSpacing && colPeers.length >= 2) {
      let bestChainDiff = Infinity;
      let bestChainGuides: AlignmentGuide[] | null = null;
      const midX = movingBox.x + snapDx + movingBox.width / 2;

      // Candidate 1: [prevTop] / [nearestTop] / [dragging]
      if (nearestTop && nearestTopIdx > 0) {
        const prevTop = colPeers[nearestTopIdx - 1];
        const pairGap = nearestTop.y - (prevTop.y + prevTop.height);
        if (pairGap >= 4) {
          const idealTop = nearestTop.y + nearestTop.height + pairGap;
          const fitsAboveBottom = !nearestBottom || idealTop + movingBox.height <= nearestBottom.y - 2;
          const diff = idealTop - mTop;
          if (fitsAboveBottom && Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestChainDiff)) {
            bestChainDiff = diff;
            const gapPx = Math.round(pairGap);
            const pairMidX =
              (Math.max(prevTop.x, nearestTop.x) +
                Math.min(prevTop.x + prevTop.width, nearestTop.x + nearestTop.width)) /
                2 || midX;
            bestChainGuides = [
              {
                orientation: 'vertical',
                pos: pairMidX,
                start: prevTop.y + prevTop.height,
                end: nearestTop.y,
                kind: 'spacing',
                label: `${gapPx}px`,
              },
              {
                orientation: 'vertical',
                pos: midX,
                start: nearestTop.y + nearestTop.height,
                end: idealTop,
                kind: 'spacing',
                label: `${gapPx}px`,
              },
            ];
          }
        }
      }

      // Candidate 2: [dragging] / [nearestBottom] / [nextBottom]
      if (nearestBottom && nearestBottomIdx < colPeers.length - 1) {
        const nextBottom = colPeers[nearestBottomIdx + 1];
        const pairGap = nextBottom.y - (nearestBottom.y + nearestBottom.height);
        if (pairGap >= 4) {
          const idealTop = nearestBottom.y - pairGap - movingBox.height;
          const fitsBelowTop = !nearestTop || idealTop >= nearestTop.y + nearestTop.height + 2;
          const diff = idealTop - mTop;
          if (fitsBelowTop && Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestChainDiff)) {
            bestChainDiff = diff;
            const gapPx = Math.round(pairGap);
            const pairMidX =
              (Math.max(nearestBottom.x, nextBottom.x) +
                Math.min(nearestBottom.x + nearestBottom.width, nextBottom.x + nextBottom.width)) /
                2 || midX;
            bestChainGuides = [
              {
                orientation: 'vertical',
                pos: midX,
                start: idealTop + movingBox.height,
                end: nearestBottom.y,
                kind: 'spacing',
                label: `${gapPx}px`,
              },
              {
                orientation: 'vertical',
                pos: pairMidX,
                start: nearestBottom.y + nearestBottom.height,
                end: nextBottom.y,
                kind: 'spacing',
                label: `${gapPx}px`,
              },
            ];
          }
        }
      }

      if (bestChainGuides && Number.isFinite(bestChainDiff)) {
        snapDy = bestChainDiff;
        guides.push(...bestChainGuides);
      }
    }
  }

  if (bestXMatch) {
    const minY = Math.min(movingBox.y + snapDy, bestXMatch.refBounds.y) - 16 / zoom;
    const maxY =
      Math.max(
        movingBox.y + movingBox.height + snapDy,
        bestXMatch.refBounds.y + bestXMatch.refBounds.height
      ) +
      16 / zoom;
    guides.push({
      orientation: 'vertical',
      pos: bestXMatch.targetX,
      start: minY,
      end: maxY,
      kind: 'align',
    });
  }

  if (bestYMatch) {
    const minX = Math.min(movingBox.x + snapDx, bestYMatch.refBounds.x) - 16 / zoom;
    const maxX =
      Math.max(
        movingBox.x + movingBox.width + snapDx,
        bestYMatch.refBounds.x + bestYMatch.refBounds.width
      ) +
      16 / zoom;
    guides.push({
      orientation: 'horizontal',
      pos: bestYMatch.targetY,
      start: minX,
      end: maxX,
      kind: 'align',
    });
  }

  return { snapDx, snapDy, guides };
}
