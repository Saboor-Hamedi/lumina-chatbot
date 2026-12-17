import {
  getFontCss,
  RESEARCH_CARD_META,
  resolveBgForTheme,
  resolveLabelColorForFill,
  resolveStrokeForTheme,
} from '../constants/defaults';
import { drawArchIconCanvas } from '../constants/archIcons';
import { getConnectorLabelCenter } from '../geometry/arrows';
import { createRng, getElementBounds } from '../geometry/math';
import { measureTextBlock, wrapTextWithCtx } from '../geometry/textMetrics';
import { getCachedImage } from './imageCache';
import {
  buildConnectorSegmentCoords,
  buildRoughSegmentCoords,
  getCachedHatchSegments,
  getCachedInkData,
} from './pathCache';
import type { ArrowheadType, DrawElement, Point, RoughnessLevel, StrokeStyle } from '../types/draw';

function applyStrokeDash(ctx: CanvasRenderingContext2D, style: StrokeStyle, width: number) {
  if (style === 'dashed') {
    ctx.setLineDash([Math.max(8, width * 4), Math.max(6, width * 3)]);
  } else if (style === 'dotted') {
    ctx.setLineDash([Math.max(2, width * 0.8), Math.max(5, width * 2.4)]);
  } else {
    ctx.setLineDash([]);
  }
}

function drawRoughSegment(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  roughness: RoughnessLevel,
  rng: () => number,
  singlePass = false
) {
  if (roughness === 0) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    return;
  }

  const passes = singlePass ? 1 : 2;
  for (let pass = 0; pass < passes; pass += 1) {
    const seg = buildRoughSegmentCoords(x1, y1, x2, y2, roughness, rng);
    ctx.beginPath();
    ctx.moveTo(seg.sx, seg.sy);
    ctx.quadraticCurveTo(seg.mx, seg.my, seg.ex, seg.ey);
    ctx.stroke();
  }
}

