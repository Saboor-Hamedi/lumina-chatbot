import {
  buildConnectorPoints,
  collectRoutingObstacles,
  findBindTarget,
  findMagneticPortSnap,
  getPerimeterPoint,
  getShapeAnchorNormal,
  projectCurvePointAcrossChord,
  syncBoundConnectors,
} from '../geometry/arrows';
import {
  getElementBounds,
  getElementCenter,
  normalizeRect,
  randomSeed,
  resizeBoundsByHandle,
  rotatePoint,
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
  const defaultBg = isLinear
    ? 'transparent'
    : type === 'sticky'
      ? style.backgroundColor === 'transparent'
        ? '#fef3c7'
        : style.backgroundColor
      : type === 'frame'
        ? style.backgroundColor === 'transparent'
          ? '#dbeafe'
          : style.backgroundColor
        : style.backgroundColor;

  return {
    id: uid(),
    type,
    x,
    y,
    width: 1,
    height: 1,
    angle: 0,
    seed: randomSeed(),
    strokeColor: type === 'frame' ? '#2563eb' : style.strokeColor,
    backgroundColor: defaultBg,
    fillStyle: style.fillStyle,
    strokeWidth: type === 'frame' ? 1.5 : style.strokeWidth,
    strokeStyle: type === 'frame' ? 'dashed' : style.strokeStyle,
    roughness: type === 'frame' || type === 'sticky' || type === 'card' ? 0 : style.roughness,
    roundness: style.roundness,
    opacity: style.opacity,
    text: type === 'frame' ? 'Section Frame' : undefined,
    cardKind: type === 'card' ? style.cardKind : undefined,
    cardTitle: type === 'card' ? 'Research Insight' : undefined,
    cardSource: type === 'card' ? 'Lumina Workspace' : undefined,
    fontFamily: style.fontFamily,
    fontSize: type === 'sticky' ? 15 : type === 'card' ? 16 : style.fontSize,
    textAlign: type === 'sticky' || type === 'frame' || type === 'card' ? 'left' : style.textAlign,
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
  const now = Date.now();
  // Connectors that are moved together with BOTH of their bound endpoints translate cleanly in lockstep,
  // preserving custom curve handles and manual bends without re-routing distortion.
  const lockedMovingConnectorIds = new Set<string>();
  const moved = elements.map((el) => {
    const orig = origPositions.get(el.id);
    if (!orig) return el;
    if (el.type === 'arrow' || el.type === 'line') {
      const startCoMoved = !el.startBinding || movingIds.has(el.startBinding.elementId);
      const endCoMoved = !el.endBinding || movingIds.has(el.endBinding.elementId);
      if (startCoMoved && endCoMoved) {
        lockedMovingConnectorIds.add(el.id);
      }
    }
    return { ...el, x: orig.x + dx, y: orig.y + dy, updatedAt: now };
  });

  if (lockedMovingConnectorIds.size === 0) {
    return syncBoundConnectors(moved, movingIds);
  }

  const synced = syncBoundConnectors(moved, movingIds);
  return synced.map((el, idx) => (lockedMovingConnectorIds.has(el.id) ? moved[idx] : el));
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
  const changedSet = new Set(targetIds);

  // Single rotated shape resize: operate in element's local unrotated frame
  if (origMap.size === 1) {
    const singleOrig = origMap.get(targetIds[0]);
    if (singleOrig && singleOrig.angle !== 0) {
      const center = { x: origBox.x + origBox.width / 2, y: origBox.y + origBox.height / 2 };
      const localPt = rotatePoint({ x: sx, y: sy }, center, -singleOrig.angle);
      let ldx = 0;
      let ldy = 0;
      if (handle.includes('w')) ldx = localPt.x - origBox.x;
      if (handle.includes('e')) ldx = localPt.x - (origBox.x + origBox.width);
      if (handle.includes('n')) ldy = localPt.y - origBox.y;
      if (handle.includes('s')) ldy = localPt.y - (origBox.y + origBox.height);

      const nextLocal = resizeBoundsByHandle(origBox, handle, ldx, ldy, keepRatio);
      const localNewCenter = {
        x: nextLocal.x + nextLocal.width / 2,
        y: nextLocal.y + nextLocal.height / 2,
      };
      const worldNewCenter = rotatePoint(localNewCenter, center, singleOrig.angle);
      const scaleX = nextLocal.width / Math.max(1, origBox.width);
      const scaleY = nextLocal.height / Math.max(1, origBox.height);

      const resizedSingle = elements.map((el) => {
        if (el.id !== singleOrig.id) return el;
        return {
          ...singleOrig,
          x: worldNewCenter.x - nextLocal.width / 2,
          y: worldNewCenter.y - nextLocal.height / 2,
          width: Math.max(8, nextLocal.width),
          height: Math.max(8, nextLocal.height),
          points: singleOrig.points?.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY })),
          curvePoint: singleOrig.curvePoint
            ? { x: singleOrig.curvePoint.x * scaleX, y: singleOrig.curvePoint.y * scaleY }
            : null,
          updatedAt: Date.now(),
        };
      });
      return syncBoundConnectors(resizedSingle, changedSet);
    }
  }

  let dx = 0;
  let dy = 0;
  if (handle.includes('w')) dx = sx - origBox.x;
  if (handle.includes('e')) dx = sx - (origBox.x + origBox.width);
  if (handle.includes('n')) dy = sy - origBox.y;
  if (handle.includes('s')) dy = sy - (origBox.y + origBox.height);

  const nextBox = resizeBoundsByHandle(origBox, handle, dx, dy, keepRatio);
  const scaleX = nextBox.width / Math.max(1, origBox.width);
  const scaleY = nextBox.height / Math.max(1, origBox.height);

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

