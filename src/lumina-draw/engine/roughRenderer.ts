import { getFontCss, resolveBgForTheme, resolveStrokeForTheme } from '../constants/defaults';
import { createRng, getElementBounds } from '../geometry/math';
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

  const len = Math.hypot(x2 - x1, y2 - y1);
  const maxOffset = Math.min(roughness * 1.9, Math.max(0.4, len * 0.018));
  const passes = singlePass ? 1 : 2;

  for (let pass = 0; pass < passes; pass += 1) {
    const j = (scale = 1) => (rng() - 0.5) * 2 * maxOffset * scale;
    const mx = (x1 + x2) / 2 + j(1.1);
    const my = (y1 + y2) / 2 + j(1.1);
    ctx.beginPath();
    ctx.moveTo(x1 + j(0.45), y1 + j(0.45));
    ctx.quadraticCurveTo(mx, my, x2 + j(0.45), y2 + j(0.45));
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
    ctx.moveTo(cx, y);
    ctx.lineTo(x + w, cy);
    ctx.lineTo(cx, y + h);
    ctx.lineTo(x, cy);
    ctx.closePath();
    return;
  }

  const radius = el.roundness === 'round' ? Math.min(20, Math.min(w, h) * 0.22) : 0;
  if (radius > 0 && typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function drawFillPattern(
  ctx: CanvasRenderingContext2D,
  el: DrawElement,
  bgColor: string,
  rng: () => number
) {
  if (!bgColor || bgColor === 'transparent') return;

  if (el.fillStyle === 'solid') {
    ctx.save();
    traceShapePath(ctx, el);
    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.restore();
    return;
  }

  // Hachure or cross-hatch diagonal lines clipped cleanly inside the shape
  ctx.save();
  traceShapePath(ctx, el);
  ctx.clip();

  ctx.strokeStyle = bgColor;
  ctx.lineWidth = Math.max(1.3, el.strokeWidth * 0.72);
  ctx.lineCap = 'round';
  ctx.setLineDash([]);

  const gap = Math.max(7, el.strokeWidth * 3.4);
  const diag = el.width + el.height;

  for (let offset = -diag; offset <= diag; offset += gap) {
    const x1 = el.x + offset;
    const y1 = el.y + el.height + 6;
    const x2 = el.x + offset + el.height;
    const y2 = el.y - 6;
    drawRoughSegment(ctx, x1, y1, x2, y2, el.roughness, rng, true);
  }

  if (el.fillStyle === 'cross-hatch') {
    for (let offset = -diag; offset <= diag; offset += gap) {
      const x1 = el.x + offset;
      const y1 = el.y - 6;
      const x2 = el.x + offset + el.height;
      const y2 = el.y + el.height + 6;
      drawRoughSegment(ctx, x1, y1, x2, y2, el.roughness, rng, true);
    }
  }

  ctx.restore();
}

function drawRoughRectangle(ctx: CanvasRenderingContext2D, el: DrawElement, rng: () => number) {
  const { x, y, width: w, height: h } = el;
  const r = el.roundness === 'round' ? Math.min(20, Math.min(w, h) * 0.22) : 0;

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
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const top: Point = { x: cx, y: el.y };
  const right: Point = { x: el.x + el.width, y: cy };
  const bottom: Point = { x: cx, y: el.y + el.height };
  const left: Point = { x: el.x, y: cy };

  drawRoughSegment(ctx, top.x, top.y, right.x, right.y, el.roughness, rng);
  drawRoughSegment(ctx, right.x, right.y, bottom.x, bottom.y, el.roughness, rng);
  drawRoughSegment(ctx, bottom.x, bottom.y, left.x, left.y, el.roughness, rng);
  drawRoughSegment(ctx, left.x, left.y, top.x, top.y, el.roughness, rng);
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

  const passes = 2;
  const steps = 28;
  for (let pass = 0; pass < passes; pass += 1) {
    const jScale = el.roughness * 1.35;
    ctx.beginPath();
    for (let i = 0; i <= steps + 1; i += 1) {
      const t = (i / steps) * Math.PI * 2;
      const radNoiseX = rx + (rng() - 0.5) * jScale * 1.4;
      const radNoiseY = ry + (rng() - 0.5) * jScale * 1.4;
      const px = cx + radNoiseX * Math.cos(t);
      const py = cy + radNoiseY * Math.sin(t);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  tip: Point,
  from: Point,
  type: ArrowheadType,
  strokeWidth: number,
  roughness: RoughnessLevel,
  rng: () => number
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
  drawRoughSegment(ctx, tip.x, tip.y, p1.x, p1.y, Math.min(1, roughness) as RoughnessLevel, rng, true);
  drawRoughSegment(ctx, tip.x, tip.y, p2.x, p2.y, Math.min(1, roughness) as RoughnessLevel, rng, true);
  ctx.restore();
}

function drawConnector(ctx: CanvasRenderingContext2D, el: DrawElement, rng: () => number) {
  const pts = el.points ?? [];
  if (pts.length < 2) return;
  const abs = pts.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));

  for (let i = 0; i < abs.length - 1; i += 1) {
    drawRoughSegment(ctx, abs[i].x, abs[i].y, abs[i + 1].x, abs[i + 1].y, el.roughness, rng);
  }

  if (el.type === 'arrow') {
    const startHead = el.startArrowhead ?? 'none';
    const endHead = el.endArrowhead ?? 'arrow';
    drawArrowhead(ctx, abs[0], abs[1], startHead, el.strokeWidth, el.roughness, rng);
    drawArrowhead(
      ctx,
      abs[abs.length - 1],
      abs[abs.length - 2],
      endHead,
      el.strokeWidth,
      el.roughness,
      rng
    );
  }
}

function drawFreedraw(ctx: CanvasRenderingContext2D, el: DrawElement) {
  const pts = el.points ?? [];
  if (pts.length === 0) return;

  ctx.save();
  ctx.setLineDash([]);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(el.x + pts[0].x, el.y + pts[0].y, el.strokeWidth * 0.6, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(el.x + pts[0].x, el.y + pts[0].y);
  for (let i = 1; i < pts.length - 1; i += 1) {
    const xc = el.x + (pts[i].x + pts[i + 1].x) / 2;
    const yc = el.y + (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(el.x + pts[i].x, el.y + pts[i].y, xc, yc);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(el.x + last.x, el.y + last.y);
  ctx.stroke();
  ctx.restore();
}

export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    if (!Number.isFinite(maxWidth) || maxWidth <= 20) {
      lines.push(para);
      continue;
    }
    const words = para.split(' ');
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    lines.push(current);
  }
  return lines;
}

function drawElementText(
  ctx: CanvasRenderingContext2D,
  el: DrawElement,
  strokeColor: string,
  isShapeLabel: boolean
) {
  if (!el.text) return;
  ctx.save();
  const fontSize = isShapeLabel ? Math.min(el.fontSize, 22) : el.fontSize;
  ctx.font = getFontCss(el.fontFamily, fontSize);
  ctx.fillStyle = strokeColor;
  ctx.textBaseline = 'top';

  const lineHeight = fontSize * 1.28;
  const maxWidth = isShapeLabel ? Math.max(24, el.width - 20) : Infinity;
  const lines = wrapTextLines(ctx, el.text, maxWidth);
  const totalHeight = lines.length * lineHeight;

  const align = isShapeLabel ? 'center' : el.textAlign;
  ctx.textAlign = align;

  const anchorX =
    align === 'center'
      ? el.x + el.width / 2
      : align === 'right'
        ? el.x + el.width
        : el.x;
  const startY = isShapeLabel ? el.y + (el.height - totalHeight) / 2 : el.y;

  lines.forEach((line, idx) => {
    ctx.fillText(line, anchorX, startY + idx * lineHeight);
  });
  ctx.restore();
}

export function renderDrawElement(
  ctx: CanvasRenderingContext2D,
  el: DrawElement,
  isDark: boolean,
  dimmedForErase = false,
  hideText = false
) {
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

  if (el.type === 'rectangle' || el.type === 'diamond' || el.type === 'ellipse') {
    drawFillPattern(ctx, el, bg, rng);
    applyStrokeDash(ctx, el.strokeStyle, el.strokeWidth);
    if (el.type === 'rectangle') drawRoughRectangle(ctx, el, rng);
    else if (el.type === 'diamond') drawRoughDiamond(ctx, el, rng);
    else drawRoughEllipse(ctx, el, rng);
    if (!hideText && el.text) {
      drawElementText(ctx, el, stroke, true);
    }
  } else if (el.type === 'arrow' || el.type === 'line') {
    applyStrokeDash(ctx, el.strokeStyle, el.strokeWidth);
    drawConnector(ctx, el, rng);
  } else if (el.type === 'freedraw') {
    drawFreedraw(ctx, el);
  } else if (el.type === 'text' && !hideText) {
    drawElementText(ctx, el, stroke, false);
  }

  ctx.restore();
}