function traceShapePath(ctx: CanvasRenderingContext2D, el: DrawElement) {
  const { x, y, width: w, height: h } = el;
  ctx.beginPath();

  if (el.type === 'ellipse') {
    ctx.ellipse(x + w / 2, y + h / 2, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
    return;
  }

  if (el.type === 'diamond') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const verts: Point[] = [
      { x: cx, y },
      { x: x + w, y: cy },
      { x: cx, y: y + h },
      { x, y: cy },
    ];
    const cornerFrac = el.roundness === 'round' ? 0.14 : 0;
    if (cornerFrac > 0) {
      for (let i = 0; i < 4; i += 1) {
        const prev = verts[(i + 3) % 4];
        const curr = verts[i];
        const next = verts[(i + 1) % 4];
        const pIn = {
          x: curr.x + (prev.x - curr.x) * cornerFrac,
          y: curr.y + (prev.y - curr.y) * cornerFrac,
        };
        const pOut = {
          x: curr.x + (next.x - curr.x) * cornerFrac,
          y: curr.y + (next.y - curr.y) * cornerFrac,
        };
        if (i === 0) ctx.moveTo(pIn.x, pIn.y);
        else ctx.lineTo(pIn.x, pIn.y);
        ctx.quadraticCurveTo(curr.x, curr.y, pOut.x, pOut.y);
      }
      ctx.closePath();
      return;
    }
    ctx.moveTo(cx, y);
    ctx.lineTo(x + w, cy);
    ctx.lineTo(cx, y + h);
    ctx.lineTo(x, cy);
    ctx.closePath();
    return;
  }

  if (el.type === 'triangle') {
    const verts: Point[] = [
      { x: x + w / 2, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    if (el.roundness === 'round') {
      const frac = 0.1;
      for (let i = 0; i < 3; i += 1) {
        const prev = verts[(i + 2) % 3];
        const curr = verts[i];
        const next = verts[(i + 1) % 3];
        const pIn = { x: curr.x + (prev.x - curr.x) * frac, y: curr.y + (prev.y - curr.y) * frac };
        const pOut = { x: curr.x + (next.x - curr.x) * frac, y: curr.y + (next.y - curr.y) * frac };
        if (i === 0) ctx.moveTo(pIn.x, pIn.y);
        else ctx.lineTo(pIn.x, pIn.y);
        ctx.quadraticCurveTo(curr.x, curr.y, pOut.x, pOut.y);
      }
      ctx.closePath();
      return;
    }
    ctx.moveTo(verts[0].x, verts[0].y);
    ctx.lineTo(verts[1].x, verts[1].y);
    ctx.lineTo(verts[2].x, verts[2].y);
    ctx.closePath();
    return;
  }

  if (el.type === 'parallelogram') {
    const skew = Math.min(w * 0.24, Math.max(12, h * 0.28));
    const verts: Point[] = [
      { x: x + skew, y },
      { x: x + w, y },
      { x: x + w - skew, y: y + h },
      { x, y: y + h },
    ];
    if (el.roundness === 'round') {
      const frac = 0.08;
      for (let i = 0; i < 4; i += 1) {
        const prev = verts[(i + 3) % 4];
        const curr = verts[i];
        const next = verts[(i + 1) % 4];
        const pIn = { x: curr.x + (prev.x - curr.x) * frac, y: curr.y + (prev.y - curr.y) * frac };
        const pOut = { x: curr.x + (next.x - curr.x) * frac, y: curr.y + (next.y - curr.y) * frac };
        if (i === 0) ctx.moveTo(pIn.x, pIn.y);
        else ctx.lineTo(pIn.x, pIn.y);
        ctx.quadraticCurveTo(curr.x, curr.y, pOut.x, pOut.y);
      }
      ctx.closePath();
      return;
    }
    ctx.moveTo(verts[0].x, verts[0].y);
    ctx.lineTo(verts[1].x, verts[1].y);
    ctx.lineTo(verts[2].x, verts[2].y);
    ctx.lineTo(verts[3].x, verts[3].y);
    ctx.closePath();
    return;
  }

  if (el.type === 'pill') {
    const radius = Math.min(w, h) / 2;
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, radius);
    } else {
      ctx.rect(x, y, w, h);
    }
    return;
  }

  if (el.type === 'cylinder') {
    const ry = Math.min(20, Math.max(6, h * 0.14));
    ctx.ellipse(x + w / 2, y + ry, Math.max(1, w / 2), ry, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(x + w, y + h - ry);
    ctx.ellipse(x + w / 2, y + h - ry, Math.max(1, w / 2), ry, 0, 0, Math.PI);
    ctx.closePath();
    return;
  }

  if (el.type === 'cloud') {
    // Balanced 6-lobe cloud silhouette fitting [x, x+w] x [y, y+h]
    ctx.moveTo(x + w * 0.24, y + h * 0.84);
    ctx.bezierCurveTo(x + w * 0.04, y + h * 0.84, x + w * 0.02, y + h * 0.56, x + w * 0.15, y + h * 0.46);
    ctx.bezierCurveTo(x + w * 0.12, y + h * 0.2, x + w * 0.34, y + h * 0.06, x + w * 0.5, y + h * 0.16);
    ctx.bezierCurveTo(x + w * 0.64, y + h * 0.02, x + w * 0.88, y + h * 0.16, x + w * 0.85, y + h * 0.4);
    ctx.bezierCurveTo(x + w * 0.99, y + h * 0.46, x + w * 0.98, y + h * 0.84, x + w * 0.78, y + h * 0.84);
    ctx.bezierCurveTo(x + w * 0.68, y + h * 0.96, x + w * 0.36, y + h * 0.96, x + w * 0.24, y + h * 0.84);
    ctx.closePath();
    return;
  }

  if (el.type === 'callout') {
    const tailH = Math.min(22, Math.max(10, h * 0.2));
    const bodyH = Math.max(12, h - tailH);
    const r = el.roundness === 'sharp' ? 0 : Math.min(14, Math.min(w, bodyH) * 0.22);
    const tailLeft = x + Math.min(w * 0.3, Math.max(r + 6, w * 0.2));
    const tailRight = Math.min(x + w - r - 4, tailLeft + Math.max(14, w * 0.14));
    const tailTipX = Math.max(x + 6, tailLeft - Math.max(4, w * 0.04));
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    if (r > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + bodyH - r);
    if (r > 0) ctx.quadraticCurveTo(x + w, y + bodyH, x + w - r, y + bodyH);
    ctx.lineTo(tailRight, y + bodyH);
    ctx.lineTo(tailTipX, y + h);
    ctx.lineTo(tailLeft, y + bodyH);
    ctx.lineTo(x + r, y + bodyH);
    if (r > 0) ctx.quadraticCurveTo(x, y + bodyH, x, y + bodyH - r);
    ctx.lineTo(x, y + r);
    if (r > 0) ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    return;
  }

  const radius = el.roundness === 'round' ? Math.min(18, Math.min(w, h) * 0.2) : 0;
  if (radius > 0 && typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function drawFillPattern(ctx: CanvasRenderingContext2D, el: DrawElement, bgColor: string, isDark: boolean) {
  if (!bgColor || bgColor === 'transparent') return;

  if (el.fillStyle === 'solid') {
    ctx.save();
    if (el.roughness === 0) {
      ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.3)' : 'rgba(15, 23, 42, 0.065)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
    }
    traceShapePath(ctx, el);
    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.restore();
    return;
  }

  if (el.fillStyle === 'tint') {
    ctx.save();
    if (el.roughness === 0) {
      ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.24)' : 'rgba(15, 23, 42, 0.05)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
    }
    traceShapePath(ctx, el);
    ctx.globalAlpha *= isDark ? 0.56 : 0.72;
    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.save();
  traceShapePath(ctx, el);
  ctx.clip();

  ctx.strokeStyle = bgColor;
  ctx.lineWidth = Math.max(1.3, el.strokeWidth * 0.72);
  ctx.lineCap = 'round';
  ctx.setLineDash([]);

  const segs = getCachedHatchSegments(el);
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of segs) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
  ctx.restore();
}

function drawRoughRectangle(ctx: CanvasRenderingContext2D, el: DrawElement, rng: () => number) {
  const { x, y, width: w, height: h } = el;
  const r = el.roundness === 'round' ? Math.min(18, Math.min(w, h) * 0.2) : 0;

  if (el.roughness === 0 || r > 0) {
    const passes = el.roughness === 0 ? 1 : 2;
    for (let pass = 0; pass < passes; pass += 1) {
      const jitter = el.roughness === 0 ? 0 : (rng() - 0.5) * el.roughness * 1.4;
      ctx.beginPath();
      if (r > 0 && typeof ctx.roundRect === 'function') {
        ctx.roundRect(x + jitter, y - jitter * 0.5, w, h, r);
      } else {
        ctx.rect(x + jitter, y - jitter * 0.5, w, h);
      }
      ctx.stroke();
    }
    return;
  }

  drawRoughSegment(ctx, x, y, x + w, y, el.roughness, rng);
  drawRoughSegment(ctx, x + w, y, x + w, y + h, el.roughness, rng);
  drawRoughSegment(ctx, x + w, y + h, x, y + h, el.roughness, rng);
  drawRoughSegment(ctx, x, y + h, x, y, el.roughness, rng);
}

function drawRoughDiamond(ctx: CanvasRenderingContext2D, el: DrawElement, rng: () => number) {
  if (el.roughness === 0 || el.roundness === 'round') {
    const passes = el.roughness === 0 ? 1 : 2;
    for (let pass = 0; pass < passes; pass += 1) {
      const jx = el.roughness === 0 ? 0 : (rng() - 0.5) * el.roughness * 1.3;
      const jy = el.roughness === 0 ? 0 : (rng() - 0.5) * el.roughness * 1.1;
      ctx.save();
      if (jx || jy) ctx.translate(jx, jy);
      traceShapePath(ctx, el);
      ctx.stroke();
      ctx.restore();
    }
    return;
  }
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  drawRoughSegment(ctx, cx, el.y, el.x + el.width, cy, el.roughness, rng);
  drawRoughSegment(ctx, el.x + el.width, cy, cx, el.y + el.height, el.roughness, rng);
  drawRoughSegment(ctx, cx, el.y + el.height, el.x, cy, el.roughness, rng);
  drawRoughSegment(ctx, el.x, cy, cx, el.y, el.roughness, rng);
}

function drawRoughEllipse(ctx: CanvasRenderingContext2D, el: DrawElement, rng: () => number) {
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const rx = Math.max(1, el.width / 2);
  const ry = Math.max(1, el.height / 2);

  if (el.roughness === 0) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }

  // Smooth quadratic spline ellipse with gentle organic hand-drawn overlap
  const steps = 16;
  for (let pass = 0; pass < 2; pass += 1) {
    const jScale = el.roughness * 1.25;
    const rxPass = rx + (rng() - 0.5) * jScale * 0.9;
    const ryPass = ry + (rng() - 0.5) * jScale * 0.9;
    const startAngle = pass === 0 ? -0.15 : 0.35;
    const pts: Point[] = [];
    for (let i = 0; i <= steps + 1; i += 1) {
      const t = startAngle + (i / steps) * Math.PI * 2;
      const radialJitter = 1 + ((rng() - 0.5) * jScale * 1.2) / Math.max(18, Math.min(rx, ry));
      pts.push({
        x: cx + rxPass * radialJitter * Math.cos(t),
        y: cy + ryPass * radialJitter * Math.sin(t),
      });
    }
    ctx.beginPath();
    const m0 = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    ctx.moveTo(m0.x, m0.y);
    for (let i = 1; i < pts.length - 1; i += 1) {
      const mid = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 };
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mid.x, mid.y);
    }
    ctx.stroke();
  }
}