/**
 * Rigidly rotate one or more elements (including groups and mixed selections of shapes,
 * text, frames, freedraw strokes, and connectors) around a shared scene-space `center`
 * by `deltaAngle` radians relative to the immutable `origMap` snapshot.
 */
export function applyRotateTransform(
  elements: DrawElement[],
  origMap: Map<string, DrawElement>,
  targetIds: string[],
  center: Point,
  deltaAngle: number
): DrawElement[] {
  if (targetIds.length === 0 || origMap.size === 0) return elements;
  const now = Date.now();
  const rotatedIds = new Set(targetIds);
  const lockedRotatedConnectorIds = new Set<string>();

  const rotated = elements.map((el) => {
    const origEl = origMap.get(el.id);
    if (!origEl) return el;

    // Point-based elements (arrows, lines, freedraw): rotate geometry points rigidly around pivot
    if (
      (origEl.type === 'arrow' || origEl.type === 'line' || origEl.type === 'freedraw') &&
      origEl.points &&
      origEl.points.length > 0
    ) {
      if (origEl.type === 'arrow' || origEl.type === 'line') {
        const startCoRotated = !origEl.startBinding || rotatedIds.has(origEl.startBinding.elementId);
        const endCoRotated = !origEl.endBinding || rotatedIds.has(origEl.endBinding.elementId);
        const hasManualWaypoints = Boolean(origEl.waypoints && origEl.waypoints.length > 0);
        if (startCoRotated && endCoRotated && (!origEl.elbowed || hasManualWaypoints)) {
          lockedRotatedConnectorIds.add(origEl.id);
        }
      }

      const origBounds = getElementBounds(origEl);
      const origCenter = {
        x: origBounds.x + origBounds.width / 2,
        y: origBounds.y + origBounds.height / 2,
      };
      const toWorld = (rel: Point): Point => {
        const abs = { x: origEl.x + rel.x, y: origEl.y + rel.y };
        return origEl.angle ? rotatePoint(abs, origCenter, origEl.angle) : abs;
      };

      const rotAbsPts = origEl.points.map((p) => rotatePoint(toWorld(p), center, deltaAngle));
      const newOrigin = rotAbsPts[0];
      const newRelPts = rotAbsPts.map((p) => ({
        x: p.x - newOrigin.x,
        y: p.y - newOrigin.y,
      }));

      const newCurvePoint = origEl.curvePoint
        ? (() => {
            const rp = rotatePoint(toWorld(origEl.curvePoint), center, deltaAngle);
            return { x: rp.x - newOrigin.x, y: rp.y - newOrigin.y };
          })()
        : origEl.curvePoint;

      const newWaypoints =
        origEl.waypoints && origEl.waypoints.length > 0
          ? origEl.waypoints.map((wp) => {
              const rp = rotatePoint(toWorld(wp), center, deltaAngle);
              return { x: rp.x - newOrigin.x, y: rp.y - newOrigin.y };
            })
          : origEl.waypoints;

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of newRelPts) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }

      return {
        ...origEl,
        x: newOrigin.x,
        y: newOrigin.y,
        width: Math.max(1, maxX - minX),
        height: Math.max(1, maxY - minY),
        angle: 0,
        points: newRelPts,
        curvePoint: newCurvePoint,
        waypoints: newWaypoints,
        updatedAt: now,
      };
    }

    // Box-based elements: orbit center around shared pivot and increment own angle
    const origCenter = {
      x: origEl.x + origEl.width / 2,
      y: origEl.y + origEl.height / 2,
    };
    const nextCenter = rotatePoint(origCenter, center, deltaAngle);

    return {
      ...origEl,
      x: nextCenter.x - origEl.width / 2,
      y: nextCenter.y - origEl.height / 2,
      angle: origEl.angle + deltaAngle,
      updatedAt: now,
    };
  });

  if (lockedRotatedConnectorIds.size === 0) {
    return syncBoundConnectors(rotated, rotatedIds);
  }

  const synced = syncBoundConnectors(rotated, rotatedIds);
  return synced.map((el, idx) => (lockedRotatedConnectorIds.has(el.id) ? rotated[idx] : el));
}

