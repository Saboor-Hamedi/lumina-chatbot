import type { Point } from '../types/draw';

/**
 * Compute smooth variable-width ink ribbon polygon vertices around a freedraw stroke
 * (inspired by perfect-freehand) with adaptive gap subdivision, anti-pinch normal
 * smoothing, and semicircular start/end caps so stylus, touch, and fast mouse
 * strokes render with crisp calligraphic tapering and buttery-smooth curves.
 */
export function buildInkRibbonOutline(
  rawPoints: Point[],
  rawPressures: number[] | undefined,
  baseWidth: number,
  originX: number,
  originY: number
): Point[] {
  if (rawPoints.length === 0) return [];
  if (rawPoints.length === 1) {
    const r = Math.max(1.2, baseWidth * 0.65);
    const p = { x: originX + rawPoints[0].x, y: originY + rawPoints[0].y };
    const circle: Point[] = [];
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      circle.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
    }
    return circle;
  }

  // 1. Streamline points for silky hand stabilization while keeping crisp start/end anchors
  const streamlined: Point[] = [];
  const streamlinedPressures: number[] = [];
  let prev = { x: originX + rawPoints[0].x, y: originY + rawPoints[0].y };
  streamlined.push(prev);
  streamlinedPressures.push(rawPressures?.[0] ?? 0.5);

  const streamline = 0.44;
  for (let i = 1; i < rawPoints.length; i += 1) {
    const target = { x: originX + rawPoints[i].x, y: originY + rawPoints[i].y };
    const smoothed = {
      x: prev.x + (target.x - prev.x) * (1 - streamline),
      y: prev.y + (target.y - prev.y) * (1 - streamline),
    };
    if (Math.hypot(smoothed.x - prev.x, smoothed.y - prev.y) >= 0.45 || i === rawPoints.length - 1) {
      streamlined.push(smoothed);
      streamlinedPressures.push(rawPressures?.[i] ?? 0.5);
      prev = smoothed;
    }
  }
  // Keep exact final endpoint so pen release feels responsive
  const lastRaw = rawPoints[rawPoints.length - 1];
  streamlined[streamlined.length - 1] = { x: originX + lastRaw.x, y: originY + lastRaw.y };

  // 2. Subdivide sparse fast-mouse spans with smooth quadratic midpoints so rapid arcs stay fluid
  const pts: Point[] = [streamlined[0]];
  const pressures: number[] = [streamlinedPressures[0]];
  for (let i = 1; i < streamlined.length; i += 1) {
    const pPrev = streamlined[i - 1];
    const pCurr = streamlined[i];
    const dist = Math.hypot(pCurr.x - pPrev.x, pCurr.y - pPrev.y);
    if (dist > 14 && i < streamlined.length - 1) {
      const steps = Math.min(4, Math.ceil(dist / 10));
      const pNext = streamlined[i + 1];
      const endMid = { x: (pCurr.x + pNext.x) / 2, y: (pCurr.y + pNext.y) / 2 };
      const pr0 = streamlinedPressures[i - 1];
      const pr1 = streamlinedPressures[i];
      for (let s = 1; s < steps; s += 1) {
        const t = s / steps;
        const u = 1 - t;
        pts.push({
          x: u * u * pPrev.x + 2 * u * t * pCurr.x + t * t * endMid.x,
          y: u * u * pPrev.y + 2 * u * t * pCurr.y + t * t * endMid.y,
        });
        pressures.push(pr0 + (pr1 - pr0) * t);
      }
    }
    pts.push(pCurr);
    pressures.push(streamlinedPressures[i]);
  }

  const n = pts.length;
  const maxHalf = Math.max(0.95, baseWidth * 0.86);
  const minHalf = Math.max(0.45, baseWidth * 0.24);

  const leftSide: Point[] = [];
  const rightSide: Point[] = [];
  const radii: number[] = [];
  let prevNx = 0;
  let prevNy = -1;

  for (let i = 0; i < n; i += 1) {
    const curr = pts[i];
    const next = i < n - 1 ? pts[i + 1] : curr;
    const prevPt = i > 0 ? pts[i - 1] : curr;

    let tx = next.x - prevPt.x;
    let ty = next.y - prevPt.y;
    const len = Math.hypot(tx, ty);
    let nx: number;
    let ny: number;
    if (len > 1e-4) {
      tx /= len;
      ty /= len;
      nx = -ty;
      ny = tx;
      // Blend normal gently on sharp hairpin bends to prevent ribbon twisting
      if (i > 0) {
        const dot = nx * prevNx + ny * prevNy;
        if (dot > -0.25) {
          const bx = prevNx * 0.22 + nx * 0.78;
          const by = prevNy * 0.22 + ny * 0.78;
          const bLen = Math.hypot(bx, by) || 1;
          nx = bx / bLen;
          ny = by / bLen;
        }
      }
    } else {
      nx = prevNx;
      ny = prevNy;
    }
    prevNx = nx;
    prevNy = ny;

    // Natural start & end calligraphic taper weighted by stylus/velocity pressure
    const endTaper = n <= 3 ? 0.85 : Math.min(1, i / 2.4, (n - 1 - i) / 2.4);
    const pFactor = 0.34 + pressures[i] * 0.66;
    const radius = minHalf + (maxHalf - minHalf) * pFactor * (0.42 + 0.58 * endTaper);
    radii.push(radius);

    leftSide.push({ x: curr.x + nx * radius, y: curr.y + ny * radius });
    rightSide.push({ x: curr.x - nx * radius, y: curr.y - ny * radius });
  }

  // 3. Semicircular end cap around final point
  const endCap: Point[] = [];
  const endCenter = pts[n - 1];
  const endR = radii[n - 1];
  const endStartAngle = Math.atan2(leftSide[n - 1].y - endCenter.y, leftSide[n - 1].x - endCenter.x);
  for (let s = 1; s <= 4; s += 1) {
    const a = endStartAngle - (s / 5) * Math.PI;
    endCap.push({
      x: endCenter.x + Math.cos(a) * endR,
      y: endCenter.y + Math.sin(a) * endR,
    });
  }

  // 4. Semicircular start cap around initial point
  const startCap: Point[] = [];
  const startCenter = pts[0];
  const startR = radii[0];
  const startAngle = Math.atan2(rightSide[0].y - startCenter.y, rightSide[0].x - startCenter.x);
  for (let s = 1; s <= 4; s += 1) {
    const a = startAngle - (s / 5) * Math.PI;
    startCap.push({
      x: startCenter.x + Math.cos(a) * startR,
      y: startCenter.y + Math.sin(a) * startR,
    });
  }

  return [...leftSide, ...endCap, ...rightSide.reverse(), ...startCap];
}