function drawRoughGenericShape(ctx: CanvasRenderingContext2D, el: DrawElement, rng: () => number) {
  const passes = el.roughness === 0 ? 1 : 2;
  for (let pass = 0; pass < passes; pass += 1) {
    const jx = el.roughness === 0 ? 0 : (rng() - 0.5) * el.roughness * 1.3;
    const jy = el.roughness === 0 ? 0 : (rng() - 0.5) * el.roughness * 1.1;
    ctx.save();
    if (jx || jy) ctx.translate(jx, jy);
    traceShapePath(ctx, el);
    ctx.stroke();
    if (el.type === 'cylinder') {
      const ry = Math.min(20, Math.max(6, el.height * 0.14));
      ctx.beginPath();
      ctx.ellipse(el.x + el.width / 2, el.y + ry, Math.max(1, el.width / 2), ry, 0, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Lightweight editable canvas grid table with header tint, crisp cell borders, and clipped text. */
function drawTableElement(
  ctx: CanvasRenderingContext2D,
  el: DrawElement,
  stroke: string,
  bg: string,
  isDark: boolean,
  editingCell?: { row: number; col: number } | null
) {
  const { x, y, width: w, height: h } = el;
  const rows = Math.max(1, el.tableRows ?? el.tableData?.length ?? 3);
  const cols = Math.max(1, el.tableCols ?? el.tableData?.[0]?.length ?? 3);
  const hasHeader = el.tableHeader !== false;
  const r = el.roundness === 'sharp' ? 0 : 8;
  const cellW = w / cols;
  const cellH = h / rows;

  const surfaceBg =
    bg && bg !== 'transparent'
      ? bg
      : isDark
        ? '#151924'
        : '#ffffff';
  const headerBg = isDark ? 'rgba(96, 165, 250, 0.14)' : 'rgba(37, 99, 235, 0.08)';
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.12)';
  const textFg = resolveLabelColorForFill(stroke, surfaceBg, 'solid');

  // Outer card surface + shadow
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.4)' : 'rgba(15, 23, 42, 0.07)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;
  ctx.beginPath();
  if (r > 0 && typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.fillStyle = surfaceBg;
  ctx.fill();
  ctx.restore();

  // Clipped interior: header fill, grid lines, cell values
  ctx.save();
  ctx.beginPath();
  if (r > 0 && typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.clip();

  if (hasHeader) {
    ctx.fillStyle = headerBg;
    ctx.fillRect(x, y, w, cellH);
  }

  // Subtle zebra striping on even data rows
  for (let row = hasHeader ? 1 : 0; row < rows; row += 1) {
    if (row % 2 === 0) {
      ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.02)' : 'rgba(15, 23, 42, 0.018)';
      ctx.fillRect(x, y + row * cellH, w, cellH);
    }
  }

  // Interior grid hairlines
  ctx.strokeStyle = dividerColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let row = 1; row < rows; row += 1) {
    const gy = y + row * cellH;
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
  }
  for (let col = 1; col < cols; col += 1) {
    const gx = x + col * cellW;
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
  }
  ctx.stroke();

  // Render cell text cleanly clipped to each cell
  const baseFont = Math.max(10, Math.min(18, el.fontSize || 14));
  const padX = Math.max(6, Math.min(12, cellW * 0.08));
  const data = el.tableData ?? [];
  for (let row = 0; row < rows; row += 1) {
    const isHdr = hasHeader && row === 0;
    const fSize = isHdr ? Math.min(17, baseFont) : Math.max(10, baseFont - 1);
    const lineH = fSize * 1.28;
    for (let col = 0; col < cols; col += 1) {
      if (editingCell && editingCell.row === row && editingCell.col === col) continue;
      const cellText = data[row]?.[col] ?? '';
      if (!cellText) continue;
      const cx0 = x + col * cellW;
      const cy0 = y + row * cellH;
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx0 + 2, cy0 + 2, Math.max(4, cellW - 4), Math.max(4, cellH - 4));
      ctx.clip();
      ctx.font = getFontCss(el.fontFamily === 'hand' ? 'sans' : el.fontFamily, fSize, isHdr ? 600 : 400);
      ctx.fillStyle = textFg;
      ctx.textBaseline = 'top';
      ctx.textAlign = el.textAlign === 'right' ? 'right' : el.textAlign === 'center' ? 'center' : 'left';
      const lines = wrapTextWithCtx(ctx, cellText, Math.max(16, cellW - padX * 2));
      const totalH = lines.length * lineH;
      const startY = cy0 + Math.max(4, (cellH - totalH) / 2);
      const tx =
        el.textAlign === 'right'
          ? cx0 + cellW - padX
          : el.textAlign === 'center'
            ? cx0 + cellW / 2
            : cx0 + padX;
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, tx, startY + idx * lineH);
      });
      ctx.restore();
    }
  }
  ctx.restore();

  // Outer perimeter border
  ctx.save();
  applyStrokeDash(ctx, el.strokeStyle, Math.max(1.2, el.strokeWidth * 0.75));
  ctx.strokeStyle = stroke;
  ctx.globalAlpha *= isDark ? 0.55 : 0.45;
  ctx.lineWidth = Math.max(1.25, el.strokeWidth * 0.75);
  ctx.beginPath();
  if (r > 0 && typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.stroke();
  ctx.restore();
}

