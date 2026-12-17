import type { BindingRef, Bounds, DrawElement, Point } from '../types/draw';
import { isPointInsideShape } from './hitTest';
import { clamp, evalQuadratic, getElementBounds, getElementCenter, hitTestElement, rotatePoint } from './math';

const BINDABLE_TYPES = new Set<DrawElement['type']>([
  'rectangle',
  'diamond',
  'ellipse',
  'triangle',
  'cylinder',
  'parallelogram',
  'pill',
  'cloud',
  'callout',
  'table',
  'sticky',
  'card',
  'frame',
  'text',
  'image',
]);

const OBSTACLE_TYPES = new Set<DrawElement['type']>([
  'rectangle',
  'diamond',
  'ellipse',
  'triangle',
  'cylinder',
  'parallelogram',
  'pill',
  'cloud',
  'callout',
  'table',
  'sticky',
  'card',
  'image',
]);

export type AnchorPortId = 'n' | 'e' | 's' | 'w';

export interface QuickPortPosition {
  id: AnchorPortId;
  x: number;
  y: number;
  perimeterX: number;
  perimeterY: number;
  focus: number;
  normal: Point;
}

export interface ConnectorRoutingHints {
  startNormal?: Point | null;
  endNormal?: Point | null;
  prevPoints?: Point[];
  /** Scene-space obstacle bounding boxes (non-bound shapes) to dodge when elbowed. */
  obstacles?: Bounds[];
  /** Optional custom intermediate waypoints relative to startAbs. */
  waypoints?: Point[];
}

export function collectRoutingObstacles(elements: DrawElement[], excludeIds: Set<string>): Bounds[] {
  const out: Bounds[] = [];
  for (const el of elements) {
    if (el.isHidden || excludeIds.has(el.id) || !OBSTACLE_TYPES.has(el.type)) continue;
    out.push(getElementBounds(el));
  }
  return out;
}

const QUICK_LINK_TYPES = new Set<DrawElement['type']>([
  'rectangle',
  'diamond',
  'ellipse',
  'triangle',
  'cylinder',
  'parallelogram',
  'pill',
  'cloud',
  'callout',
  'table',
  'sticky',
  'card',
  'text',
  'image',
]);

export function isBindableForQuickLink(el: DrawElement): boolean {
  return QUICK_LINK_TYPES.has(el.type) && !el.isHidden && !el.isLocked;
}

/**
 * Compute the 4 cardinal anchor ports (N, E, S, W) for a shape in scene coordinates.
 * `handleOffset` pushes the interactive dot slightly outside the perimeter for effortless quick-linking.
 */
export function getShapeQuickPorts(
  el: DrawElement,
  handleOffset = 0,
  gap = 6
): QuickPortPosition[] {
  const b = getElementBounds(el);
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const rx = b.width / 2;
  const ry = b.height / 2;

  const specs: { id: AnchorPortId; dx: number; dy: number; focus: number; nx: number; ny: number }[] = [
    { id: 'n', dx: 0, dy: -1, focus: -Math.PI / 2, nx: 0, ny: -1 },
    { id: 'e', dx: 1, dy: 0, focus: 0, nx: 1, ny: 0 },
    { id: 's', dx: 0, dy: 1, focus: Math.PI / 2, nx: 0, ny: 1 },
    { id: 'w', dx: -1, dy: 0, focus: Math.PI, nx: -1, ny: 0 },
  ];

  return specs.map((s) => {
    const localPerim = {
      x: cx + s.dx * (rx + gap),
      y: cy + s.dy * (ry + gap),
    };
    const localHandle = {
      x: cx + s.dx * (rx + gap + handleOffset),
      y: cy + s.dy * (ry + gap + handleOffset),
    };
    const perim = rotatePoint(localPerim, { x: cx, y: cy }, el.angle);
    const handle = rotatePoint(localHandle, { x: cx, y: cy }, el.angle);
    const rotNorm = rotatePoint({ x: cx + s.nx, y: cy + s.ny }, { x: cx, y: cy }, el.angle);
    return {
      id: s.id,
      x: handle.x,
      y: handle.y,
      perimeterX: perim.x,
      perimeterY: perim.y,
      focus: s.focus,
      normal: { x: rotNorm.x - cx, y: rotNorm.y - cy },
    };
  });
}

