import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import type { DrawElement } from '../types/draw';
import type { FontOption } from './emblems3d';
import type { Studio3DBackingPlate } from './types3d';

interface Pt2 {
  x: number;
  y: number;
}

const ISO_THRESHOLD = 124;

// Simple LRU cache so tweaking depth/bevel/material sliders doesn't re-trace unchanged text
const textShapeCache = new Map<string, { shapes: THREE.Shape[]; width: number; height: number }>();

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
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  const px = p.x - projX;
  const py = p.y - projY;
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
  // Split at the two farthest points from index 0 so closed RDP never collapses a loop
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

/**
 * Corner-preserving curve smoothing:
 * Smooths obtuse curve joints (e.g. O, S, C, G) while locking sharp corners (e.g. A, M, E, K).
 */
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
    // cosAngle > 0.72 means bend angle < ~44 degrees -> smooth curve segment!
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

/**
 * Exact Marching Squares contour tracer on an 8-bit alpha field.
 * Produces clean, non-self-intersecting closed loops (outer boundaries + interior holes).
 */
function traceAlphaContours(alpha: Uint8Array, width: number, height: number): Pt2[][] {
  const keyOf = (x: number, y: number) => `${Math.round(x * 16)},${Math.round(y * 16)}`;

  interface EdgeSeg {
    a: Pt2;
    b: Pt2;
    used: boolean;
  }

  const segments: EdgeSeg[] = [];
  const startBuckets = new Map<string, number[]>();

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

  for (let y = 0; y < height - 1; y++) {
    const row0 = y * width;
    const row1 = (y + 1) * width;
    for (let x = 0; x < width - 1; x++) {
      const a0 = alpha[row0 + x]; // TL
      const a1 = alpha[row0 + x + 1]; // TR
      const a2 = alpha[row1 + x + 1]; // BR
      const a3 = alpha[row1 + x]; // BL

      const b0 = a0 >= ISO_THRESHOLD ? 1 : 0;
      const b1 = a1 >= ISO_THRESHOLD ? 2 : 0;
      const b2 = a2 >= ISO_THRESHOLD ? 4 : 0;
      const b3 = a3 >= ISO_THRESHOLD ? 8 : 0;
      const mask = b0 | b1 | b2 | b3;
      if (mask === 0 || mask === 15) continue;

      // Edge intersection points (top, right, bottom, left)
      const topX = x + interp(a0, a1);
      const topY = y;
      const rightX = x + 1;
      const rightY = y + interp(a1, a2);
      const botX = x + interp(a3, a2);
      const botY = y + 1;
      const leftX = x;
      const leftY = y + interp(a0, a3);

      // Consistent CCW orientation around solid interior (solid on left of directed edge)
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
          // Saddle disambiguation using cell center average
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
    if (loop.length >= 4) {
      loops.push(loop);
    }
  }

  return loops;
}

/**
 * Converts raw pixel-space closed loops into centered, normalized THREE.Shape[]
 * with automatic nesting-based hole assignment (supports O, A, B, 8, concentric rings).
 */
function loopsToThreeShapes(
  rawLoops: Pt2[][],
  targetSize: number,
  fitBy: 'height' | 'max' = 'height'
): { shapes: THREE.Shape[]; width: number; height: number } {
  const simplified: Array<{ pts: Pt2[]; area: number; absArea: number; bbox: [number, number, number, number] }> = [];

  for (const raw of rawLoops) {
    const rdp = simplifyClosedLoop(raw, 0.72);
    const smooth = smoothCurvesPreserveCorners(rdp);
    if (smooth.length < 3) continue;
    const area = signedPolygonArea(smooth);
    const absArea = Math.abs(area);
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
    simplified.push({ pts: smooth, area, absArea, bbox: [minX, minY, maxX, maxY] });
  }

  if (simplified.length === 0) {
    return { shapes: [], width: 0, height: 0 };
  }

  // Global bounding box across all polygons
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
  const scale = fitBy === 'height' ? targetSize / spanY : targetSize / Math.max(spanX, spanY);

  // Sort largest area first so parent solids always come before inner holes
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
        bestParent = j; // Since sorted descending by area, the last enclosing polygon is the tightest parent
      }
    }
    depthOf[i] = count;
    parentOf[i] = bestParent;
  }

  const shapeByIdx = new Map<number, THREE.Shape>();
  const shapes: THREE.Shape[] = [];

  const toWorldPts = (pts: Pt2[], wantCCW: boolean): Pt2[] => {
    // Flip Y (canvas Y-down -> Three.js Y-up)
    const mapped = pts.map((p) => ({
      x: (p.x - centerX) * scale,
      y: -(p.y - centerY) * scale,
    }));
    const a = signedPolygonArea(mapped);
    const isCCW = a > 0;
    if (isCCW !== wantCCW) {
      mapped.reverse();
    }
    return mapped;
  };

  for (let i = 0; i < simplified.length; i++) {
    if (depthOf[i] % 2 === 0) {
      const worldPts = toWorldPts(simplified[i].pts, true);
      const shape = new THREE.Shape();
      shape.moveTo(worldPts[0].x, worldPts[0].y);
      for (let k = 1; k < worldPts.length; k++) {
        shape.lineTo(worldPts[k].x, worldPts[k].y);
      }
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
      for (let k = 1; k < worldPts.length; k++) {
        hole.lineTo(worldPts[k].x, worldPts[k].y);
      }
      hole.closePath();
      parentShape.holes.push(hole);
    }
  }

  return {
    shapes,
    width: spanX * scale,
    height: spanY * scale,
  };
}