/** Lumina Section / Display Frame: solid frames render as presentation artboard slides; dashed frames act as zone containers. */
function drawFrame(
  ctx: CanvasRenderingContext2D,
  el: DrawElement,
  stroke: string,
  bg: string,
  isDark: boolean,
  hideText: boolean
) {
  const { x, y, width: w, height: h } = el;
  const r = 12;
  const isDisplaySlide = el.strokeStyle === 'solid';

  ctx.save();
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);

  if (isDisplaySlide) {
    // Crisp presentation artboard / display slide surface with soft elevation shadow
    ctx.save();
    ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.48)' : 'rgba(15, 23, 42, 0.08)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 6;
    if (bg && bg !== 'transparent') {
      ctx.fillStyle = bg;
    } else {
      ctx.fillStyle = isDark ? '#141822' : '#ffffff';
    }
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.12)';
    ctx.lineWidth = Math.max(1.2, el.strokeWidth * 0.75);
    ctx.stroke();
  } else {
    // Subtle translucent architectural zone fill
    ctx.save();
    if (bg && bg !== 'transparent') {
      ctx.globalAlpha *= isDark ? 0.24 : 0.32;
      ctx.fillStyle = bg;
    } else {
      ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.05)' : 'rgba(15, 23, 42, 0.025)';
    }
    ctx.fill();
    ctx.restore();

    // Outer hairline / dashed architectural border
    applyStrokeDash(ctx, el.strokeStyle, Math.max(1.2, el.strokeWidth * 0.8));
    ctx.strokeStyle = stroke;
    ctx.globalAlpha *= isDark ? 0.58 : 0.45;
    ctx.lineWidth = Math.max(1.25, el.strokeWidth * 0.8);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();

  // Top header bar separator + editorial title
  const headerH = isDisplaySlide ? 36 : 30;
  ctx.save();
  if (isDisplaySlide) {
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y + headerH);
    ctx.lineTo(x + w, y + headerH);
    ctx.stroke();
  } else {
    ctx.strokeStyle = stroke;
    ctx.globalAlpha *= isDark ? 0.18 : 0.14;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + headerH);
    ctx.lineTo(x + w - 12, y + headerH);
    ctx.stroke();
  }
  ctx.restore();

  if (!hideText) {
    const label = el.text?.trim() || (isDisplaySlide ? 'Display Slide' : 'Section Frame');
    ctx.save();
    ctx.font = getFontCss(
      el.fontFamily === 'hand' ? 'sans' : el.fontFamily,
      isDisplaySlide ? Math.min(16, Math.max(13, el.fontSize - 2)) : Math.min(15, Math.max(12, el.fontSize - 3)),
      600
    );
    ctx.fillStyle = isDisplaySlide ? (isDark ? '#e2e8f0' : '#0f172a') : stroke;
    ctx.globalAlpha *= el.text?.trim() ? 0.94 : 0.48;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.beginPath();
    ctx.rect(x + 14, y, Math.max(20, w - 28), headerH);
    ctx.clip();
    ctx.fillText(label, x + 16, y + headerH / 2 + 0.5);
    ctx.restore();
  }
}

