import { buildConnectorPoints, findBindTarget, getPerimeterPoint, syncBoundConnectors } from '../geometry/arrows';
import {
  normalizeRect,
  randomSeed,
  resizeBoundsByHandle,
  snapValue,
  uid,
} from '../geometry/math';
import { resolveStrokePressure } from './inkSmoothing';
import type { Bounds, DrawElement, HandleId, Point, StyleConfig } from '../types/draw';

export function createElementFromStyle(
  type: DrawElement['type'],
  x: number,
  y: number,
  style: StyleConfig
): DrawElement {
  const isLinear = type === 'line' || type === 'arrow' || type === 'freedraw';
  return {
    id: uid(),
    type,
    x,
    y,
    width: 1,
    height: 1,
    angle: 0,
    seed: randomSeed(),
    strokeColor: style.strokeColor,
    backgroundColor: isLinear ? 'transparent' : style.backgroundColor,
    fillStyle: style.fillStyle,
    strokeWidth: style.strokeWidth,
    strokeStyle: style.strokeStyle,
    roughness: style.roughness,
    roundness: style.roundness,
    opacity: style.opacity,
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    textAlign: style.textAlign,
    startArrowhead: type === 'arrow' ? style.startArrowhead : 'none',
    endArrowhead: type === 'arrow' ? style.endArrowhead : 'none',
    elbowed: type === 'arrow' || type === 'line' ? style.elbowed : false,
    updatedAt: Date.now(),
  };
}

export function applyMoveTransform(
  elements: DrawElement[],
  origPositions: Map<string, { x: number; y: number }>,
  movingIds: Set<string>,
  dx: number,
  dy: number
): DrawElement[] {
  const moved = elements.map((el) => {
    const orig = origPositions.get(el.id);
    if (!orig) return el;
    return { ...el, x: orig.x + dx, y: orig.y + dy, updatedAt: Date.now() };
  });
  return syncBoundConnectors(moved, movingIds);
}

export function applyResizeTransform(
  elements: DrawElement[],
  origMap: Map<string, DrawElement>,
  origBox: Bounds,
  handle: HandleId,
  targetIds: string[],
  scenePt: Point,
  snapToGrid: boolean,
  keepRatio: boolean
): DrawElement[] {
  const sx = snapValue(scenePt.x, snapToGrid);
  const sy = snapValue(scenePt.y, snapToGrid);
  let dx = 0;
  let dy = 0;
  if (handle.includes('w')) dx = sx - origBox.x;
  if (handle.includes('e')) dx = sx - (origBox.x + origBox.width);
  if (handle.includes('n')) dy = sy - origBox.y;
  if (handle.includes('s')) dy = sy - (origBox.y + origBox.height);

  const nextBox = resizeBoundsByHandle(origBox, handle, dx, dy, keepRatio);
  const scaleX = nextBox.width / Math.max(1, origBox.width);
  const scaleY = nextBox.height / Math.max(1, origBox.height);
  const changedSet = new Set(targetIds);

  const resized = elements.map((el) => {
    const origEl = origMap.get(el.id);
    if (!origEl) return el;
    const relX = origEl.x - origBox.x;
    const relY = origEl.y - origBox.y;
    return {
      ...origEl,
      x: nextBox.x + relX * scaleX,
      y: nextBox.y + relY * scaleY,
      width: Math.max(8, origEl.width * scaleX),
      height: Math.max(8, origEl.height * scaleY),
      points: origEl.points?.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY })),
      curvePoint: origEl.curvePoint
        ? { x: origEl.curvePoint.x * scaleX, y: origEl.curvePoint.y * scaleY }
        : null,
      updatedAt: Date.now(),
    };
  });

  return syncBoundConnectors(resized, changedSet);
}

