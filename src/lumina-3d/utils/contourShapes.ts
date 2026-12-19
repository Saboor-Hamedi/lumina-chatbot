import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { loopsToThreeShapes, traceAlphaContours } from './contourMath';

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

// Lightweight LRU cache so tweaking depth/bevel/material/lighting never re-traces unchanged glyphs
const textShapeCache = new Map<string, { shapes: THREE.Shape[]; width: number; height: number }>();

/** Clears cached text contours (used right after a custom FontFace finishes loading). */
export function clearTextShapeCache(): void {
  textShapeCache.clear();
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