export function applyEndpointTransform(
  elements: DrawElement[],
  elementId: string,
  endKey: 'start' | 'end',
  scenePt: Point,
  snapToGrid: boolean,
  zoom = 1
): { nextElements: DrawElement[]; bindTarget: DrawElement | null; bindPoint: Point | null } {
  const maxGap = 24 / Math.max(0.25, zoom);
  const byId = new Map(elements.map((e) => [e.id, e]));
  const current = byId.get(elementId);
  const otherBoundId =
    endKey === 'start' ? current?.endBinding?.elementId : current?.startBinding?.elementId;
  const exclude = new Set([elementId]);
  const bind = findBindTarget(scenePt, elements, exclude, maxGap);
  const effectiveBind = bind && bind.element.id === otherBoundId ? null : bind;
  const magPort = effectiveBind
    ? findMagneticPortSnap(scenePt, effectiveBind.element, zoom, 6)
    : null;
  const effectiveBinding = effectiveBind
    ? magPort
      ? { elementId: effectiveBind.element.id, focus: magPort.focus, gap: 6 }
      : effectiveBind.binding
    : null;
  let bindPoint: Point | null = null;

  const nextElements = elements.map((el) => {
    if (el.id !== elementId || !el.points || el.points.length < 2) return el;
    const currStart = { x: el.x + el.points[0].x, y: el.y + el.points[0].y };
    const currEnd = {
      x: el.x + el.points[el.points.length - 1].x,
      y: el.y + el.points[el.points.length - 1].y,
    };

    const startTarget =
      endKey === 'start'
        ? effectiveBind?.element
        : el.startBinding
          ? byId.get(el.startBinding.elementId)
          : undefined;
    const endTarget =
      endKey === 'end'
        ? effectiveBind?.element
        : el.endBinding
          ? byId.get(el.endBinding.elementId)
          : undefined;

    const rawPt = { x: snapValue(scenePt.x, snapToGrid), y: snapValue(scenePt.y, snapToGrid) };
    const nextStart =
      endKey === 'start' && magPort
        ? { x: magPort.perimeterX, y: magPort.perimeterY }
        : startTarget
          ? getPerimeterPoint(
              startTarget,
              endKey === 'end' && magPort
                ? { x: magPort.perimeterX, y: magPort.perimeterY }
                : endTarget
                  ? getElementCenter(endTarget)
                  : endKey === 'start'
                    ? currEnd
                    : rawPt,
              6
            )
          : endKey === 'start'
            ? rawPt
            : currStart;
    const nextEnd =
      endKey === 'end' && magPort
        ? { x: magPort.perimeterX, y: magPort.perimeterY }
        : endTarget
          ? getPerimeterPoint(
              endTarget,
              endKey === 'start' && magPort
                ? { x: magPort.perimeterX, y: magPort.perimeterY }
                : startTarget
                  ? getElementCenter(startTarget)
                  : endKey === 'end'
                    ? currStart
                    : rawPt,
              6
            )
          : endKey === 'end'
            ? rawPt
            : currEnd;

    if (effectiveBind) {
      bindPoint = endKey === 'start' ? nextStart : nextEnd;
    }

    const nextCurve =
      el.curvePoint && !el.elbowed
        ? projectCurvePointAcrossChord(
            el.curvePoint,
            { x: el.x, y: el.y },
            currStart,
            currEnd,
            nextStart,
            nextEnd
          )
        : null;

    const excludeObs = new Set<string>([el.id]);
    if (startTarget) excludeObs.add(startTarget.id);
    if (endTarget) excludeObs.add(endTarget.id);
    const hasWaypoints = Boolean(el.waypoints && el.waypoints.length > 0);
    const nextWaypoints = hasWaypoints
      ? el.waypoints!.map((wp) => ({
          x: el.x + wp.x - nextStart.x,
          y: el.y + wp.y - nextStart.y,
        }))
      : undefined;

    const routed = buildConnectorPoints(nextStart, nextEnd, Boolean(el.elbowed), {
      startNormal:
        endKey === 'start' && magPort
          ? magPort.normal
          : startTarget
            ? getShapeAnchorNormal(startTarget, nextStart)
            : null,
      endNormal:
        endKey === 'end' && magPort
          ? magPort.normal
          : endTarget
            ? getShapeAnchorNormal(endTarget, nextEnd)
            : null,
      prevPoints: el.points,
      obstacles: el.elbowed && !hasWaypoints ? collectRoutingObstacles(elements, excludeObs) : undefined,
      waypoints: nextWaypoints,
    });

    return {
      ...el,
      x: routed.x,
      y: routed.y,
      points: routed.points,
      waypoints: nextWaypoints,
      curvePoint: nextCurve,
      startBinding: endKey === 'start' ? effectiveBinding : el.startBinding,
      endBinding: endKey === 'end' ? effectiveBinding : el.endBinding,
      updatedAt: Date.now(),
    };
  });

  return { nextElements, bindTarget: effectiveBind?.element ?? null, bindPoint };
}

