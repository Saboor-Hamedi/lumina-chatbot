import * as THREE from 'three';

export interface Pt2 {
  x: number;
  y: number;
}

export const ISO_THRESHOLD = 124;

export function signedPolygonArea(pts: Pt2[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

export function pointInPolygon(pt: Pt2, poly: Pt2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distPointToSegSq(p: Pt2, a: Pt2, b: Pt2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) {
    const px = p.x - a.x;
    const py = p.y - a.y;
    return px * px + py * py;
  }
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const px = p.x - (a.x + t * dx);
  const py = p.y - (a.y + t * dy);
  return px * px + py * py;
}

function rdpOpen(pts: Pt2[], epsSq: number): Pt2[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let maxIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = distPointToSegSq(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > epsSq) {
    const left = rdpOpen(pts.slice(0, maxIdx + 1), epsSq);
    const right = rdpOpen(pts.slice(maxIdx), epsSq);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

export function simplifyClosedLoop(pts: Pt2[], epsilon: number): Pt2[] {
  if (pts.length < 4) return pts;
  let farIdx = 1;
  let farDist = -1;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[0].x;
    const dy = pts[i].y - pts[0].y;
    const d = dx * dx + dy * dy;
    if (d > farDist) {
      farDist = d;
      farIdx = i;
    }
  }
  const epsSq = epsilon * epsilon;
  const halfA = rdpOpen(pts.slice(0, farIdx + 1), epsSq);
  const halfB = rdpOpen(pts.slice(farIdx).concat([pts[0]]), epsSq);
  const merged = halfA.slice(0, -1).concat(halfB.slice(0, -1));
  return merged.length >= 3 ? merged : pts;
}

export function smoothCurvesPreserveCorners(pts: Pt2[]): Pt2[] {
  const n = pts.length;
  if (n < 5) return pts;
  const out: Pt2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 1e-4 || len2 < 1e-4) {
      out.push(curr);
      continue;
    }
    const cosAngle = (v1x * v2x + v1y * v2y) / (len1 * len2);
    if (cosAngle > 0.72 && len1 < 28 && len2 < 28) {
      out.push({
        x: prev.x * 0.2 + curr.x * 0.6 + next.x * 0.2,
        y: prev.y * 0.2 + curr.y * 0.6 + next.y * 0.2,
      });
    } else {
      out.push(curr);
    }
  }
  return out;
}

export function traceAlphaContours(alpha: Uint8Array, width: number, height: number): Pt2[][] {
  // Fast integer spatial hash avoids tens of thousands of string allocations per keystroke
  const keyOf = (x: number, y: number) =>
    ((Math.round(x * 16) & 0xffff) << 16) | (Math.round(y * 16) & 0xffff);

  // Scan tight non-empty alpha bounding box to skip empty padding pixels
  let minScanX = width - 1;
  let maxScanX = 0;
  let minScanY = height - 1;
  let maxScanY = 0;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (alpha[row + x] >= ISO_THRESHOLD) {
        if (x < minScanX) minScanX = x;
        if (x > maxScanX) maxScanX = x;
        if (y < minScanY) minScanY = y;
        if (y > maxScanY) maxScanY = y;
      }
    }
  }
  if (maxScanX < minScanX || maxScanY < minScanY) return [];
  const yStart = Math.max(0, minScanY - 1);
  const yEnd = Math.min(height - 2, maxScanY + 1);
  const xStart = Math.max(0, minScanX - 1);
  const xEnd = Math.min(width - 2, maxScanX + 1);

  interface EdgeSeg {
    a: Pt2;
    b: Pt2;
    used: boolean;
  }

  const segments: EdgeSeg[] = [];
  const startBuckets = new Map<number, number[]>();

  const pushSeg = (ax: number, ay: number, bx: number, by: number) => {
    if (Math.abs(ax - bx) < 1e-5 && Math.abs(ay - by) < 1e-5) return;
    const idx = segments.length;
    segments.push({ a: { x: ax, y: ay }, b: { x: bx, y: by }, used: false });
    const k = keyOf(ax, ay);
    let bucket = startBuckets.get(k);
    if (!bucket) {
      bucket = [];
      startBuckets.set(k, bucket);
    }
    bucket.push(idx);
  };

  const interp = (v0: number, v1: number): number => {
    const denom = v1 - v0;
    if (Math.abs(denom) < 1e-5) return 0.5;
    const t = (ISO_THRESHOLD - v0) / denom;
    return Math.max(0.05, Math.min(0.95, t));
  };

  for (let y = yStart; y <= yEnd; y++) {
    const row0 = y * width;
    const row1 = (y + 1) * width;
    for (let x = xStart; x <= xEnd; x++) {
      const a0 = alpha[row0 + x];
      const a1 = alpha[row0 + x + 1];
      const a2 = alpha[row1 + x + 1];
      const a3 = alpha[row1 + x];

      const mask =
        (a0 >= ISO_THRESHOLD ? 1 : 0) |
        (a1 >= ISO_THRESHOLD ? 2 : 0) |
        (a2 >= ISO_THRESHOLD ? 4 : 0) |
        (a3 >= ISO_THRESHOLD ? 8 : 0);
      if (mask === 0 || mask === 15) continue;

      const topX = x + interp(a0, a1);
      const topY = y;
      const rightX = x + 1;
      const rightY = y + interp(a1, a2);
      const botX = x + interp(a3, a2);
      const botY = y + 1;
      const leftX = x;
      const leftY = y + interp(a0, a3);

      switch (mask) {
        case 1:
          pushSeg(topX, topY, leftX, leftY);
          break;
        case 2:
          pushSeg(rightX, rightY, topX, topY);
          break;
        case 3:
          pushSeg(rightX, rightY, leftX, leftY);
          break;
        case 4:
          pushSeg(botX, botY, rightX, rightY);
          break;
        case 5: {
          const avg = (a0 + a1 + a2 + a3) * 0.25;
          if (avg >= ISO_THRESHOLD) {
            pushSeg(topX, topY, rightX, rightY);
            pushSeg(botX, botY, leftX, leftY);
          } else {
            pushSeg(topX, topY, leftX, leftY);
            pushSeg(botX, botY, rightX, rightY);
          }
          break;
        }
        case 6:
          pushSeg(botX, botY, topX, topY);
          break;
        case 7:
          pushSeg(botX, botY, leftX, leftY);
          break;
        case 8:
          pushSeg(leftX, leftY, botX, botY);
          break;
        case 9:
          pushSeg(topX, topY, botX, botY);
          break;
        case 10: {
          const avg = (a0 + a1 + a2 + a3) * 0.25;
          if (avg >= ISO_THRESHOLD) {
            pushSeg(rightX, rightY, botX, botY);
            pushSeg(leftX, leftY, topX, topY);
          } else {
            pushSeg(rightX, rightY, topX, topY);
            pushSeg(leftX, leftY, botX, botY);
          }
          break;
        }
        case 11:
          pushSeg(rightX, rightY, botX, botY);
          break;
        case 12:
          pushSeg(leftX, leftY, rightX, rightY);
          break;
        case 13:
          pushSeg(topX, topY, rightX, rightY);
          break;
        case 14:
          pushSeg(leftX, leftY, topX, topY);
          break;
      }
    }
  }

  const loops: Pt2[][] = [];
  for (let i = 0; i < segments.length; i++) {
    if (segments[i].used) continue;
    const loop: Pt2[] = [];
    let currIdx = i;
    let guard = 0;
    while (currIdx !== -1 && !segments[currIdx].used && guard < segments.length + 2) {
      guard++;
      const seg = segments[currIdx];
      seg.used = true;
      loop.push(seg.a);
      const nextKey = keyOf(seg.b.x, seg.b.y);
      const candidates = startBuckets.get(nextKey);
      let nextIdx = -1;
      if (candidates) {
        for (let c = 0; c < candidates.length; c++) {
          if (!segments[candidates[c]].used) {
            nextIdx = candidates[c];
            break;
          }
        }
      }
      currIdx = nextIdx;
    }
    if (loop.length >= 4) loops.push(loop);
  }
  return loops;
}