/** Lumina Research Note (Sticky): tactile paper note with subtle dog-ear fold & soft shadow. */
function drawStickyNote(
  ctx: CanvasRenderingContext2D,
  el: DrawElement,
  stroke: string,
  bg: string,
  isDark: boolean,
  hideText: boolean
) {
  const { x, y, width: w, height: h } = el;
  const fold = Math.min(20, Math.min(w, h) * 0.16);
  const paperBg =
    bg && bg !== 'transparent'
      ? bg
      : isDark
        ? '#3f3518'
        : '#fef3c7';

  ctx.save();
  // Soft elevation shadow
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.42)' : 'rgba(15, 23, 42, 0.12)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;

  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - fold);
  ctx.lineTo(x + w - fold, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fillStyle = paperBg;
  ctx.fill();
  ctx.restore();

  // Crisp hairline perimeter
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - fold);
  ctx.lineTo(x + w - fold, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Folded dog-ear corner triangle
  ctx.beginPath();
  ctx.moveTo(x + w - fold, y + h);
  ctx.lineTo(x + w - fold, y + h - fold);
  ctx.lineTo(x + w, y + h - fold);
  ctx.closePath();
  ctx.fillStyle = isDark ? 'rgba(0, 0, 0, 0.28)' : 'rgba(15, 23, 42, 0.08)';
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  if (!hideText && el.text) {
    ctx.save();
    const fontSize = Math.min(el.fontSize, 20);
    ctx.font = getFontCss(el.fontFamily, fontSize, 500);
    ctx.fillStyle = isDark ? '#f8fafc' : '#1e293b';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const pad = 16;
    const lineHeight = fontSize * 1.34;
    const lines = wrapTextWithCtx(ctx, el.text, Math.max(24, w - pad * 2));
    ctx.beginPath();
    ctx.rect(x + pad, y + pad, Math.max(20, w - pad * 2), Math.max(20, h - pad * 2 - 4));
    ctx.clip();
    lines.forEach((line, idx) => {
      ctx.fillText(line, x + pad, y + pad + idx * lineHeight);
    });
    ctx.restore();
  } else if (!hideText) {
    ctx.save();
    ctx.font = getFontCss('sans', 13, 500);
    ctx.fillStyle = isDark ? 'rgba(248,250,252,0.36)' : 'rgba(30,41,59,0.35)';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText('Double-click to write note…', x + 16, y + 16);
    ctx.restore();
  }
}