/** Move a connector waypoint with gentle orthogonal alignment snapping to neighbor points. */
export function applyWaypointTransform(
  elements: DrawElement[],
  elementId: string,
  waypointIndex: number,
  scenePt: Point,
  snapToGrid: boolean
): DrawElement[] {
  return elements.map((el) => {
    if (el.id !== elementId || !el.points || el.points.length < 2 || !el.waypoints) return el;
    if (waypointIndex < 0 || waypointIndex >= el.waypoints.length) return el;
    const startPt = el.points[0];
    const endPt = el.points[el.points.length - 1];
    const prevNeighbor = waypointIndex === 0 ? startPt : el.waypoints[waypointIndex - 1];
    const nextNeighbor =
      waypointIndex === el.waypoints.length - 1 ? endPt : el.waypoints[waypointIndex + 1];

    let rx = snapValue(scenePt.x, snapToGrid) - el.x;
    let ry = snapValue(scenePt.y, snapToGrid) - el.y;

    // Gentle 7px magnetic snap to align orthogonally with adjacent vertices
    if (!snapToGrid) {
      if (Math.abs(rx - prevNeighbor.x) < 7) rx = prevNeighbor.x;
      else if (Math.abs(rx - nextNeighbor.x) < 7) rx = nextNeighbor.x;
      if (Math.abs(ry - prevNeighbor.y) < 7) ry = prevNeighbor.y;
      else if (Math.abs(ry - nextNeighbor.y) < 7) ry = nextNeighbor.y;
    }

    const nextWps = el.waypoints.map((wp, idx) =>
      idx === waypointIndex ? { x: rx, y: ry } : wp
    );

    return {
      ...el,
      curvePoint: null,
      waypoints: nextWps,
      points: [startPt, ...nextWps, endPt],
      updatedAt: Date.now(),
    };
  });
}