/**
 * Smoothly snap a pointer near a shape's cardinal port (N/E/S/W) for clean, magnetic diagram linking.
 * Falls back to null if the pointer is deeper inside the shape so dynamic perimeter tracking takes over.
 */
export function findMagneticPortSnap(
  scenePt: Point,
  el: DrawElement,
  zoom = 1,
  gap = 6
): QuickPortPosition | null {
  const ports = getShapeQuickPorts(el, 0, gap);
  const threshold = 22 / Math.max(0.25, zoom);
  let best: QuickPortPosition | null = null;
  let bestDist = threshold;
  for (const port of ports) {
    const d = Math.hypot(scenePt.x - port.perimeterX, scenePt.y - port.perimeterY);
    if (d <= bestDist) {
      bestDist = d;
      best = port;
    }
  }
  return best;
}

export function findBindTarget(
  scenePt: Point,
  elements: DrawElement[],
  excludeIds: Set<string>,
  maxGap = 18
): { element: DrawElement; binding: BindingRef } | null {
  // Pass 1: prefer top-most direct border/text/filled hit within maxGap
  for (let i = elements.length - 1; i >= 0; i -= 1) {
    const el = elements[i];
    if (excludeIds.has(el.id) || !BINDABLE_TYPES.has(el.type)) continue;
    if (hitTestElement(el, scenePt, maxGap * 0.6)) {
      const center = getElementCenter(el);
      const b = getElementBounds(el);
      const focus = Math.atan2((scenePt.y - center.y) / Math.max(1, b.height), (scenePt.x - center.x) / Math.max(1, b.width));
      return {
        element: el,
        binding: { elementId: el.id, focus, gap: 6 },
      };
    }
  }

  // Pass 2: allow binding anywhere inside transparent shapes (smallest container wins)
  let bestEl: DrawElement | null = null;
  let bestArea = Infinity;
  for (let i = elements.length - 1; i >= 0; i -= 1) {
    const el = elements[i];
    if (excludeIds.has(el.id) || !BINDABLE_TYPES.has(el.type)) continue;
    if (isPointInsideShape(el, scenePt, maxGap)) {
      const area = Math.max(1, el.width) * Math.max(1, el.height);
      if (area < bestArea) {
        bestArea = area;
        bestEl = el;
      }
    }
  }

  if (!bestEl) return null;
  const center = getElementCenter(bestEl);
  const b = getElementBounds(bestEl);
  const focus = Math.atan2((scenePt.y - center.y) / Math.max(1, b.height), (scenePt.x - center.x) / Math.max(1, b.width));
  return {
    element: bestEl,
    binding: { elementId: bestEl.id, focus, gap: 6 },
  };
}