/** Lumina Knowledge Card: structured research entity (Paper, Hypothesis, Query, Evaluation, Pipeline). */
function drawResearchCard(
  ctx: CanvasRenderingContext2D,
  el: DrawElement,
  stroke: string,
  isDark: boolean,
  hideText: boolean
) {
  const { x, y, width: w, height: h } = el;
  const kind = el.cardKind ?? 'paper';
  const meta = RESEARCH_CARD_META[kind];
  const accent = isDark ? meta.accentDark : meta.accentLight;
  const headerTint = isDark ? meta.tintDark : meta.tintLight;
  const r = 10;
  const headerH = 28;

  // Card surface
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.fillStyle = isDark ? '#181c26' : '#ffffff';
  ctx.fill();
  ctx.restore();

  // Tinted header strip clipped inside rounded card
  ctx.save();
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = headerTint;
  ctx.fillRect(x, y, w, headerH);

  // Subtle horizontal divider below header
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + headerH);
  ctx.lineTo(x + w, y + headerH);
  ctx.stroke();

  // Header metadata text (clean unboxed typographic separator: Kind · Source)
  ctx.font = getFontCss('mono', 10.5, 600);
  ctx.fillStyle = accent;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const sourceSuffix = el.cardSource?.trim() ? ` · ${el.cardSource.trim()}` : '';
  ctx.fillText(`${meta.label}${sourceSuffix}`, x + 12, y + headerH / 2 + 0.5);

  if (!hideText) {
    const padX = 12;
    let cursorY = y + headerH + 10;
    const maxW = Math.max(40, w - padX * 2);

    const rawText = el.text?.trim() ?? '';
    const linesAll = rawText ? rawText.split('\n') : [];
    const title = el.cardTitle?.trim() || linesAll[0] || 'Knowledge Card';
    const bodyText = el.cardTitle?.trim()
      ? rawText
      : linesAll.slice(1).join('\n').trim();

    // Card title
    const titleSize = Math.min(16, Math.max(13, el.fontSize - 2));
    ctx.font = getFontCss('sans', titleSize, 600);
    ctx.fillStyle = isDark ? '#f1f5f9' : '#0f172a';
    ctx.textBaseline = 'top';
    const titleLines = wrapTextWithCtx(ctx, title, maxW).slice(0, 2);
    for (const ln of titleLines) {
      ctx.fillText(ln, x + padX, cursorY);
      cursorY += titleSize * 1.28;
    }

    // Body summary
    if (bodyText && cursorY < y + h - 12) {
      cursorY += 4;
      const bodySize = Math.max(11.5, titleSize - 2.5);
      ctx.font = getFontCss(el.fontFamily === 'mono' ? 'mono' : 'sans', bodySize, 400);
      ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
      const bodyLines = wrapTextWithCtx(ctx, bodyText, maxW);
      const bodyLH = bodySize * 1.38;
      for (const ln of bodyLines) {
        if (cursorY + bodyLH > y + h - 8) break;
        ctx.fillText(ln, x + padX, cursorY);
        cursorY += bodyLH;
      }
    }
  }
  ctx.restore();

  // Outer card hairline border
  ctx.save();
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.strokeStyle = stroke !== '#181b20' && stroke !== '#eceff4' ? stroke : accent;
  ctx.globalAlpha *= isDark ? 0.45 : 0.34;
  ctx.lineWidth = Math.max(1.25, el.strokeWidth * 0.75);
  ctx.stroke();
  ctx.restore();
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  tip: Point,
  from: Point,
  type: ArrowheadType,
  strokeWidth: number
) {
  if (type === 'none') return;
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const size = Math.max(11, strokeWidth * 4.2);

  if (type === 'dot') {
    ctx.save();
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, Math.max(4, strokeWidth * 2), 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
    ctx.restore();
    return;
  }

  const spread = Math.PI / 6;
  const p1: Point = {
    x: tip.x - size * Math.cos(angle - spread),
    y: tip.y - size * Math.sin(angle - spread),
  };
  const p2: Point = {
    x: tip.x - size * Math.cos(angle + spread),
    y: tip.y - size * Math.sin(angle + spread),
  };

  if (type === 'triangle') {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.stroke();
  ctx.restore();
}

function pullBackEndpoint(tip: Point, from: Point, amount: number): Point {
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= amount + 1) return tip;
  return {
    x: tip.x - (dx / dist) * amount,
    y: tip.y - (dy / dist) * amount,
  };
}

function traceRoundedPolyline(ctx: CanvasRenderingContext2D, pts: Point[], maxRadius: number) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }
  for (let i = 1; i < pts.length - 1; i += 1) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    const r = Math.min(maxRadius, len1 * 0.42, len2 * 0.42);
    if (r < 1.5) {
      ctx.lineTo(curr.x, curr.y);
      continue;
    }
    const inX = curr.x - (dx1 / len1) * r;
    const inY = curr.y - (dy1 / len1) * r;
    const outX = curr.x + (dx2 / len2) * r;
    const outY = curr.y + (dy2 / len2) * r;
    ctx.lineTo(inX, inY);
    ctx.quadraticCurveTo(curr.x, curr.y, outX, outY);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

