import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';

export interface TraceFontSpec {
  id: string;
  canvasFont: string;
}

export type BackingPlateKind =
  | 'none'
  | 'rounded-square'
  | 'circle-coin'
  | 'hex-badge'
  | 'shield-crest'
  | 'octagon'
  | 'pill-bar';

interface Pt2 {
  x: number;
  y: number;
}

const ISO_THRESHOLD = 124;

// Lightweight LRU cache so tweaking depth/bevel/material/lighting never re-traces unchanged glyphs
const textShapeCache = new Map<string, { shapes: THREE.Shape[]; width: number; height: number }>();

/** Clears cached text contours (used right after a custom FontFace finishes loading). */
export function clearTextShapeCache(): void {
  textShapeCache.clear();
}

function signedPolygonArea(pts: Pt2[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function pointInPolygon(pt: Pt2, poly: Pt2[]): boolean {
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

function simplifyClosedLoop(pts: Pt2[], epsilon: number): Pt2[] {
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

function smoothCurvesPreserveCorners(pts: Pt2[]): Pt2[] {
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

function traceAlphaContours(alpha: Uint8Array, width: number, height: number): Pt2[][] {
  // Fast integer spatial hash avoids tens of thousands of string allocations per keystroke
  const keyOf = (x: number, y: number) => ((Math.round(x * 16) & 0xffff) << 16) | (Math.round(y * 16) & 0xffff);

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

function loopsToThreeShapes(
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

/**
 * Converts 1 or 2 lines of typography into crisp, centered, holed THREE.Shape[].
 */
export function textLinesToShapes(
  lines: string[],
  font: TraceFontSpec,
  letterSpacing: number,
  targetLineHeight = 1.15,
  outlineOnly = false
): { shapes: THREE.Shape[]; width: number; height: number } {
  const cleanLines = lines
    .map((l) => l.trim().slice(0, 26))
    .filter((l) => l.length > 0);
  if (cleanLines.length === 0) return { shapes: [], width: 0, height: 0 };

  const cacheKey = `${cleanLines.join('\n')}|${font.id}|${letterSpacing.toFixed(3)}|${targetLineHeight.toFixed(2)}|${outlineOnly ? 'out' : 'fill'}`;
  const cached = textShapeCache.get(cacheKey);
  if (cached) return cached;

  const fontSize = 86;
  const fontDecl = font.canvasFont.replace(/\d+px/, `${fontSize}px`);
  const trackingPx = fontSize * letterSpacing;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return { shapes: [], width: 0, height: 0 };
  mCtx.font = fontDecl;

  const measuredLines = cleanLines.map((line) => {
    const chars = Array.from(line);
    const advances = chars.map((ch) => mCtx.measureText(ch).width);
    const totalW =
      advances.reduce((acc, w) => acc + w, 0) + Math.max(0, chars.length - 1) * trackingPx;
    return { chars, advances, totalW };
  });

  const maxLineW = Math.max(...measuredLines.map((m) => m.totalW), 72);
  const pad = outlineOnly ? 26 : 18;
  const lineGap = fontSize * 1.18;
  const canvasW = Math.min(1500, Math.max(120, Math.ceil(maxLineW + pad * 2 + 16)));
  const canvasH = Math.ceil(
    fontSize * 1.38 + Math.max(0, cleanLines.length - 1) * lineGap + pad * 2
  );

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { shapes: [], width: 0, height: 0 };

  ctx.clearRect(0, 0, canvasW, canvasH);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(8, fontSize * 0.12);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.font = fontDecl;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const fitScale = maxLineW > canvasW - pad * 2 ? (canvasW - pad * 2) / maxLineW : 1;
  ctx.save();
  ctx.translate(canvasW * 0.5, canvasH * 0.5);
  ctx.scale(fitScale, fitScale);

  const startY = -((cleanLines.length - 1) * lineGap) * 0.5;
  measuredLines.forEach((lineObj, idx) => {
    let cursorX = -lineObj.totalW * 0.5;
    const y = startY + idx * lineGap;
    for (let i = 0; i < lineObj.chars.length; i++) {
      if (outlineOnly) {
        ctx.strokeText(lineObj.chars[i], cursorX, y);
      } else {
        ctx.fillText(lineObj.chars[i], cursorX, y);
      }
      cursorX += lineObj.advances[i] + trackingPx;
    }
  });
  ctx.restore();

  const img = ctx.getImageData(0, 0, canvasW, canvasH).data;
  const alpha = new Uint8Array(canvasW * canvasH);
  for (let i = 0; i < alpha.length; i++) alpha[i] = img[i * 4 + 3];

  const loops = traceAlphaContours(alpha, canvasW, canvasH);
  const desiredHeight =
    cleanLines.length > 1 ? targetLineHeight * (1 + (cleanLines.length - 1) * 0.96) : targetLineHeight;
  const result = loopsToThreeShapes(loops, desiredHeight);

  if (textShapeCache.size > 48) {
    const firstKey = textShapeCache.keys().next().value;
    if (firstKey) textShapeCache.delete(firstKey);
  }
  textShapeCache.set(cacheKey, result);
  return result;
}

const svgShapeCache = new Map<string, { shapes: THREE.Shape[]; width: number; height: number }>();

/**
 * Parses inline SVG strings (20 built-in vector emblems or uploaded .svg logos) into normalized THREE.Shape[].
 */
export function svgStringToShapes(
  svgString: string,
  targetSize = 1.6
): { shapes: THREE.Shape[]; width: number; height: number } {
  const cacheKey = `${svgString.length}|${svgString.slice(0, 64)}|${svgString.slice(-48)}|${targetSize.toFixed(2)}`;
  const cached = svgShapeCache.get(cacheKey);
  if (cached) return cached;

  try {
    const loader = new SVGLoader();
    const parsed = loader.parse(svgString);
    const rawShapes: THREE.Shape[] = [];

    for (const path of parsed.paths) {
      const style = path.userData?.style as Record<string, string> | undefined;
      if (style?.fill === 'none' && style?.stroke && style.stroke !== 'none') continue;
      for (const sh of SVGLoader.createShapes(path)) rawShapes.push(sh);
    }
    if (rawShapes.length === 0) return { shapes: [], width: 0, height: 0 };

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const sh of rawShapes) {
      for (const pt of sh.getPoints(16)) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
    }

    const spanX = Math.max(1e-3, maxX - minX);
    const spanY = Math.max(1e-3, maxY - minY);
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const scale = targetSize / Math.max(spanX, spanY);

    const transformPts = (vecPts: THREE.Vector2[], wantCCW: boolean): THREE.Vector2[] => {
      const mapped = vecPts.map((p) => new THREE.Vector2((p.x - cx) * scale, -(p.y - cy) * scale));
      if (THREE.ShapeUtils.area(mapped) > 0 !== wantCCW) mapped.reverse();
      return mapped;
    };

    const normalized: THREE.Shape[] = [];
    for (const sh of rawShapes) {
      const outer = transformPts(sh.getPoints(20), true);
      if (outer.length < 3) continue;
      const next = new THREE.Shape(outer);
      for (const hole of sh.holes) {
        const hPts = transformPts(hole.getPoints(16), false);
        if (hPts.length >= 3) next.holes.push(new THREE.Path(hPts));
      }
      normalized.push(next);
    }

    const result = { shapes: normalized, width: spanX * scale, height: spanY * scale };
    if (svgShapeCache.size > 48) {
      const firstKey = svgShapeCache.keys().next().value;
      if (firstKey) svgShapeCache.delete(firstKey);
    }
    svgShapeCache.set(cacheKey, result);
    return result;
  } catch {
    return { shapes: [], width: 0, height: 0 };
  }
}

/**
 * Generates composite backing plate shapes (solid core + raised metallic outer bezel ring)
 * for 6 architectural/heraldic badge silhouettes.
 */
export function buildBackingPlateGeometryShapes(
  kind: BackingPlateKind,
  contentWidth: number,
  contentHeight: number,
  options?: { rimWidth?: number; cornerRadius?: number }
): { body: THREE.Shape; rimRing: THREE.Shape | null } | null {
  if (kind === 'none') return null;

  const makeRoundedRect = (w: number, h: number, r: number): THREE.Shape => {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const cr = Math.max(0.02, Math.min(r, hw * 0.95, hh * 0.95));
    const s = new THREE.Shape();
    s.moveTo(-hw + cr, -hh);
    s.lineTo(hw - cr, -hh);
    s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
    s.lineTo(hw, hh - cr);
    s.quadraticCurveTo(hw, hh, hw - cr, hh);
    s.lineTo(-hw + cr, hh);
    s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
    s.lineTo(-hw, -hh + cr);
    s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
    return s;
  };

  const makeRegularPoly = (sides: number, rx: number, ry: number, rotOffset: number): THREE.Shape => {
    const s = new THREE.Shape();
    for (let i = 0; i < sides; i++) {
      const a = ((Math.PI * 2) / sides) * i + rotOffset;
      const px = Math.cos(a) * rx;
      const py = Math.sin(a) * ry;
      if (i === 0) s.moveTo(px, py);
      else s.lineTo(px, py);
    }
    s.closePath();
    return s;
  };

  const makeShield = (w: number, h: number): THREE.Shape => {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const s = new THREE.Shape();
    s.moveTo(0, hh);
    s.lineTo(hw, hh * 0.68);
    s.lineTo(hw * 0.92, -hh * 0.1);
    s.quadraticCurveTo(hw * 0.72, -hh * 0.72, 0, -hh);
    s.quadraticCurveTo(-hw * 0.72, -hh * 0.72, -hw * 0.92, -hh * 0.1);
    s.lineTo(-hw, hh * 0.68);
    s.closePath();
    return s;
  };

  const makeCircle = (r: number): THREE.Shape => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r, 0, Math.PI * 2, false);
    return s;
  };

  const toHole = (shape: THREE.Shape): THREE.Path => {
    const pts = shape.getPoints(48);
    if (THREE.ShapeUtils.area(pts) > 0) pts.reverse();
    return new THREE.Path(pts);
  };

  const w = Math.max(3.6, contentWidth + 1.35);
  const h = Math.max(2.6, contentHeight + 1.15);
  const rim = options?.rimWidth !== undefined ? Math.max(0, options.rimWidth) : 0.14;
  const hasRim = rim >= 0.015;

  if (kind === 'rounded-square') {
    const cr = options?.cornerRadius !== undefined ? Math.max(0.04, options.cornerRadius * 1.4) : 0.42;
    const body = makeRoundedRect(w, h, cr);
    if (!hasRim) return { body, rimRing: null };
    const rimRing = makeRoundedRect(w + rim, h + rim, cr + rim * 0.45);
    rimRing.holes.push(toHole(makeRoundedRect(w - rim, h - rim, Math.max(0.02, cr - rim * 0.45))));
    return { body, rimRing };
  }

  if (kind === 'pill-bar') {
    const ph = Math.max(2.1, contentHeight + 0.95);
    const pw = Math.max(ph + 1.4, contentWidth + 1.65);
    const cr = options?.cornerRadius !== undefined ? Math.max(0.06, options.cornerRadius * ph) : ph * 0.5;
    const body = makeRoundedRect(pw, ph, cr);
    if (!hasRim) return { body, rimRing: null };
    const rimRing = makeRoundedRect(pw + rim, ph + rim, cr + rim * 0.5);
    rimRing.holes.push(toHole(makeRoundedRect(pw - rim, ph - rim, Math.max(0.04, cr - rim * 0.5))));
    return { body, rimRing };
  }

  if (kind === 'circle-coin') {
    const r = Math.max(2.05, Math.hypot(contentWidth * 0.5, contentHeight * 0.5) + 0.58);
    const body = makeCircle(r);
    if (!hasRim) return { body, rimRing: null };
    const rimRing = makeCircle(r + rim * 0.7);
    rimRing.holes.push(toHole(makeCircle(Math.max(0.4, r - rim * 0.8))));
    return { body, rimRing };
  }

  if (kind === 'shield-crest') {
    const sw = Math.max(3.8, contentWidth + 1.5);
    const sh = Math.max(3.8, contentHeight + 1.65);
    const body = makeShield(sw, sh);
    if (!hasRim) return { body, rimRing: null };
    const rimRing = makeShield(sw + rim * 1.4, sh + rim * 1.4);
    rimRing.holes.push(toHole(makeShield(Math.max(0.8, sw - rim * 1.1), Math.max(0.8, sh - rim * 1.1))));
    return { body, rimRing };
  }

  if (kind === 'octagon') {
    const r = Math.max(2.2, contentWidth * 0.5 + 0.85, contentHeight * 0.5 + 0.85);
    const body = makeRegularPoly(8, r * 1.12, r, Math.PI / 8);
    if (!hasRim) return { body, rimRing: null };
    const rimRing = makeRegularPoly(8, (r + rim) * 1.12, r + rim, Math.PI / 8);
    rimRing.holes.push(
      toHole(makeRegularPoly(8, Math.max(0.5, r - rim) * 1.12, Math.max(0.5, r - rim), Math.PI / 8))
    );
    return { body, rimRing };
  }

  // hex-badge
  const r = Math.max(2.2, contentWidth * 0.5 + 0.85, contentHeight * 0.5 + 0.85);
  const body = makeRegularPoly(6, r * 1.12, r, -Math.PI / 6);
  if (!hasRim) return { body, rimRing: null };
  const rimRing = makeRegularPoly(6, (r + rim) * 1.12, r + rim, -Math.PI / 6);
  rimRing.holes.push(
    toHole(makeRegularPoly(6, Math.max(0.5, r - rim) * 1.12, Math.max(0.5, r - rim), -Math.PI / 6))
  );
  return { body, rimRing };
}