/** Compute where an arrow pointing toward `towardPt` cleanly meets `el`'s boundary. */
export function getPerimeterPoint(
  el: DrawElement,
  towardPt: Point,
  gap = 6,
  fallbackFocus = 0
): Point {
  const b = getElementBounds(el);
  const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const localToward = rotatePoint(towardPt, center, -el.angle);
  let dx = localToward.x - center.x;
  let dy = localToward.y - center.y;

  const rx = b.width / 2 + gap;
  const ry = b.height / 2 + gap;

  if (Math.hypot(dx, dy) < 1e-3) {
    dx = Math.cos(fallbackFocus) * Math.max(1, rx);
    dy = Math.sin(fallbackFocus) * Math.max(1, ry);
    if (Math.hypot(dx, dy) < 1e-3) dx = rx;
  }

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

/** Determine the cardinal outward normal (left/right/top/bottom) of `anchorPt` on `el`. */
export function getShapeAnchorNormal(el: DrawElement, anchorPt: Point): Point {
  const b = getElementBounds(el);
  const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const local = rotatePoint(anchorPt, center, -el.angle);
  const nx = (local.x - center.x) / Math.max(1, b.width / 2);
  const ny = (local.y - center.y) / Math.max(1, b.height / 2);
  const localNormal =
    Math.abs(nx) >= Math.abs(ny)
      ? { x: nx >= 0 ? 1 : -1, y: 0 }
      : { x: 0, y: ny >= 0 ? 1 : -1 };
  const rotated = rotatePoint({ x: center.x + localNormal.x, y: center.y + localNormal.y }, center, el.angle);
  const rx = rotated.x - center.x;
  const ry = rotated.y - center.y;
  return Math.abs(rx) >= Math.abs(ry)
    ? { x: rx >= 0 ? 1 : -1, y: 0 }
    : { x: 0, y: ry >= 0 ? 1 : -1 };
}

function simplifyOrthogonalPoints(raw: Point[]): Point[] {
  const out: Point[] = [];
  for (const pt of raw) {
    const prev = out[out.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.5) continue;
    out.push(pt);
    while (out.length >= 3) {
      const a = out[out.length - 3];
      const b = out[out.length - 2];
      const c = out[out.length - 1];
      const sameX = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5;
      const sameY = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5;
      if (sameX || sameY) {
        out.splice(out.length - 2, 1);
      } else {
        break;
      }
    }
  }
  return out.length >= 2 ? out : raw.slice(0, 2);
}

function resolveAxisWithHysteresis(dx: number, dy: number, prevPoints?: Point[]): 'h' | 'v' {
  const diff = Math.abs(dx) - Math.abs(dy);
  if (Math.abs(diff) > 14 || !prevPoints || prevPoints.length < 3) {
    return Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
  }
  const firstSegDx = Math.abs(prevPoints[1].x - prevPoints[0].x);
  const firstSegDy = Math.abs(prevPoints[1].y - prevPoints[0].y);
  return firstSegDx >= firstSegDy ? 'h' : 'v';
}

function routeBaseElbowPoints(
  dx: number,
  dy: number,
  hints?: ConnectorRoutingHints
): Point[] {
  const stub = 24;
  const sNorm = hints?.startNormal;
  const eNorm = hints?.endNormal;

  if (!sNorm && !eNorm) {
    const axis = resolveAxisWithHysteresis(dx, dy, hints?.prevPoints);
    if (axis === 'h') {
      const midX = dx / 2;
      return simplifyOrthogonalPoints([
        { x: 0, y: 0 },
        { x: midX, y: 0 },
        { x: midX, y: dy },
        { x: dx, y: dy },
      ]);
    }
    const midY = dy / 2;
    return simplifyOrthogonalPoints([
      { x: 0, y: 0 },
      { x: 0, y: midY },
      { x: dx, y: midY },
      { x: dx, y: dy },
    ]);
  }

  const startDir = sNorm ?? (Math.abs(dx) >= Math.abs(dy) ? { x: dx >= 0 ? 1 : -1, y: 0 } : { x: 0, y: dy >= 0 ? 1 : -1 });
  const endDir = eNorm ?? { x: -startDir.x, y: -startDir.y };

  const startHoriz = Math.abs(startDir.x) >= Math.abs(startDir.y);
  const endHoriz = Math.abs(endDir.x) >= Math.abs(endDir.y);

  // Case 1: Both horizontal normals
  if (startHoriz && endHoriz) {
    const sx = startDir.x >= 0 ? 1 : -1;
    const ex = endDir.x >= 0 ? 1 : -1;
    if (sx !== ex) {
      if (dx * sx >= 8) {
        const midX = dx / 2;
        return simplifyOrthogonalPoints([
          { x: 0, y: 0 },
          { x: midX, y: 0 },
          { x: midX, y: dy },
          { x: dx, y: dy },
        ]);
      }
      const outX = sx * stub;
      const inX = dx + ex * stub;
      const midY = Math.abs(dy) >= 48 ? dy / 2 : dy >= 0 ? -42 : 42;
      return simplifyOrthogonalPoints([
        { x: 0, y: 0 },
        { x: outX, y: 0 },
        { x: outX, y: midY },
        { x: inX, y: midY },
        { x: inX, y: dy },
        { x: dx, y: dy },
      ]);
    }
    const extremeX = sx > 0 ? Math.max(0, dx) + stub : Math.min(0, dx) - stub;
    return simplifyOrthogonalPoints([
      { x: 0, y: 0 },
      { x: extremeX, y: 0 },
      { x: extremeX, y: dy },
      { x: dx, y: dy },
    ]);
  }

  // Case 2: Both vertical normals
  if (!startHoriz && !endHoriz) {
    const sy = startDir.y >= 0 ? 1 : -1;
    const ey = endDir.y >= 0 ? 1 : -1;
    if (sy !== ey) {
      if (dy * sy >= 8) {
        const midY = dy / 2;
        return simplifyOrthogonalPoints([
          { x: 0, y: 0 },
          { x: 0, y: midY },
          { x: dx, y: midY },
          { x: dx, y: dy },
        ]);
      }
      const outY = sy * stub;
      const inY = dy + ey * stub;
      const midX = Math.abs(dx) >= 48 ? dx / 2 : dx >= 0 ? -42 : 42;
      return simplifyOrthogonalPoints([
        { x: 0, y: 0 },
        { x: 0, y: outY },
        { x: midX, y: outY },
        { x: midX, y: inY },
        { x: dx, y: inY },
        { x: dx, y: dy },
      ]);
    }
    const extremeY = sy > 0 ? Math.max(0, dy) + stub : Math.min(0, dy) - stub;
    return simplifyOrthogonalPoints([
      { x: 0, y: 0 },
      { x: 0, y: extremeY },
      { x: dx, y: extremeY },
      { x: dx, y: dy },
    ]);
  }

  // Case 3: Orthogonal exit & entry (L-bend when clear, 4-segment wrap otherwise)
  if (startHoriz && !endHoriz) {
    const sx = startDir.x >= 0 ? 1 : -1;
    const ey = endDir.y >= 0 ? 1 : -1;
    if (dx * sx >= 8 && (0 - dy) * ey <= -8) {
      return simplifyOrthogonalPoints([
        { x: 0, y: 0 },
        { x: dx, y: 0 },
        { x: dx, y: dy },
      ]);
    }
    const outX = dx * sx >= stub ? dx / 2 : sx * stub;
    const inY = dy + ey * stub;
    return simplifyOrthogonalPoints([
      { x: 0, y: 0 },
      { x: outX, y: 0 },
      { x: outX, y: inY },
      { x: dx, y: inY },
      { x: dx, y: dy },
    ]);
  }

  const sy = startDir.y >= 0 ? 1 : -1;
  const ex = endDir.x >= 0 ? 1 : -1;
  if (dy * sy >= 8 && (0 - dx) * ex <= -8) {
    return simplifyOrthogonalPoints([
      { x: 0, y: 0 },
      { x: 0, y: dy },
      { x: dx, y: dy },
    ]);
  }
  const outY = dy * sy >= stub ? dy / 2 : sy * stub;
  const inX = dx + ex * stub;
  return simplifyOrthogonalPoints([
    { x: 0, y: 0 },
    { x: 0, y: outY },
    { x: inX, y: outY },
    { x: inX, y: dy },
    { x: dx, y: dy },
  ]);
}

function pointStrictlyInsideBox(pt: Point, box: Bounds): boolean {
  return pt.x > box.x && pt.x < box.x + box.width && pt.y > box.y && pt.y < box.y + box.height;
}

function orthoSegmentHitsBox(a: Point, b: Point, box: Bounds): boolean {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  if (Math.abs(a.y - b.y) < 0.75) {
    const y = (a.y + b.y) / 2;
    return y > box.y && y < box.y + box.height && maxX > box.x && minX < box.x + box.width;
  }
  if (Math.abs(a.x - b.x) < 0.75) {
    const x = (a.x + b.x) / 2;
    return x > box.x && x < box.x + box.width && maxY > box.y && minY < box.y + box.height;
  }
  return maxX > box.x && minX < box.x + box.width && maxY > box.y && minY < box.y + box.height;
}

function countPathCollisions(pts: Point[], boxes: Bounds[]): number {
  let hits = 0;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    for (const box of boxes) {
      if (orthoSegmentHitsBox(a, b, box)) {
        hits += 1;
      }
    }
  }
  return hits;
}