export function buildInkPath2D(outline: Point[]): Path2D | null {
  if (typeof Path2D === 'undefined' || outline.length < 3) return null;
  const path = new Path2D();
  const mid0 = {
    x: (outline[0].x + outline[1].x) / 2,
    y: (outline[0].y + outline[1].y) / 2,
  };
  path.moveTo(mid0.x, mid0.y);
  for (let i = 1; i < outline.length; i += 1) {
    const p0 = outline[i];
    const p1 = outline[(i + 1) % outline.length];
    path.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
  }
  path.closePath();
  return path;
}

/**
 * Derive normalized pen/velocity pressure (0.15 .. 0.95).
 * Uses real stylus `e.pressure` when non-default, otherwise simulates smooth velocity tapering.
 */
export function resolveStrokePressure(
  rawPressure: number,
  pointerType: string,
  dx: number,
  dy: number,
  prevPressure: number
): number {
  if (pointerType === 'pen' && rawPressure > 0 && rawPressure !== 0.5) {
    return Math.max(0.12, Math.min(1, rawPressure));
  }
  const dist = Math.hypot(dx, dy);
  const speedNorm = Math.min(1, dist / 28);
  const velocityTarget = 0.86 - speedNorm * 0.52;
  return prevPressure * 0.6 + velocityTarget * 0.4;
}