export function applyEndpointTransform(
  elements: DrawElement[],
  elementId: string,
  endKey: 'start' | 'end',
  scenePt: Point,
  snapToGrid: boolean
): { nextElements: DrawElement[]; bindTarget: DrawElement | null } {
  const bind = findBindTarget(scenePt, elements, new Set([elementId]));
  const nextElements = elements.map((el) => {
    if (el.id !== elementId || !el.points || el.points.length < 2) return el;
    const currStart = { x: el.x + el.points[0].x, y: el.y + el.points[0].y };
    const currEnd = {
      x: el.x + el.points[el.points.length - 1].x,
      y: el.y + el.points[el.points.length - 1].y,
    };
    const snappedPt = bind
      ? getPerimeterPoint(bind.element, endKey === 'start' ? currEnd : currStart, 6)
      : { x: snapValue(scenePt.x, snapToGrid), y: snapValue(scenePt.y, snapToGrid) };

    const nextStart = endKey === 'start' ? snappedPt : currStart;
    const nextEnd = endKey === 'end' ? snappedPt : currEnd;
    const routed = buildConnectorPoints(nextStart, nextEnd, Boolean(el.elbowed));
    return {
      ...el,
      x: routed.x,
      y: routed.y,
      points: routed.points,
      startBinding: endKey === 'start' ? bind?.binding ?? null : el.startBinding,
      endBinding: endKey === 'end' ? bind?.binding ?? null : el.endBinding,
      updatedAt: Date.now(),
    };
  });

  return { nextElements, bindTarget: bind?.element ?? null };
}

/** Adjust quadratic Bezier control point so curve midpoint passes directly under `scenePt`. */
export function applyCurveHandleTransform(
  elements: DrawElement[],
  elementId: string,
  scenePt: Point
): DrawElement[] {
  return elements.map((el) => {
    if (el.id !== elementId || !el.points || el.points.length < 2) return el;
    const p0 = { x: el.x + el.points[0].x, y: el.y + el.points[0].y };
    const p1 = { x: el.x + el.points[el.points.length - 1].x, y: el.y + el.points[el.points.length - 1].y };
    const ctrlAbsX = 2 * scenePt.x - 0.5 * (p0.x + p1.x);
    const ctrlAbsY = 2 * scenePt.y - 0.5 * (p0.y + p1.y);
    return {
      ...el,
      elbowed: false,
      curvePoint: { x: ctrlAbsX - el.x, y: ctrlAbsY - el.y },
      updatedAt: Date.now(),
    };
  });
}

export function applyCreateDragTransform(
  elements: DrawElement[],
  elementId: string,
  startScene: Point,
  scenePt: Point,
  snapToGrid: boolean,
  shiftKey: boolean,
  rawPressure: number,
  pointerType: string
): { nextElements: DrawElement[]; bindTarget: DrawElement | null } {
  let bindTarget: DrawElement | null = null;

  const nextElements = elements.map((el) => {
    if (el.id !== elementId) return el;

    if (el.type === 'freedraw') {
      const pts = el.points ?? [{ x: 0, y: 0 }];
      const pressures = el.pressures ?? [0.6];
      const last = pts[pts.length - 1];
      const relX = scenePt.x - el.x;
      const relY = scenePt.y - el.y;
      const dx = relX - last.x;
      const dy = relY - last.y;
      if (Math.hypot(dx, dy) < 1.8) return el;
      const p = resolveStrokePressure(rawPressure, pointerType, dx, dy, pressures[pressures.length - 1] ?? 0.6);
      return { ...el, points: [...pts, { x: relX, y: relY }], pressures: [...pressures, p] };
    }

    if (el.type === 'arrow' || el.type === 'line') {
      const bind = shiftKey ? null : findBindTarget(scenePt, elements, new Set([el.id]));
      bindTarget = bind?.element ?? null;
      let endPt = { x: snapValue(scenePt.x, snapToGrid), y: snapValue(scenePt.y, snapToGrid) };
      if (shiftKey) {
        const dx = endPt.x - el.x;
        const dy = endPt.y - el.y;
        const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        endPt = { x: el.x + Math.cos(ang) * len, y: el.y + Math.sin(ang) * len };
      } else if (bind) {
        endPt = getPerimeterPoint(bind.element, { x: el.x, y: el.y }, 6);
      }
      const routed = buildConnectorPoints({ x: el.x, y: el.y }, endPt, Boolean(el.elbowed));
      return {
        ...el,
        points: routed.points,
        endBinding: bind?.binding ?? null,
      };
    }

    const endX = snapValue(scenePt.x, snapToGrid);
    const endY = snapValue(scenePt.y, snapToGrid);
    let w = endX - startScene.x;
    let h = endY - startScene.y;
    if (shiftKey) {
      const side = Math.max(Math.abs(w), Math.abs(h));
      w = (w < 0 ? -1 : 1) * side;
      h = (h < 0 ? -1 : 1) * side;
    }
    const rect = normalizeRect(startScene.x, startScene.y, startScene.x + w, startScene.y + h);
    return {
      ...el,
      x: rect.x,
      y: rect.y,
      width: Math.max(4, rect.width),
      height: Math.max(4, rect.height),
    };
  });

  return { nextElements, bindTarget };
}