function scoreOrthoPath(pts: Point[], boxes: Bounds[]): number {
  const collisions = countPathCollisions(pts, boxes);
  let len = 0;
  for (let i = 0; i < pts.length - 1; i += 1) {
    len += Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y);
  }
  const bends = Math.max(0, pts.length - 2);
  return collisions * 1_000_000 + len + bends * 28;
}

function dedupeSortedCoords(raw: number[], maxCount: number): number[] {
  const sorted = [...raw].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || Math.abs(v - out[out.length - 1]) > 2) {
      out.push(v);
    }
  }
  if (out.length <= maxCount) return out;
  const step = (out.length - 1) / (maxCount - 1);
  const sampled: number[] = [];
  for (let i = 0; i < maxCount; i += 1) {
    sampled.push(out[Math.round(i * step)]);
  }
  return sampled;
}

/** Compact orthogonal visibility-graph shortest path with bend penalty (<0.3ms). */
function routeViaVisibilityGrid(
  dx: number,
  dy: number,
  startStub: Point,
  endStub: Point,
  boxes: Bounds[]
): Point[] | null {
  const xsRaw = [0, dx, startStub.x, endStub.x];
  const ysRaw = [0, dy, startStub.y, endStub.y];
  const pad = 4;
  for (const b of boxes) {
    xsRaw.push(b.x - pad, b.x + b.width + pad);
    ysRaw.push(b.y - pad, b.y + b.height + pad);
  }
  const xs = dedupeSortedCoords(xsRaw, 20);
  const ys = dedupeSortedCoords(ysRaw, 20);
  // Guarantee exact start/end stub coordinates exist
  const ensureCoord = (arr: number[], val: number) => {
    if (!arr.some((v) => Math.abs(v - val) < 1)) {
      arr.push(val);
      arr.sort((a, b) => a - b);
    }
  };
  ensureCoord(xs, startStub.x);
  ensureCoord(xs, endStub.x);
  ensureCoord(ys, startStub.y);
  ensureCoord(ys, endStub.y);

  const findNearest = (arr: number[], val: number) => {
    let bestIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < arr.length; i += 1) {
      const d = Math.abs(arr[i] - val);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const W = xs.length;
  const H = ys.length;
  const sx = findNearest(xs, startStub.x);
  const sy = findNearest(ys, startStub.y);
  const tx = findNearest(xs, endStub.x);
  const ty = findNearest(ys, endStub.y);

  // State index: (y * W + x) * 2 + dir (0 = came horizontally, 1 = came vertically)
  const totalStates = W * H * 2;
  const dist = new Float64Array(totalStates).fill(Infinity);
  const prev = new Int32Array(totalStates).fill(-1);
  const visited = new Uint8Array(totalStates);

  const startStateH = (sy * W + sx) * 2;
  const startStateV = startStateH + 1;
  dist[startStateH] = 0;
  dist[startStateV] = 0;

  const targetCell = ty * W + tx;
  let bestTargetState = -1;

  for (let iter = 0; iter < totalStates; iter += 1) {
    let u = -1;
    let bestD = Infinity;
    for (let i = 0; i < totalStates; i += 1) {
      if (!visited[i] && dist[i] < bestD) {
        bestD = dist[i];
        u = i;
      }
    }
    if (u === -1 || bestD === Infinity) break;
    visited[u] = 1;

    const cell = u >> 1;
    const uDir = u & 1;
    if (cell === targetCell) {
      bestTargetState = u;
      break;
    }

    const cx = cell % W;
    const cy = Math.floor(cell / W);
    const ptA = { x: xs[cx], y: ys[cy] };

    const neighbors: [number, number, number][] = [];
    if (cx > 0) neighbors.push([cx - 1, cy, 0]);
    if (cx < W - 1) neighbors.push([cx + 1, cy, 0]);
    if (cy > 0) neighbors.push([cx, cy - 1, 1]);
    if (cy < H - 1) neighbors.push([cx, cy + 1, 1]);

    for (const [nx, ny, nDir] of neighbors) {
      const ptB = { x: xs[nx], y: ys[ny] };
      let blocked = false;
      for (const box of boxes) {
        if (orthoSegmentHitsBox(ptA, ptB, box)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      const stepLen = Math.abs(ptB.x - ptA.x) + Math.abs(ptB.y - ptA.y);
      const bendCost = uDir === nDir ? 0 : 32;
      const v = (ny * W + nx) * 2 + nDir;
      const cand = bestD + stepLen + bendCost;
      if (cand < dist[v]) {
        dist[v] = cand;
        prev[v] = u;
      }
    }
  }

  if (bestTargetState === -1) return null;
  const rev: Point[] = [];
  let cur = bestTargetState;
  while (cur !== -1) {
    const cell = cur >> 1;
    rev.push({ x: xs[cell % W], y: ys[Math.floor(cell / W)] });
    cur = prev[cur];
  }
  rev.reverse();
  return simplifyOrthogonalPoints([{ x: 0, y: 0 }, ...rev, { x: dx, y: dy }]);
}

function routeElbowPoints(
  startAbs: Point,
  dx: number,
  dy: number,
  hints?: ConnectorRoutingHints
): Point[] {
  const basePts = routeBaseElbowPoints(dx, dy, hints);
  const rawObstacles = hints?.obstacles;
  if (!rawObstacles || rawObstacles.length === 0) return basePts;

  const pad = 14;
  const startPt = { x: 0, y: 0 };
  const endPt = { x: dx, y: dy };

  // Convert obstacles to local coordinates relative to startAbs, filtering out any that swallow endpoints
  const boxes: Bounds[] = [];
  for (const o of rawObstacles) {
    const local: Bounds = {
      x: o.x - startAbs.x - pad,
      y: o.y - startAbs.y - pad,
      width: o.width + pad * 2,
      height: o.height + pad * 2,
    };
    if (pointStrictlyInsideBox(startPt, local) || pointStrictlyInsideBox(endPt, local)) {
      continue;
    }
    boxes.push(local);
  }
  if (boxes.length === 0 || countPathCollisions(basePts, boxes) === 0) {
    return basePts;
  }

  // Compute blocking obstacle union bounds (expanding across adjacent colliding boxes)
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < basePts.length - 1; i += 1) {
    for (const b of boxes) {
      if (orthoSegmentHitsBox(basePts[i], basePts[i + 1], b)) {
        if (b.x < minX) minX = b.x;
        if (b.y < minY) minY = b.y;
        if (b.x + b.width > maxX) maxX = b.x + b.width;
        if (b.y + b.height > maxY) maxY = b.y + b.height;
      }
    }
  }

  const stub = 18;
  const sNorm = hints?.startNormal;
  const eNorm = hints?.endNormal;
  const startStub: Point = sNorm
    ? { x: sNorm.x * stub, y: sNorm.y * stub }
    : { x: 0, y: 0 };
  const endStub: Point = eNorm
    ? { x: dx + eNorm.x * stub, y: dy + eNorm.y * stub }
    : { x: dx, y: dy };

  const clearance = 6;
  const topY = minY - clearance;
  const bottomY = maxY + clearance;
  const leftX = minX - clearance;
  const rightX = maxX + clearance;

  const candidates: Point[][] = [
    basePts,
    // Route over the obstacle cluster
    simplifyOrthogonalPoints([
      startPt,
      startStub,
      { x: startStub.x, y: topY },
      { x: endStub.x, y: topY },
      endStub,
      endPt,
    ]),
    // Route under the obstacle cluster
    simplifyOrthogonalPoints([
      startPt,
      startStub,
      { x: startStub.x, y: bottomY },
      { x: endStub.x, y: bottomY },
      endStub,
      endPt,
    ]),
    // Route around the left of the obstacle cluster
    simplifyOrthogonalPoints([
      startPt,
      startStub,
      { x: leftX, y: startStub.y },
      { x: leftX, y: endStub.y },
      endStub,
      endPt,
    ]),
    // Route around the right of the obstacle cluster
    simplifyOrthogonalPoints([
      startPt,
      startStub,
      { x: rightX, y: startStub.y },
      { x: rightX, y: endStub.y },
      endStub,
      endPt,
    ]),
    // Direct L-bends around corners (often cleaner when start/end aren't bound)
    simplifyOrthogonalPoints([startPt, { x: leftX, y: 0 }, { x: leftX, y: dy }, endPt]),
    simplifyOrthogonalPoints([startPt, { x: rightX, y: 0 }, { x: rightX, y: dy }, endPt]),
    simplifyOrthogonalPoints([startPt, { x: 0, y: topY }, { x: dx, y: topY }, endPt]),
    simplifyOrthogonalPoints([startPt, { x: 0, y: bottomY }, { x: dx, y: bottomY }, endPt]),
  ];

  let bestPts = basePts;
  let bestScore = scoreOrthoPath(basePts, boxes);
  for (const cand of candidates) {
    const s = scoreOrthoPath(cand, boxes);
    if (s < bestScore) {
      bestScore = s;
      bestPts = cand;
    }
  }

  // If every simple detour still clips a second obstacle, run exact orthogonal visibility-grid shortest path
  if (countPathCollisions(bestPts, boxes) > 0) {
    const gridPath = routeViaVisibilityGrid(dx, dy, startStub, endStub, boxes);
    if (gridPath) {
      const gs = scoreOrthoPath(gridPath, boxes);
      if (gs < bestScore) {
        bestPts = gridPath;
      }
    }
  }

  return bestPts;
}

export function buildConnectorPoints(
  startAbs: Point,
  endAbs: Point,
  elbowed: boolean,
  hints?: ConnectorRoutingHints
): {
  x: number;
  y: number;
  points: Point[];
} {
  const dx = endAbs.x - startAbs.x;
  const dy = endAbs.y - startAbs.y;

  if (hints?.waypoints && hints.waypoints.length > 0) {
    return {
      x: startAbs.x,
      y: startAbs.y,
      points: [
        { x: 0, y: 0 },
        ...hints.waypoints.map((wp) => ({ x: wp.x, y: wp.y })),
        { x: dx, y: dy },
      ],
    };
  }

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

  return {
    x: startAbs.x,
    y: startAbs.y,
    points: routeElbowPoints(startAbs, dx, dy, hints),
  };
}

/** Map a quadratic curve control point cleanly into chord-local (along, perp) space across endpoint moves. */
export function projectCurvePointAcrossChord(
  oldCurveRel: Point,
  oldOrigin: Point,
  currStart: Point,
  currEnd: Point,
  nextStart: Point,
  nextEnd: Point
): Point {
  const oldDx = currEnd.x - currStart.x;
  const oldDy = currEnd.y - currStart.y;
  const oldLen = Math.hypot(oldDx, oldDy);

  const newDx = nextEnd.x - nextStart.x;
  const newDy = nextEnd.y - nextStart.y;
  const newLen = Math.hypot(newDx, newDy);

  if (oldLen < 4 || newLen < 4) {
    const oldMidX = (currStart.x + currEnd.x) / 2;
    const oldMidY = (currStart.y + currEnd.y) / 2;
    const newMidX = (nextStart.x + nextEnd.x) / 2;
    const newMidY = (nextStart.y + nextEnd.y) / 2;
    return {
      x: newMidX + (oldOrigin.x + oldCurveRel.x - oldMidX) - nextStart.x,
      y: newMidY + (oldOrigin.y + oldCurveRel.y - oldMidY) - nextStart.y,
    };
  }

  const ux = oldDx / oldLen;
  const uy = oldDy / oldLen;
  const nx = -uy;
  const ny = ux;

  const relX = oldOrigin.x + oldCurveRel.x - currStart.x;
  const relY = oldOrigin.y + oldCurveRel.y - currStart.y;

  const alongRatio = clamp((relX * ux + relY * uy) / oldLen, -1.5, 2.5);
  const perpRatio = clamp((relX * nx + relY * ny) / oldLen, -2.5, 2.5);

  const nux = newDx / newLen;
  const nuy = newDy / newLen;
  const nnx = -nuy;
  const nny = nux;

  return {
    x: nux * (alongRatio * newLen) + nnx * (perpRatio * newLen),
    y: nuy * (alongRatio * newLen) + nny * (perpRatio * newLen),
  };
}

function arePointsEqual(a: Point[], b: Point[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (Math.abs(a[i].x - b[i].x) > 0.25 || Math.abs(a[i].y - b[i].y) > 0.25) return false;
  }
  return true;
}

/** Re-anchor bound arrows/lines cleanly while preserving curves, manual waypoints, and obstacle-aware elbows. */
export function syncBoundConnectors(elements: DrawElement[], changedIds: Set<string>): DrawElement[] {
  if (changedIds.size === 0) return elements;
  const byId = new Map(elements.map((el) => [el.id, el]));
  const changedHasObstacle = Array.from(changedIds).some((id) => {
    const item = byId.get(id);
    return Boolean(item && OBSTACLE_TYPES.has(item.type));
  });

  return elements.map((el) => {
    if ((el.type !== 'arrow' && el.type !== 'line') || !el.points || el.points.length < 2) {
      return el;
    }

    const startTarget = el.startBinding ? byId.get(el.startBinding.elementId) : undefined;
    const endTarget = el.endBinding ? byId.get(el.endBinding.elementId) : undefined;
    const touchesStart = Boolean(startTarget && changedIds.has(startTarget.id));
    const touchesEnd = Boolean(endTarget && changedIds.has(endTarget.id));
    const hasManualWaypoints = Boolean(el.waypoints && el.waypoints.length > 0);
    const shouldCheckObstacleReroute =
      Boolean(el.elbowed) && !hasManualWaypoints && changedHasObstacle && !changedIds.has(el.id);

    if (!touchesStart && !touchesEnd && !shouldCheckObstacleReroute) return el;

    const currStart: Point = { x: el.x + el.points[0].x, y: el.y + el.points[0].y };
    const currEnd: Point = {
      x: el.x + el.points[el.points.length - 1].x,
      y: el.y + el.points[el.points.length - 1].y,
    };

    const nextWaypointsAbs = hasManualWaypoints
      ? el.waypoints!.map((wp) => ({ x: el.x + wp.x, y: el.y + wp.y }))
      : null;

    const refForStart = nextWaypointsAbs
      ? nextWaypointsAbs[0]
      : endTarget
        ? getElementCenter(endTarget)
        : currEnd;
    const refForEnd = nextWaypointsAbs
      ? nextWaypointsAbs[nextWaypointsAbs.length - 1]
      : startTarget
        ? getElementCenter(startTarget)
        : currStart;

    const nextStart =
      startTarget && (touchesStart || touchesEnd)
        ? getPerimeterPoint(startTarget, refForStart, el.startBinding?.gap ?? 6, el.startBinding?.focus ?? 0)
        : currStart;
    const nextEnd =
      endTarget && (touchesStart || touchesEnd)
        ? getPerimeterPoint(endTarget, refForEnd, el.endBinding?.gap ?? 6, el.endBinding?.focus ?? Math.PI)
        : currEnd;

    let nextCurve = el.curvePoint ?? null;
    if (nextCurve && !el.elbowed && !hasManualWaypoints) {
      nextCurve = projectCurvePointAcrossChord(
        nextCurve,
        { x: el.x, y: el.y },
        currStart,
        currEnd,
        nextStart,
        nextEnd
      );
    }

    const nextWaypointsRel = nextWaypointsAbs
      ? nextWaypointsAbs.map((wp) => ({ x: wp.x - nextStart.x, y: wp.y - nextStart.y }))
      : undefined;

    const excludeObstacles = new Set<string>([el.id]);
    if (startTarget) excludeObstacles.add(startTarget.id);
    if (endTarget) excludeObstacles.add(endTarget.id);
    const obstacles =
      el.elbowed && !hasManualWaypoints
        ? collectRoutingObstacles(elements, excludeObstacles)
        : undefined;

    const routed = buildConnectorPoints(nextStart, nextEnd, Boolean(el.elbowed), {
      startNormal: startTarget ? getShapeAnchorNormal(startTarget, nextStart) : null,
      endNormal: endTarget ? getShapeAnchorNormal(endTarget, nextEnd) : null,
      prevPoints: el.points,
      obstacles,
      waypoints: nextWaypointsRel,
    });

    if (
      !touchesStart &&
      !touchesEnd &&
      Math.abs(routed.x - el.x) < 0.25 &&
      Math.abs(routed.y - el.y) < 0.25 &&
      arePointsEqual(el.points, routed.points)
    ) {
      return el;
    }

    return {
      ...el,
      x: routed.x,
      y: routed.y,
      points: routed.points,
      waypoints: nextWaypointsRel,
      curvePoint: nextCurve,
      updatedAt: Date.now(),
    };
  });
}

/** Return the visual midpoint where a label sits cleanly along a straight, curved, or elbowed connector. */
export function getConnectorLabelCenter(el: DrawElement): Point {
  const pts = el.points ?? [];
  if (pts.length === 0) return { x: el.x, y: el.y };
  if (pts.length === 1) return { x: el.x + pts[0].x, y: el.y + pts[0].y };

  const abs = pts.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
  if (el.curvePoint && !el.elbowed) {
    return evalQuadratic(
      abs[0],
      { x: el.x + el.curvePoint.x, y: el.y + el.curvePoint.y },
      abs[abs.length - 1],
      0.5
    );
  }

  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < abs.length - 1; i += 1) {
    const l = Math.hypot(abs[i + 1].x - abs[i].x, abs[i + 1].y - abs[i].y);
    segLens.push(l);
    totalLen += l;
  }
  if (totalLen < 1e-3) return abs[0];

  const half = totalLen / 2;
  let acc = 0;
  for (let i = 0; i < segLens.length; i += 1) {
    const l = segLens[i];
    if (acc + l >= half) {
      const t = (half - acc) / Math.max(1e-6, l);
      return {
        x: abs[i].x + (abs[i + 1].x - abs[i].x) * t,
        y: abs[i].y + (abs[i + 1].y - abs[i].y) * t,
      };
    }
    acc += l;
  }
  return abs[abs.length - 1];
}