function drawConnector(ctx: CanvasRenderingContext2D, el: DrawElement) {
  const pts = el.points ?? [];
  if (pts.length < 2) return;
  const abs = pts.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
  const p0 = abs[0];
  const pLast = abs[abs.length - 1];

  const startHead = el.startArrowhead ?? 'none';
  const endHead = el.endArrowhead ?? (el.type === 'arrow' ? 'arrow' : 'none');

  let startTangentFrom = abs[1];
  let endTangentFrom = abs[abs.length - 2];

  // Pull back shaft slightly for solid triangle tips so thick round caps never poke past the sharp point
  const startPull = startHead === 'triangle' ? Math.max(4, el.strokeWidth * 1.45) : 0;
  const endPull = endHead === 'triangle' ? Math.max(4, el.strokeWidth * 1.45) : 0;

  if (el.curvePoint && !el.elbowed) {
    const ctrl = { x: el.x + el.curvePoint.x, y: el.y + el.curvePoint.y };
    const drawP0 = startPull > 0 ? pullBackEndpoint(p0, ctrl, startPull) : p0;
    const drawPLast = endPull > 0 ? pullBackEndpoint(pLast, ctrl, endPull) : pLast;
    const chordDx = drawPLast.x - drawP0.x;
    const chordDy = drawPLast.y - drawP0.y;
    const chordLen = Math.max(1, Math.hypot(chordDx, chordDy));
    const nx = -chordDy / chordLen;
    const ny = chordDx / chordLen;
    const passes = el.roughness === 0 ? 1 : 2;
    for (let pass = 0; pass < passes; pass += 1) {
      const bow = el.roughness === 0 ? 0 : (pass === 0 ? 0.65 : -0.65) * el.roughness * 0.9;
      ctx.beginPath();
      ctx.moveTo(drawP0.x, drawP0.y);
      ctx.quadraticCurveTo(ctrl.x + nx * bow, ctrl.y + ny * bow, drawPLast.x, drawPLast.y);
      ctx.stroke();
    }
    startTangentFrom = ctrl;
    endTangentFrom = ctrl;
  } else {
    const shaftPts = abs.map((p) => ({ ...p }));
    if (startPull > 0) shaftPts[0] = pullBackEndpoint(shaftPts[0], shaftPts[1], startPull);
    if (endPull > 0) {
      const lastIdx = shaftPts.length - 1;
      shaftPts[lastIdx] = pullBackEndpoint(shaftPts[lastIdx], shaftPts[lastIdx - 1], endPull);
    }

    if (el.roughness === 0) {
      const bendRadius = el.roundness === 'sharp' ? 0 : 14;
      traceRoundedPolyline(ctx, shaftPts, bendRadius);
      ctx.stroke();
    } else if (shaftPts.length >= 3 && el.elbowed && el.roundness !== 'sharp') {
      // Smooth dual-pass organic rounded elbow connector
      for (let pass = 0; pass < 2; pass += 1) {
        const j = (pass === 0 ? 0.55 : -0.55) * el.roughness * 0.75;
        ctx.save();
        ctx.translate(j, -j * 0.7);
        traceRoundedPolyline(ctx, shaftPts, 12);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      for (let i = 0; i < shaftPts.length - 1; i += 1) {
        const a = shaftPts[i];
        const b = shaftPts[i + 1];
        for (let pass = 0; pass < 2; pass += 1) {
          const mid = buildConnectorSegmentCoords(a.x, a.y, b.x, b.y, el.roughness, el.seed, i, pass);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(mid.mx, mid.my, b.x, b.y);
          ctx.stroke();
        }
      }
    }
  }

  if (el.type === 'arrow' || startHead !== 'none' || endHead !== 'none') {
    drawArrowhead(ctx, p0, startTangentFrom, startHead, el.strokeWidth);
    drawArrowhead(ctx, pLast, endTangentFrom, endHead, el.strokeWidth);
  }
}

function drawFreedraw(ctx: CanvasRenderingContext2D, el: DrawElement) {
  const pts = el.points ?? [];
  if (pts.length === 0) return;

  const { outline, path } = getCachedInkData(el);
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle;
  if (path) {
    ctx.fill(path);
  } else if (outline.length >= 3) {
    ctx.beginPath();
    ctx.moveTo(outline[0].x, outline[0].y);
    for (let i = 1; i < outline.length; i += 1) ctx.lineTo(outline[i].x, outline[i].y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawEmbeddedImage(
  ctx: CanvasRenderingContext2D,
  el: DrawElement,
  isDark: boolean,
  onImageReady?: () => void
) {
  if (!el.imageDataUrl) return;
  const img = getCachedImage(el.imageDataUrl, onImageReady);
  ctx.save();
  traceShapePath(ctx, el);
  ctx.clip();
  if (img) {
    ctx.drawImage(img, el.x, el.y, el.width, el.height);
  } else {
    ctx.fillStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)';
    ctx.fillRect(el.x, el.y, el.width, el.height);
  }
  ctx.restore();
}

export function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  return wrapTextWithCtx(ctx, text, maxWidth);
}

function drawElementText(ctx: CanvasRenderingContext2D, el: DrawElement, strokeColor: string, isShapeLabel: boolean) {
  if (!el.text) return;
  ctx.save();
  const fontSize = isShapeLabel ? Math.min(el.fontSize, 22) : el.fontSize;
  ctx.font = getFontCss(el.fontFamily, fontSize);
  ctx.fillStyle = strokeColor;
  ctx.textBaseline = 'middle';

  const lineHeight = fontSize * 1.22;
  const horizPad =
    el.type === 'diamond' || el.type === 'triangle'
      ? Math.max(20, el.width * 0.3)
      : el.type === 'parallelogram'
        ? Math.max(24, el.width * 0.28)
        : el.type === 'cloud'
          ? Math.max(24, el.width * 0.24)
          : 20;
  const maxWidth = isShapeLabel ? Math.max(24, el.width - horizPad) : Infinity;
  const lines = wrapTextWithCtx(ctx, el.text, maxWidth);
  const totalHeight = lines.length * lineHeight;

  const align = isShapeLabel ? 'center' : el.textAlign;
  ctx.textAlign = align;

  const anchorX =
    align === 'center' ? el.x + el.width / 2 : align === 'right' ? el.x + el.width : el.x;
  let startY = isShapeLabel ? el.y + (el.height - totalHeight) / 2 : el.y + Math.max(0, (el.height - totalHeight) / 2);
  if (isShapeLabel && el.type === 'triangle') {
    startY = el.y + el.height * 0.64 - totalHeight / 2;
  } else if (isShapeLabel && el.type === 'callout') {
    const tailH = Math.min(22, Math.max(10, el.height * 0.2));
    const bodyH = Math.max(12, el.height - tailH);
    startY = el.y + (bodyH - totalHeight) / 2;
  } else if (isShapeLabel && el.type === 'cylinder') {
    const ry = Math.min(20, Math.max(6, el.height * 0.14));
    const bodyTop = el.y + ry * 1.6;
    const bodyH = Math.max(lineHeight, el.height - ry * 2.2);
    startY = bodyTop + (bodyH - totalHeight) / 2;
  }
  if (isShapeLabel && el.iconName) {
    const iconSize = Math.min(26, Math.max(16, Math.min(el.width, el.height) * 0.3));
    const iconBottom = el.y + Math.max(16 + iconSize / 2, el.height * 0.34 + iconSize / 2);
    const lowerAreaTop = iconBottom + 4;
    const lowerAreaH = Math.max(lineHeight, el.y + el.height - 6 - lowerAreaTop);
    startY = lowerAreaTop + Math.max(0, (lowerAreaH - totalHeight) / 2);
  }

  lines.forEach((line, idx) => {
    ctx.fillText(line, anchorX, startY + (idx + 0.5) * lineHeight);
  });
  ctx.restore();
}

function drawConnectorLabel(ctx: CanvasRenderingContext2D, el: DrawElement, strokeColor: string, isDark: boolean) {
  if (!el.text) return;
  const mid = getConnectorLabelCenter(el);
  const fontSize = Math.min(el.fontSize, 18);
  const measured = measureTextBlock(el.text, el.fontFamily, fontSize, 260);

  ctx.save();
  const padX = 8;
  const padY = 4;
  const boxW = measured.width + padX * 2;
  const boxH = measured.height + padY * 2;
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.35)' : 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = isDark ? 'rgba(18, 22, 31, 0.96)' : 'rgba(255, 255, 255, 0.97)';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(mid.x - boxW / 2, mid.y - boxH / 2, boxW, boxH, 6);
  } else {
    ctx.rect(mid.x - boxW / 2, mid.y - boxH / 2, boxW, boxH);
  }
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(15, 23, 42, 0.09)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.font = getFontCss(el.fontFamily, fontSize);
  ctx.fillStyle = strokeColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const startY = mid.y - measured.height / 2;
  measured.lines.forEach((line, idx) => {
    ctx.fillText(line, mid.x, startY + (idx + 0.5) * measured.lineHeight);
  });
  ctx.restore();
}