export function loopsToThreeShapes(
  rawLoops: Pt2[][],
  targetHeight: number
): { shapes: THREE.Shape[]; width: number; height: number } {
  const simplified: Array<{
    pts: Pt2[];
    absArea: number;
    bbox: [number, number, number, number];
  }> = [];

  for (const raw of rawLoops) {
    const rdp = simplifyClosedLoop(raw, 0.72);
    const smooth = smoothCurvesPreserveCorners(rdp);
    if (smooth.length < 3) continue;
    const absArea = Math.abs(signedPolygonArea(smooth));
    if (absArea < 8) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of smooth) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    simplified.push({ pts: smooth, absArea, bbox: [minX, minY, maxX, maxY] });
  }

  if (simplified.length === 0) return { shapes: [], width: 0, height: 0 };

  let gMinX = Infinity;
  let gMinY = Infinity;
  let gMaxX = -Infinity;
  let gMaxY = -Infinity;
  for (const item of simplified) {
    if (item.bbox[0] < gMinX) gMinX = item.bbox[0];
    if (item.bbox[1] < gMinY) gMinY = item.bbox[1];
    if (item.bbox[2] > gMaxX) gMaxX = item.bbox[2];
    if (item.bbox[3] > gMaxY) gMaxY = item.bbox[3];
  }

  const spanX = Math.max(1, gMaxX - gMinX);
  const spanY = Math.max(1, gMaxY - gMinY);
  const centerX = (gMinX + gMaxX) * 0.5;
  const centerY = (gMinY + gMaxY) * 0.5;
  const scale = targetHeight / spanY;

  simplified.sort((a, b) => b.absArea - a.absArea);

  const depthOf: number[] = new Array(simplified.length).fill(0);
  const parentOf: number[] = new Array(simplified.length).fill(-1);

  for (let i = 0; i < simplified.length; i++) {
    const samplePt = simplified[i].pts[0];
    let bestParent = -1;
    let count = 0;
    for (let j = 0; j < i; j++) {
      const bb = simplified[j].bbox;
      if (samplePt.x < bb[0] || samplePt.x > bb[2] || samplePt.y < bb[1] || samplePt.y > bb[3]) {
        continue;
      }
      if (pointInPolygon(samplePt, simplified[j].pts)) {
        count++;
        bestParent = j;
      }
    }
    depthOf[i] = count;
    parentOf[i] = bestParent;
  }

  const shapeByIdx = new Map<number, THREE.Shape>();
  const shapes: THREE.Shape[] = [];

  const toWorldPts = (pts: Pt2[], wantCCW: boolean): Pt2[] => {
    const mapped = pts.map((p) => ({
      x: (p.x - centerX) * scale,
      y: -(p.y - centerY) * scale,
    }));
    const isCCW = signedPolygonArea(mapped) > 0;
    if (isCCW !== wantCCW) mapped.reverse();
    return mapped;
  };

  for (let i = 0; i < simplified.length; i++) {
    if (depthOf[i] % 2 === 0) {
      const worldPts = toWorldPts(simplified[i].pts, true);
      const shape = new THREE.Shape();
      shape.moveTo(worldPts[0].x, worldPts[0].y);
      for (let k = 1; k < worldPts.length; k++) shape.lineTo(worldPts[k].x, worldPts[k].y);
      shape.closePath();
      shapeByIdx.set(i, shape);
      shapes.push(shape);
    }
  }

  for (let i = 0; i < simplified.length; i++) {
    if (depthOf[i] % 2 === 1) {
      const parentShape = shapeByIdx.get(parentOf[i]);
      if (!parentShape) continue;
      const worldPts = toWorldPts(simplified[i].pts, false);
      const hole = new THREE.Path();
      hole.moveTo(worldPts[0].x, worldPts[0].y);
      for (let k = 1; k < worldPts.length; k++) hole.lineTo(worldPts[k].x, worldPts[k].y);
      hole.closePath();
      parentShape.holes.push(hole);
    }
  }

  return { shapes, width: spanX * scale, height: spanY * scale };
}