/** Remove a specific waypoint (e.g. via double-click); falls back cleanly to auto-routing if empty. */
export function removeWaypointAt(
  elements: DrawElement[],
  elementId: string,
  waypointIndex: number
): DrawElement[] {
  const byId = new Map(elements.map((e) => [e.id, e]));
  return elements.map((el) => {
    if (el.id !== elementId || !el.points || el.points.length < 2 || !el.waypoints) return el;
    if (waypointIndex < 0 || waypointIndex >= el.waypoints.length) return el;
    const nextWps = el.waypoints.filter((_, idx) => idx !== waypointIndex);
    const startAbs = { x: el.x + el.points[0].x, y: el.y + el.points[0].y };
    const endAbs = {
      x: el.x + el.points[el.points.length - 1].x,
      y: el.y + el.points[el.points.length - 1].y,
    };

    if (nextWps.length > 0) {
      return {
        ...el,
        waypoints: nextWps,
        points: [el.points[0], ...nextWps, el.points[el.points.length - 1]],
        updatedAt: Date.now(),
      };
    }

    const startTarget = el.startBinding ? byId.get(el.startBinding.elementId) : undefined;
    const endTarget = el.endBinding ? byId.get(el.endBinding.elementId) : undefined;
    const excludeObs = new Set<string>([el.id]);
    if (startTarget) excludeObs.add(startTarget.id);
    if (endTarget) excludeObs.add(endTarget.id);
    const routed = buildConnectorPoints(startAbs, endAbs, Boolean(el.elbowed), {
      startNormal: startTarget ? getShapeAnchorNormal(startTarget, startAbs) : null,
      endNormal: endTarget ? getShapeAnchorNormal(endTarget, endAbs) : null,
      obstacles: el.elbowed ? collectRoutingObstacles(elements, excludeObs) : undefined,
    });
    return {
      ...el,
      x: routed.x,
      y: routed.y,
      points: routed.points,
      waypoints: undefined,
      updatedAt: Date.now(),
    };
  });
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
      waypoints: undefined,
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
  pointerType: string,
  zoom = 1
): { nextElements: DrawElement[]; bindTarget: DrawElement | null; bindPoint: Point | null } {
  let bindTarget: DrawElement | null = null;
  let bindPoint: Point | null = null;
  const maxGap = 24 / Math.max(0.25, zoom);
  const byId = new Map(elements.map((e) => [e.id, e]));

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
      const exclude = new Set([el.id]);
      if (el.startBinding) exclude.add(el.startBinding.elementId);
      const bind = shiftKey ? null : findBindTarget(scenePt, elements, exclude, maxGap);
      const magPort = bind ? findMagneticPortSnap(scenePt, bind.element, zoom, 6) : null;
      bindTarget = bind?.element ?? null;

      const startTarget = el.startBinding ? byId.get(el.startBinding.elementId) : undefined;
      let endPt = { x: snapValue(scenePt.x, snapToGrid), y: snapValue(scenePt.y, snapToGrid) };

      const startAbs = startTarget
        ? getPerimeterPoint(
            startTarget,
            magPort
              ? { x: magPort.perimeterX, y: magPort.perimeterY }
              : bind
                ? getElementCenter(bind.element)
                : endPt,
            el.startBinding?.gap ?? 6,
            el.startBinding?.focus ?? 0
          )
        : startScene;

      let effectiveEndBinding = bind?.binding ?? null;

      if (shiftKey) {
        const dx = endPt.x - startAbs.x;
        const dy = endPt.y - startAbs.y;
        const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        endPt = { x: startAbs.x + Math.cos(ang) * len, y: startAbs.y + Math.sin(ang) * len };
      } else if (bind && magPort) {
        endPt = { x: magPort.perimeterX, y: magPort.perimeterY };
        effectiveEndBinding = { elementId: bind.element.id, focus: magPort.focus, gap: 6 };
        bindPoint = endPt;
      } else if (bind) {
        endPt = getPerimeterPoint(
          bind.element,
          startTarget ? getElementCenter(startTarget) : startAbs,
          bind.binding.gap,
          bind.binding.focus
        );
        bindPoint = endPt;
      }

      const excludeObs = new Set<string>([el.id]);
      if (startTarget) excludeObs.add(startTarget.id);
      if (bind) excludeObs.add(bind.element.id);
      const routed = buildConnectorPoints(startAbs, endPt, Boolean(el.elbowed), {
        startNormal: startTarget ? getShapeAnchorNormal(startTarget, startAbs) : null,
        endNormal: magPort
          ? magPort.normal
          : bind
            ? getShapeAnchorNormal(bind.element, endPt)
            : null,
        prevPoints: el.points,
        obstacles: el.elbowed ? collectRoutingObstacles(elements, excludeObs) : undefined,
      });

      return {
        ...el,
        x: routed.x,
        y: routed.y,
        points: routed.points,
        endBinding: effectiveEndBinding,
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

  return { nextElements, bindTarget, bindPoint };
}