export function renderDrawElement(
  ctx: CanvasRenderingContext2D,
  el: DrawElement,
  isDark: boolean,
  dimmedForErase = false,
  hideText = false,
  onImageReady?: () => void,
  editingTableCell?: { row: number; col: number } | null
) {
  if (el.isHidden) return;
  const stroke = resolveStrokeForTheme(el.strokeColor, isDark);
  const bg = resolveBgForTheme(el.backgroundColor, isDark);
  const bounds = getElementBounds(el);
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  const rng = createRng(el.seed);

  ctx.save();
  ctx.globalAlpha = (el.opacity / 100) * (dimmedForErase ? 0.3 : 1);

  if (el.angle) {
    ctx.translate(centerX, centerY);
    ctx.rotate(el.angle);
    ctx.translate(-centerX, -centerY);
  }

  ctx.strokeStyle = stroke;
  ctx.lineWidth = el.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (el.type === 'frame') {
    drawFrame(ctx, el, stroke, bg, isDark, hideText);
  } else if (el.type === 'sticky') {
    drawStickyNote(ctx, el, stroke, bg, isDark, hideText);
  } else if (el.type === 'card') {
    drawResearchCard(ctx, el, stroke, isDark, hideText);
  } else if (el.type === 'table') {
    drawTableElement(ctx, el, stroke, bg, isDark, hideText ? editingTableCell : null);
  } else if (
    el.type === 'rectangle' ||
    el.type === 'diamond' ||
    el.type === 'ellipse' ||
    el.type === 'triangle' ||
    el.type === 'cylinder' ||
    el.type === 'parallelogram' ||
    el.type === 'pill' ||
    el.type === 'cloud' ||
    el.type === 'callout'
  ) {
    drawFillPattern(ctx, el, bg, isDark);
    applyStrokeDash(ctx, el.strokeStyle, el.strokeWidth);
    if (el.type === 'rectangle') drawRoughRectangle(ctx, el, rng);
    else if (el.type === 'diamond') drawRoughDiamond(ctx, el, rng);
    else if (el.type === 'ellipse') drawRoughEllipse(ctx, el, rng);
    else drawRoughGenericShape(ctx, el, rng);
    const shapeFg = resolveLabelColorForFill(stroke, bg, el.fillStyle);
    if (el.iconName) {
      const iconSize = Math.min(26, Math.max(16, Math.min(el.width, el.height) * 0.3));
      const iconCy = el.text?.trim()
        ? el.y + Math.max(16 + iconSize / 2, el.height * 0.34)
        : el.y + el.height / 2;
      drawArchIconCanvas(ctx, el.iconName, el.x + el.width / 2, iconCy, iconSize, shapeFg);
    }
    if (!hideText && el.text) drawElementText(ctx, el, shapeFg, true);
  } else if (el.type === 'arrow' || el.type === 'line') {
    applyStrokeDash(ctx, el.strokeStyle, el.strokeWidth);
    drawConnector(ctx, el);
    if (!hideText && el.text) drawConnectorLabel(ctx, el, stroke, isDark);
  } else if (el.type === 'freedraw') {
    drawFreedraw(ctx, el);
  } else if (el.type === 'image') {
    drawEmbeddedImage(ctx, el, isDark, onImageReady);
  } else if (el.type === 'text' && !hideText) {
    drawElementText(ctx, el, stroke, false);
  }

  ctx.restore();
}