/**
 * Converts arbitrary text (any font style, multi-character, symbols) into clean 3D THREE.Shape[]
 * with crisp interior holes — 100% procedural & offline (zero external font JSON files).
 */
export function textToShapes(
  rawText: string,
  font: FontOption,
  letterSpacing: number,
  targetHeight = 1.25
): { shapes: THREE.Shape[]; width: number; height: number } {
  const clean = rawText.trim().slice(0, 28);
  if (!clean) return { shapes: [], width: 0, height: 0 };

  const cacheKey = `${clean}|${font.id}|${letterSpacing.toFixed(3)}|${targetHeight.toFixed(2)}`;
  const cached = textShapeCache.get(cacheKey);
  if (cached) return cached;

  const fontSize = 112;
  const fontDecl = `${font.weight} ${fontSize}px ${font.cssFont}`;
  const trackingPx = fontSize * (font.trackingFactor + letterSpacing);

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return { shapes: [], width: 0, height: 0 };
  mCtx.font = fontDecl;

  const chars = Array.from(clean);
  const advances = chars.map((ch) => mCtx.measureText(ch).width);
  const totalWidth =
    advances.reduce((acc, w) => acc + w, 0) + Math.max(0, chars.length - 1) * trackingPx;

  const pad = 24;
  const canvasW = Math.min(1800, Math.max(120, Math.ceil(totalWidth + pad * 2)));
  const canvasH = Math.ceil(fontSize * 1.65 + pad * 2);

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { shapes: [], width: 0, height: 0 };

  ctx.clearRect(0, 0, canvasW, canvasH);
  ctx.fillStyle = '#ffffff';
  ctx.font = fontDecl;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // Fit inside max width cleanly if string is very long
  const fitScale = totalWidth > canvasW - pad * 2 ? (canvasW - pad * 2) / totalWidth : 1;
  ctx.save();
  ctx.translate(canvasW * 0.5, canvasH * 0.5);
  ctx.scale(fitScale, fitScale);
  let cursorX = -totalWidth * 0.5;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursorX, 0);
    cursorX += advances[i] + trackingPx;
  }
  ctx.restore();

  const img = ctx.getImageData(0, 0, canvasW, canvasH).data;
  const alpha = new Uint8Array(canvasW * canvasH);
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = img[i * 4 + 3];
  }

  const loops = traceAlphaContours(alpha, canvasW, canvasH);
  const result = loopsToThreeShapes(loops, targetHeight, 'height');

  if (textShapeCache.size > 32) {
    const firstKey = textShapeCache.keys().next().value;
    if (firstKey) textShapeCache.delete(firstKey);
  }
  textShapeCache.set(cacheKey, result);
  return result;
}

