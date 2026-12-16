import type { BindingRef, DrawElement, Point } from '../types/draw';
import { getElementBounds, getElementCenter, hitTestElement, rotatePoint } from './math';

const BINDABLE_TYPES = new Set<DrawElement['type']>(['rectangle', 'diamond', 'ellipse', 'text', 'image']);

export function findBindTarget(
  scenePt: Point,
  elements: DrawElement[],
  excludeIds: Set<string>,
  maxGap = 24
): { element: DrawElement; binding: BindingRef } | null {
  for (let i = elements.length - 1; i >= 0; i -= 1) {
    const el = elements[i];
    if (excludeIds.has(el.id) || !BINDABLE_TYPES.has(el.type)) continue;
    if (hitTestElement(el, scenePt, maxGap)) {
      const center = getElementCenter(el);
      const b = getElementBounds(el);
      const dx = scenePt.x - center.x;
      const dy = scenePt.y - center.y;
      const focus = Math.atan2(dy / Math.max(1, b.height), dx / Math.max(1, b.width));
      return {
        element: el,
        binding: {
          elementId: el.id,
          focus,
          gap: 6,
        },
      };
    }
  }
  return null;
}

/** Compute where an arrow pointing toward `towardPt` cleanly meets `el`'s boundary. */
export function getPerimeterPoint(el: DrawElement, towardPt: Point, gap = 6): Point {
  const b = getElementBounds(el);
  const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const localToward = rotatePoint(towardPt, center, -el.angle);
  const dx = localToward.x - center.x;
  const dy = localToward.y - center.y;

  if (Math.hypot(dx, dy) < 1e-3) {
    return { x: center.x + b.width / 2 + gap, y: center.y };
  }

  const rx = b.width / 2 + gap;
  const ry = b.height / 2 + gap;
  let localAnchor: Point;

  if (el.type === 'ellipse') {
    const angle = Math.atan2(dy / Math.max(1, ry), dx / Math.max(1, rx));
    localAnchor = {
      x: center.x + rx * Math.cos(angle),
      y: center.y + ry * Math.sin(angle),
    };
  } else if (el.type === 'diamond') {
    const denom = Math.abs(dx) / Math.max(1, rx) + Math.abs(dy) / Math.max(1, ry);
    const scale = denom > 0 ? 1 / denom : 1;
    localAnchor = {
      x: center.x + dx * scale,
      y: center.y + dy * scale,
    };
  } else {
    const scaleX = rx / Math.max(1e-4, Math.abs(dx));
    const scaleY = ry / Math.max(1e-4, Math.abs(dy));
    const scale = Math.min(scaleX, scaleY);
    localAnchor = {
      x: center.x + dx * scale,
      y: center.y + dy * scale,
    };
  }

  return rotatePoint(localAnchor, center, el.angle);
}

export function buildConnectorPoints(startAbs: Point, endAbs: Point, elbowed: boolean): {
  x: number;
  y: number;
  points: Point[];
} {
  const dx = endAbs.x - startAbs.x;
  const dy = endAbs.y - startAbs.y;

  if (!elbowed) {
    return {
      x: startAbs.x,
      y: startAbs.y,
      points: [
        { x: 0, y: 0 },
        { x: dx, y: dy },
      ],
    };
  }

  if (Math.abs(dx) >= Math.abs(dy)) {
    const midX = dx / 2;
    return {
      x: startAbs.x,
      y: startAbs.y,
      points: [
        { x: 0, y: 0 },
        { x: midX, y: 0 },
        { x: midX, y: dy },
        { x: dx, y: dy },
      ],
    };
  }

  const midY = dy / 2;
  return {
    x: startAbs.x,
    y: startAbs.y,
    points: [
      { x: 0, y: 0 },
      { x: 0, y: midY },
      { x: dx, y: midY },
      { x: dx, y: dy },
    ],
  };
}

/** Re-anchor bound arrows/lines while preserving relative curve offset if curved. */
export function syncBoundConnectors(elements: DrawElement[], changedIds: Set<string>): DrawElement[] {
  if (changedIds.size === 0) return elements;
  const byId = new Map(elements.map((el) => [el.id, el]));

  return elements.map((el) => {
    if ((el.type !== 'arrow' && el.type !== 'line') || !el.points || el.points.length < 2) {
      return el;
    }

    const startTarget = el.startBinding ? byId.get(el.startBinding.elementId) : undefined;
    const endTarget = el.endBinding ? byId.get(el.endBinding.elementId) : undefined;
    const touchesStart = startTarget && changedIds.has(startTarget.id);
    const touchesEnd = endTarget && changedIds.has(endTarget.id);

    if (!touchesStart && !touchesEnd) return el;

    const currStart: Point = { x: el.x + el.points[0].x, y: el.y + el.points[0].y };
    const currEnd: Point = {
      x: el.x + el.points[el.points.length - 1].x,
      y: el.y + el.points[el.points.length - 1].y,
    };

    const refForStart = endTarget ? getElementCenter(endTarget) : currEnd;
    const refForEnd = startTarget ? getElementCenter(startTarget) : currStart;

    const nextStart = startTarget ? getPerimeterPoint(startTarget, refForStart, el.startBinding?.gap ?? 6) : currStart;
    const nextEnd = endTarget ? getPerimeterPoint(endTarget, refForEnd, el.endBinding?.gap ?? 6) : currEnd;

    let nextCurve = el.curvePoint ?? null;
    if (nextCurve && !el.elbowed) {
      const oldMidX = (currStart.x + currEnd.x) / 2;
      const oldMidY = (currStart.y + currEnd.y) / 2;
      const offsetX = el.x + nextCurve.x - oldMidX;
      const offsetY = el.y + nextCurve.y - oldMidY;
      const newMidX = (nextStart.x + nextEnd.x) / 2;
      const newMidY = (nextStart.y + nextEnd.y) / 2;
      nextCurve = {
        x: newMidX + offsetX - nextStart.x,
        y: newMidY + offsetY - nextStart.y,
      };
    }

    const routed = buildConnectorPoints(nextStart, nextEnd, Boolean(el.elbowed));
    return {
      ...el,
      x: routed.x,
      y: routed.y,
      points: routed.points,
      curvePoint: nextCurve,
      updatedAt: Date.now(),
    };
  });
}