/**
 * Parses an inline SVG string (built-in logo emblem or user-uploaded .svg)
 * into centered, normalized THREE.Shape[] with Y-axis flipped to Three.js Y-up.
 */
export function svgStringToShapes(
  svgString: string,
  targetSize = 1.65
): { shapes: THREE.Shape[]; width: number; height: number } {
  try {
    const loader = new SVGLoader();
    const parsed = loader.parse(svgString);
    const rawShapes: THREE.Shape[] = [];

    for (const path of parsed.paths) {
      const style = path.userData?.style as Record<string, string> | undefined;
      if (style?.fill === 'none' && style?.stroke && style.stroke !== 'none') {
        // Skip stroke-only invisible fills; we handle fallback via canvas tracer if empty
        continue;
      }
      const created = SVGLoader.createShapes(path);
      for (const sh of created) {
        rawShapes.push(sh);
      }
    }

    if (rawShapes.length === 0) {
      return { shapes: [], width: 0, height: 0 };
    }

    // Measure combined bounding box across all shape curves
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
      const area = THREE.ShapeUtils.area(mapped);
      const isCCW = area > 0;
      if (isCCW !== wantCCW) mapped.reverse();
      return mapped;
    };

    const normalized: THREE.Shape[] = [];
    for (const sh of rawShapes) {
      const outer = transformPts(sh.getPoints(20), true);
      if (outer.length < 3) continue;
      const next = new THREE.Shape(outer);
      for (const hole of sh.holes) {
        const hPts = transformPts(hole.getPoints(16), false);
        if (hPts.length >= 3) {
          next.holes.push(new THREE.Path(hPts));
        }
      }
      normalized.push(next);
    }

    return {
      shapes: normalized,
      width: spanX * scale,
      height: spanY * scale,
    };
  } catch {
    return { shapes: [], width: 0, height: 0 };
  }
}

/**
 * Converts the user's Lumina Draw 2D elements (shapes, freehand calligraphy ink, text, arrows)
 * into clean, extrudable 3D THREE.Shape[] by rasterizing into a crisp silhouette mask and tracing exact contours.
 */
export function drawElementsToShapes(
  elements: DrawElement[],
  targetSize = 3.2
): { shapes: THREE.Shape[]; width: number; height: number } {
  const visible = elements.filter((el) => !el.isHidden && el.type !== 'frame' && el.type !== 'image');
  if (visible.length === 0) return { shapes: [], width: 0, height: 0 };

  // Compute global scene bounding box
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of visible) {
    if (el.points && el.points.length > 0) {
      for (const p of el.points) {
        const px = el.x + p.x;
        const py = el.y + p.y;
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
    } else {
      const x1 = Math.min(el.x, el.x + el.width);
      const y1 = Math.min(el.y, el.y + el.height);
      const x2 = Math.max(el.x, el.x + el.width);
      const y2 = Math.max(el.y, el.y + el.height);
      if (x1 < minX) minX = x1;
      if (y1 < minY) minY = y1;
      if (x2 > maxX) maxX = x2;
      if (y2 > maxY) maxY = y2;
    }
  }

  const spanX = Math.max(10, maxX - minX);
  const spanY = Math.max(10, maxY - minY);
  const pad = 28;
  const maxDim = 540;
  const drawScale = (maxDim - pad * 2) / Math.max(spanX, spanY);
  const canvasW = Math.max(120, Math.ceil(spanX * drawScale + pad * 2));
  const canvasH = Math.max(120, Math.ceil(spanY * drawScale + pad * 2));

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { shapes: [], width: 0, height: 0 };

  ctx.clearRect(0, 0, canvasW, canvasH);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const tx = (x: number) => (x - minX) * drawScale + pad;
  const ty = (y: number) => (y - minY) * drawScale + pad;

  for (const el of visible) {
    const strokeW = Math.max(10, (el.strokeWidth || 2.5) * drawScale * 2.2);
    ctx.lineWidth = strokeW;

    const x = tx(el.x);
    const y = ty(el.y);
    const w = el.width * drawScale;
    const h = el.height * drawScale;
    const isFilled = el.backgroundColor && el.backgroundColor !== 'transparent';

    ctx.save();
    if (el.angle) {
      ctx.translate(x + w * 0.5, y + h * 0.5);
      ctx.rotate(el.angle);
      ctx.translate(-(x + w * 0.5), -(y + h * 0.5));
    }

    switch (el.type) {
      case 'rectangle':
      case 'sticky':
      case 'card':
      case 'table': {
        const r = el.roundness === 'round' ? Math.min(Math.abs(w), Math.abs(h)) * 0.16 : 4;
        ctx.beginPath();
        ctx.roundRect(Math.min(x, x + w), Math.min(y, y + h), Math.abs(w), Math.abs(h), r);
        if (isFilled) ctx.fill();
        else ctx.stroke();
        break;
      }
      case 'pill': {
        const rx = Math.min(Math.abs(w), Math.abs(h)) * 0.5;
        ctx.beginPath();
        ctx.roundRect(Math.min(x, x + w), Math.min(y, y + h), Math.abs(w), Math.abs(h), rx);
        if (isFilled) ctx.fill();
        else ctx.stroke();
        break;
      }
      case 'ellipse':
      case 'cylinder': {
        ctx.beginPath();
        ctx.ellipse(x + w * 0.5, y + h * 0.5, Math.abs(w) * 0.5, Math.abs(h) * 0.5, 0, 0, Math.PI * 2);
        if (isFilled) ctx.fill();
        else ctx.stroke();
        break;
      }
      case 'diamond': {
        ctx.beginPath();
        ctx.moveTo(x + w * 0.5, y);
        ctx.lineTo(x + w, y + h * 0.5);
        ctx.lineTo(x + w * 0.5, y + h);
        ctx.lineTo(x, y + h * 0.5);
        ctx.closePath();
        if (isFilled) ctx.fill();
        else ctx.stroke();
        break;
      }
      case 'triangle': {
        ctx.beginPath();
        ctx.moveTo(x + w * 0.5, y);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        if (isFilled) ctx.fill();
        else ctx.stroke();
        break;
      }
      case 'parallelogram': {
        const skew = w * 0.18;
        ctx.beginPath();
        ctx.moveTo(x + skew, y);
        ctx.lineTo(x + w, y);
        ctx.lineTo(x + w - skew, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        if (isFilled) ctx.fill();
        else ctx.stroke();
        break;
      }
      case 'cloud':
      case 'callout': {
        ctx.beginPath();
        ctx.roundRect(Math.min(x, x + w), Math.min(y, y + h), Math.abs(w), Math.abs(h), Math.min(Math.abs(w), Math.abs(h)) * 0.35);
        if (isFilled) ctx.fill();
        else ctx.stroke();
        break;
      }
      case 'freedraw':
      case 'line':
      case 'arrow': {
        const pts = el.points && el.points.length > 1
          ? el.points.map((p) => ({ x: tx(el.x + p.x), y: ty(el.y + p.y) }))
          : [
              { x, y },
              { x: x + w, y: y + h },
            ];
        if (pts.length >= 2) {
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) {
            ctx.lineTo(pts[i].x, pts[i].y);
          }
          // Check if freedraw loop is nearly closed -> fill interior if small gap
          const distEnd = Math.hypot(
            pts[0].x - pts[pts.length - 1].x,
            pts[0].y - pts[pts.length - 1].y
          );
          if (el.type === 'freedraw' && pts.length > 6 && distEnd < strokeW * 1.8 && isFilled) {
            ctx.closePath();
            ctx.fill();
          }
          ctx.stroke();
        }
        break;
      }
      case 'text': {
        const txt = (el.text || '').trim();
        if (txt) {
          const fs = Math.max(24, (el.fontSize || 24) * drawScale);
          ctx.font = `800 ${fs}px "Plus Jakarta Sans", system-ui, sans-serif`;
          ctx.textBaseline = 'top';
          ctx.fillText(txt, x, y);
        }
        break;
      }
      default:
        break;
    }

    // Also stamp bound label text inside shapes if present
    if (el.type !== 'text' && el.text && el.text.trim() && !isFilled) {
      const fs = Math.max(20, (el.fontSize || 18) * drawScale);
      ctx.font = `800 ${fs}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(el.text.trim(), x + w * 0.5, y + h * 0.5);
    }

    ctx.restore();
  }

  const img = ctx.getImageData(0, 0, canvasW, canvasH).data;
  const alpha = new Uint8Array(canvasW * canvasH);
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = img[i * 4 + 3];
  }
  const loops = traceAlphaContours(alpha, canvasW, canvasH);
  return loopsToThreeShapes(loops, targetSize, 'max');
}

/**
 * Generates precision composite shapes for backing plates:
 * returns both the solid plate shape and a matching raised outer bezel ring.
 */
export function buildBackingPlateGeometryShapes(
  kind: Studio3DBackingPlate,
  contentWidth: number,
  contentHeight: number
): { body: THREE.Shape; rimRing: THREE.Shape } | null {
  if (kind === 'none') return null;

  const makeRoundedRect = (w: number, h: number, r: number): THREE.Shape => {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const cr = Math.min(r, hw * 0.95, hh * 0.95);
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

  const makeHex = (rx: number, ry: number): THREE.Shape => {
    const s = new THREE.Shape();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = Math.cos(a) * rx;
      const py = Math.sin(a) * ry;
      if (i === 0) s.moveTo(px, py);
      else s.lineTo(px, py);
    }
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
  const rimWidth = 0.14;

  if (kind === 'rounded-square') {
    const body = makeRoundedRect(w, h, 0.42);
    const rimRing = makeRoundedRect(w + rimWidth, h + rimWidth, 0.48);
    rimRing.holes.push(toHole(makeRoundedRect(w - rimWidth, h - rimWidth, 0.36)));
    return { body, rimRing };
  }

  if (kind === 'pill-bar') {
    const ph = Math.max(2.1, contentHeight + 0.95);
    const pw = Math.max(ph + 1.4, contentWidth + 1.6);
    const body = makeRoundedRect(pw, ph, ph * 0.5);
    const rimRing = makeRoundedRect(pw + rimWidth, ph + rimWidth, (ph + rimWidth) * 0.5);
    rimRing.holes.push(toHole(makeRoundedRect(pw - rimWidth, ph - rimWidth, (ph - rimWidth) * 0.5)));
    return { body, rimRing };
  }

  if (kind === 'circle-coin') {
    const radius = Math.max(2.0, Math.hypot(contentWidth * 0.5, contentHeight * 0.5) + 0.58);
    const body = makeCircle(radius);
    const rimRing = makeCircle(radius + rimWidth * 0.7);
    rimRing.holes.push(toHole(makeCircle(radius - rimWidth * 0.8)));
    return { body, rimRing };
  }

  // hex-badge
  const rx = Math.max(2.2, contentWidth * 0.5 + 0.85);
  const ry = Math.max(2.0, contentHeight * 0.5 + 0.85);
  const r = Math.max(rx, ry);
  const body = makeHex(r * 1.12, r);
  const rimRing = makeHex((r + rimWidth) * 1.12, r + rimWidth);
  rimRing.holes.push(toHole(makeHex((r - rimWidth) * 1.12, r - rimWidth)));
  return { body, rimRing };
}
