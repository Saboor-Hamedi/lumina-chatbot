import { GRID_SIZE } from '../constants/defaults';
import { getEffectiveGroupId, getGroupMembers, getOutermostGroupId } from '../geometry/align';
import { getShapeQuickPorts, isBindableForQuickLink } from '../geometry/arrows';
import { getElementBounds, getSelectionBounds, getSelectionHandles } from '../geometry/math';
import type { AlignmentGuide, Bounds, Camera, DrawElement, GridStyleMode, LaserPoint, Point } from '../types/draw';

export function renderBackgroundAndGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: Camera,
  isDark: boolean,
  gridEnabled: boolean,
  gridStyle: GridStyleMode = 'dots'
) {
  ctx.fillStyle = isDark ? '#0f1219' : '#f9fafc';
  ctx.fillRect(0, 0, width, height);

  if (!gridEnabled) return;

  // Adaptive multi-scale grid pitch so zooming out never leaves an abrupt blank void
  let step = GRID_SIZE;
  while (step * camera.zoom < 14) {
    step *= 2;
  }
  const screenStep = step * camera.zoom;
  const densityFade = Math.min(1, Math.max(0.28, (screenStep - 10) / 14));

  const leftScene = -camera.x / camera.zoom;
  const topScene = -camera.y / camera.zoom;
  const rightScene = leftScene + width / camera.zoom;
  const bottomScene = topScene + height / camera.zoom;

  const startX = Math.floor(leftScene / step) * step;
  const startY = Math.floor(topScene / step) * step;
  const majorEvery = step * 5;

  ctx.save();
  if (gridStyle === 'dots') {
    const minorAlpha = (isDark ? 0.2 : 0.24) * densityFade;
    const majorAlpha = (isDark ? 0.38 : 0.42) * densityFade;
    const minorColor = isDark
      ? `rgba(148, 163, 184, ${minorAlpha.toFixed(3)})`
      : `rgba(100, 116, 139, ${minorAlpha.toFixed(3)})`;
    const majorColor = isDark
      ? `rgba(148, 163, 184, ${majorAlpha.toFixed(3)})`
      : `rgba(71, 85, 105, ${majorAlpha.toFixed(3)})`;

    const minorR = camera.zoom < 0.7 ? 0.85 : 1.05;
    const majorR = camera.zoom < 0.7 ? 1.25 : 1.55;

    // Batch minor dots into one path and major intersection dots into another for 60fps smoothness
    ctx.beginPath();
    for (let gx = startX; gx <= rightScene; gx += step) {
      const sx = Math.round(gx * camera.zoom + camera.x);
      const isMajorX = Math.abs(gx % majorEvery) < 1e-4;
      for (let gy = startY; gy <= bottomScene; gy += step) {
        if (isMajorX && Math.abs(gy % majorEvery) < 1e-4) continue;
        const sy = Math.round(gy * camera.zoom + camera.y);
        ctx.moveTo(sx + minorR, sy);
        ctx.arc(sx, sy, minorR, 0, Math.PI * 2);
      }
    }
    ctx.fillStyle = minorColor;
    ctx.fill();

    ctx.beginPath();
    for (let gx = startX; gx <= rightScene; gx += step) {
      if (Math.abs(gx % majorEvery) >= 1e-4) continue;
      const sx = Math.round(gx * camera.zoom + camera.x);
      for (let gy = startY; gy <= bottomScene; gy += step) {
        if (Math.abs(gy % majorEvery) >= 1e-4) continue;
        const sy = Math.round(gy * camera.zoom + camera.y);
        ctx.moveTo(sx + majorR, sy);
        ctx.arc(sx, sy, majorR, 0, Math.PI * 2);
      }
    }
    ctx.fillStyle = majorColor;
    ctx.fill();
  } else {
    const minorLine = isDark
      ? `rgba(255, 255, 255, ${(0.045 * densityFade).toFixed(3)})`
      : `rgba(15, 23, 42, ${(0.05 * densityFade).toFixed(3)})`;
    const majorLine = isDark
      ? `rgba(255, 255, 255, ${(0.095 * densityFade).toFixed(3)})`
      : `rgba(15, 23, 42, ${(0.095 * densityFade).toFixed(3)})`;
    ctx.lineWidth = 1;

    for (let gx = startX; gx <= rightScene; gx += step) {
      const sx = Math.round(gx * camera.zoom + camera.x) + 0.5;
      ctx.strokeStyle = Math.abs(gx % majorEvery) < 1e-4 ? majorLine : minorLine;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.stroke();
    }
    for (let gy = startY; gy <= bottomScene; gy += step) {
      const sy = Math.round(gy * camera.zoom + camera.y) + 0.5;
      ctx.strokeStyle = Math.abs(gy % majorEvery) < 1e-4 ? majorLine : minorLine;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
      ctx.stroke();
    }
  }

  // Whisper-quiet origin crosshair at scene (0, 0) so users never lose orientation on an infinite canvas
  const ox = Math.round(camera.x) + 0.5;
  const oy = Math.round(camera.y) + 0.5;
  if (ox >= -20 && ox <= width + 20 && oy >= -20 && oy <= height + 20) {
    ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.24)' : 'rgba(37, 99, 235, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ox - 7, oy);
    ctx.lineTo(ox + 7, oy);
    ctx.moveTo(ox, oy - 7);
    ctx.lineTo(ox, oy + 7);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderAlignmentGuides(
  ctx: CanvasRenderingContext2D,
  guides: AlignmentGuide[],
  zoom: number
) {
  if (guides.length === 0) return;
  ctx.save();

  for (const g of guides) {
    const isSpacing = g.kind === 'spacing';
    ctx.strokeStyle = isSpacing ? '#ec4899' : '#ef4444';
    ctx.lineWidth = (isSpacing ? 1.35 : 1.15) / zoom;
    ctx.setLineDash(isSpacing ? [] : [4 / zoom, 3 / zoom]);
    const cap = (isSpacing ? 5.5 : 4) / zoom;

    ctx.beginPath();
    if (g.orientation === 'vertical') {
      ctx.moveTo(g.pos, g.start);
      ctx.lineTo(g.pos, g.end);
      ctx.moveTo(g.pos - cap, g.start);
      ctx.lineTo(g.pos + cap, g.start);
      ctx.moveTo(g.pos - cap, g.end);
      ctx.lineTo(g.pos + cap, g.end);
    } else {
      ctx.moveTo(g.start, g.pos);
      ctx.lineTo(g.end, g.pos);
      ctx.moveTo(g.start, g.pos - cap);
      ctx.lineTo(g.start, g.pos + cap);
      ctx.moveTo(g.end, g.pos - cap);
      ctx.lineTo(g.end, g.pos + cap);
    }
    ctx.stroke();

    if (isSpacing && g.label) {
      const mx = g.orientation === 'horizontal' ? (g.start + g.end) / 2 : g.pos;
      const my = g.orientation === 'vertical' ? (g.start + g.end) / 2 : g.pos;
      ctx.save();
      ctx.setLineDash([]);
      ctx.font = `600 ${10 / zoom}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const m = ctx.measureText(g.label);
      const pw = m.width + 9 / zoom;
      const ph = 15 / zoom;
      ctx.shadowColor = 'rgba(219, 39, 119, 0.28)';
      ctx.shadowBlur = 5 / zoom;
      ctx.shadowOffsetY = 1 / zoom;
      ctx.fillStyle = '#db2777';
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(mx - pw / 2, my - ph / 2, pw, ph, 4 / zoom);
      } else {
        ctx.rect(mx - pw / 2, my - ph / 2, pw, ph);
      }
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(g.label, mx, my);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Trace an element's actual geometric silhouette (ellipse, diamond, rounded rect, or connector) without a generic box frame. */
function traceElementContour(ctx: CanvasRenderingContext2D, el: DrawElement, inflate = 0) {
  const b = getElementBounds(el);
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;

  if (el.type === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(2, b.width / 2 + inflate), Math.max(2, b.height / 2 + inflate), 0, 0, Math.PI * 2);
    return;
  }

  if (el.type === 'diamond') {
    const rx = b.width / 2 + inflate;
    const ry = b.height / 2 + inflate;
    const verts: Point[] = [
      { x: cx, y: cy - ry },
      { x: cx + rx, y: cy },
      { x: cx, y: cy + ry },
      { x: cx - rx, y: cy },
    ];
    ctx.beginPath();
    if (el.roundness === 'round') {
      const cornerFrac = 0.14;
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
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();
    return;
  }

  if (el.type === 'triangle') {
    const x0 = b.x - inflate;
    const y0 = b.y - inflate;
    const w = b.width + inflate * 2;
    const h = b.height + inflate * 2;
    ctx.beginPath();
    ctx.moveTo(x0 + w / 2, y0);
    ctx.lineTo(x0 + w, y0 + h);
    ctx.lineTo(x0, y0 + h);
    ctx.closePath();
    return;
  }

  if (el.type === 'parallelogram') {
    const x0 = b.x - inflate;
    const y0 = b.y - inflate;
    const w = b.width + inflate * 2;
    const h = b.height + inflate * 2;
    const skew = Math.min(w * 0.24, Math.max(12, h * 0.28));
    ctx.beginPath();
    ctx.moveTo(x0 + skew, y0);
    ctx.lineTo(x0 + w, y0);
    ctx.lineTo(x0 + w - skew, y0 + h);
    ctx.lineTo(x0, y0 + h);
    ctx.closePath();
    return;
  }

  if (el.type === 'pill') {
    const x0 = b.x - inflate;
    const y0 = b.y - inflate;
    const w = b.width + inflate * 2;
    const h = b.height + inflate * 2;
    const r = Math.min(w, h) / 2;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x0, y0, w, h, r);
    } else {
      ctx.rect(x0, y0, w, h);
    }
    return;
  }

  if (el.type === 'cylinder') {
    const x0 = b.x - inflate;
    const y0 = b.y - inflate;
    const w = b.width + inflate * 2;
    const h = b.height + inflate * 2;
    const ry = Math.min(20, Math.max(6, h * 0.14));
    ctx.beginPath();
    ctx.ellipse(x0 + w / 2, y0 + ry, Math.max(2, w / 2), ry, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(x0 + w, y0 + h - ry);
    ctx.ellipse(x0 + w / 2, y0 + h - ry, Math.max(2, w / 2), ry, 0, 0, Math.PI);
    ctx.closePath();
    return;
  }

  if (el.type === 'callout') {
    const x0 = b.x - inflate;
    const y0 = b.y - inflate;
    const w = b.width + inflate * 2;
    const h = b.height + inflate * 2;
    const tailH = Math.min(22, Math.max(10, h * 0.2));
    const bodyH = Math.max(12, h - tailH);
    const r = Math.min(14, Math.min(w, bodyH) * 0.22);
    const tailLeft = x0 + Math.min(w * 0.3, Math.max(r + 6, w * 0.2));
    const tailRight = Math.min(x0 + w - r - 4, tailLeft + Math.max(14, w * 0.14));
    const tailTipX = Math.max(x0 + 6, tailLeft - Math.max(4, w * 0.04));
    ctx.beginPath();
    ctx.moveTo(x0 + r, y0);
    ctx.lineTo(x0 + w - r, y0);
    ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
    ctx.lineTo(x0 + w, y0 + bodyH - r);
    ctx.quadraticCurveTo(x0 + w, y0 + bodyH, x0 + w - r, y0 + bodyH);
    ctx.lineTo(tailRight, y0 + bodyH);
    ctx.lineTo(tailTipX, y0 + h);
    ctx.lineTo(tailLeft, y0 + bodyH);
    ctx.lineTo(x0 + r, y0 + bodyH);
    ctx.quadraticCurveTo(x0, y0 + bodyH, x0, y0 + bodyH - r);
    ctx.lineTo(x0, y0 + r);
    ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
    ctx.closePath();
    return;
  }

  if ((el.type === 'arrow' || el.type === 'line') && el.points && el.points.length >= 2) {
    const p0 = { x: el.x + el.points[0].x, y: el.y + el.points[0].y };
    const pLast = { x: el.x + el.points[el.points.length - 1].x, y: el.y + el.points[el.points.length - 1].y };
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    if (el.curvePoint && !el.elbowed) {
      ctx.quadraticCurveTo(el.x + el.curvePoint.x, el.y + el.curvePoint.y, pLast.x, pLast.y);
    } else {
      for (let i = 1; i < el.points.length; i += 1) {
        ctx.lineTo(el.x + el.points[i].x, el.y + el.points[i].y);
      }
    }
    return;
  }

  const rx =
    el.type === 'frame'
      ? 12
      : el.type === 'card'
        ? 10
        : el.type === 'sticky'
          ? 6
          : el.roundness === 'round'
            ? Math.min(18, Math.min(b.width, b.height) * 0.2)
            : 3;

  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(
      b.x - inflate,
      b.y - inflate,
      b.width + inflate * 2,
      b.height + inflate * 2,
      rx + inflate * 0.5
    );
  } else {
    ctx.rect(b.x - inflate, b.y - inflate, b.width + inflate * 2, b.height + inflate * 2);
  }
}

function renderHoverHighlight(
  ctx: CanvasRenderingContext2D,
  hoveredElement: DrawElement,
  allElements: DrawElement[],
  editingGroupId: string | null,
  zoom: number,
  isDark: boolean
) {
  const effGroup = getEffectiveGroupId(hoveredElement, editingGroupId);
  const targets = effGroup ? getGroupMembers(allElements, effGroup) : [hoveredElement];

  ctx.save();
  const hoverStroke = effGroup
    ? isDark
      ? 'rgba(167, 139, 250, 0.55)'
      : 'rgba(124, 58, 237, 0.45)'
    : isDark
      ? 'rgba(96, 165, 250, 0.5)'
      : 'rgba(37, 99, 235, 0.42)';
  const hoverGlow = effGroup
    ? isDark
      ? 'rgba(167, 139, 250, 0.14)'
      : 'rgba(124, 58, 237, 0.1)'
    : isDark
      ? 'rgba(96, 165, 250, 0.14)'
      : 'rgba(37, 99, 235, 0.09)';

  for (const el of targets) {
    const b = getElementBounds(el);
    const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    const isLinear = el.type === 'arrow' || el.type === 'line' || el.type === 'freedraw';
    ctx.save();
    if (el.angle && !isLinear) {
      ctx.translate(center.x, center.y);
      ctx.rotate(el.angle);
      ctx.translate(-center.x, -center.y);
    }
    traceElementContour(ctx, el, isLinear ? 0 : 2.5 / zoom);
    ctx.strokeStyle = hoverGlow;
    ctx.lineWidth = (isLinear ? Math.max(6, el.strokeWidth + 4) : 5) / zoom;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = hoverStroke;
    ctx.lineWidth = 1.25 / zoom;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function renderTransformHud(
  ctx: CanvasRenderingContext2D,
  hud: { text: string; x: number; y: number },
  zoom: number,
  isDark: boolean
) {
  ctx.save();
  ctx.font = `500 ${11 / zoom}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const metrics = ctx.measureText(hud.text);
  const padX = 7 / zoom;
  const padY = 4 / zoom;
  const w = metrics.width + padX * 2;
  const h = 16 / zoom + padY;
  const rx = hud.x - w / 2;
  const ry = hud.y + 10 / zoom;

  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(15, 23, 42, 0.2)';
  ctx.shadowBlur = 10 / zoom;
  ctx.shadowOffsetY = 2 / zoom;
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(15, 23, 42, 0.92)';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(rx, ry, w, h, 5 / zoom);
  } else {
    ctx.rect(rx, ry, w, h);
  }
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1 / zoom;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(hud.text, hud.x, ry + h / 2);
  ctx.restore();
}

export function renderSelectionAndGuides(
  ctx: CanvasRenderingContext2D,
  selectedElements: DrawElement[],
  marqueeBox: Bounds | null,
  snapBindTarget: DrawElement | null,
  alignmentGuides: AlignmentGuide[],
  zoom: number,
  isDark: boolean,
  hoveredElement?: DrawElement | null,
  snapBindPoint?: Point | null,
  transformHud?: { text: string; x: number; y: number } | null,
  allElements: DrawElement[] = [],
  editingGroupId: string | null = null,
  groupNames?: Record<string, string>,
  isInteracting = false,
  hoveredQuickPort?: { elementId: string; portId: 'n' | 'e' | 's' | 'w' } | null,
  rotationPivot?: Point | null
) {
  renderAlignmentGuides(ctx, alignmentGuides, zoom);

  // Subtle dashed boundary ONLY when drilled inside a group (`editingGroupId`)
  if (editingGroupId && allElements.length > 0) {
    const members = getGroupMembers(allElements, editingGroupId);
    const gBounds = getSelectionBounds(members);
    if (gBounds) {
      const gPad = 12 / zoom;
      ctx.save();
      ctx.strokeStyle = isDark ? 'rgba(167, 139, 250, 0.45)' : 'rgba(124, 58, 237, 0.36)';
      ctx.fillStyle = isDark ? 'rgba(139, 92, 246, 0.035)' : 'rgba(124, 58, 237, 0.025)';
      ctx.lineWidth = 1.1 / zoom;
      ctx.setLineDash([5 / zoom, 4 / zoom]);
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(
          gBounds.x - gPad,
          gBounds.y - gPad,
          gBounds.width + gPad * 2,
          gBounds.height + gPad * 2,
          8 / zoom
        );
      } else {
        ctx.rect(
          gBounds.x - gPad,
          gBounds.y - gPad,
          gBounds.width + gPad * 2,
          gBounds.height + gPad * 2
        );
      }
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      const label = `Editing ${groupNames?.[editingGroupId] || 'Group'} · Esc to exit`;
      ctx.font = `600 ${10 / zoom}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const m = ctx.measureText(label);
      const tagW = m.width + 10 / zoom;
      const tagH = 16 / zoom;
      const tagX = gBounds.x - gPad;
      const tagY = gBounds.y - gPad - tagH - 4 / zoom;
      ctx.fillStyle = isDark ? 'rgba(91, 33, 182, 0.9)' : 'rgba(124, 58, 237, 0.9)';
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(tagX, tagY, tagW, tagH, 4 / zoom);
      } else {
        ctx.rect(tagX, tagY, tagW, tagH);
      }
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(label, tagX + 5 / zoom, tagY + tagH / 2);
      ctx.restore();
    }
  }

  if (hoveredElement && !isInteracting) {
    renderHoverHighlight(ctx, hoveredElement, allElements, editingGroupId, zoom, isDark);
  }

  const anyLocked = selectedElements.some((el) => el.isLocked);
  const accent = anyLocked ? (isDark ? '#94a3b8' : '#64748b') : isDark ? '#60a5fa' : '#2563eb';
  const fillBg = isDark ? '#16181f' : '#ffffff';

  // Smooth shape-conforming magnetic bind highlight + 4 visible anchor ports (no boxy frame!)
  if (snapBindTarget) {
    const b = getElementBounds(snapBindTarget);
    const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    ctx.save();
    if (snapBindTarget.angle) {
      ctx.translate(center.x, center.y);
      ctx.rotate(snapBindTarget.angle);
      ctx.translate(-center.x, -center.y);
    }
    traceElementContour(ctx, snapBindTarget, 4 / zoom);
    ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.11)' : 'rgba(37, 99, 235, 0.08)';
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.85)' : 'rgba(37, 99, 235, 0.85)';
    ctx.lineWidth = 1.75 / zoom;
    ctx.stroke();
    ctx.restore();

    // Render subtle cardinal magnetic anchor dots on the target shape
    const targetPorts = getShapeQuickPorts(snapBindTarget, 0, 6);
    ctx.save();
    for (const port of targetPorts) {
      const isSnapped =
        snapBindPoint &&
        Math.hypot(snapBindPoint.x - port.perimeterX, snapBindPoint.y - port.perimeterY) < 4 / zoom;
      if (isSnapped) continue;
      ctx.beginPath();
      ctx.arc(port.perimeterX, port.perimeterY, 3.6 / zoom, 0, Math.PI * 2);
      ctx.fillStyle = fillBg;
      ctx.fill();
      ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.7)' : 'rgba(37, 99, 235, 0.65)';
      ctx.lineWidth = 1.3 / zoom;
      ctx.stroke();
    }
    ctx.restore();
  }

  if (snapBindPoint) {
    ctx.save();
    // Outer soft magnetic pulse ring
    ctx.beginPath();
    ctx.arc(snapBindPoint.x, snapBindPoint.y, 9.5 / zoom, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.24)' : 'rgba(37, 99, 235, 0.2)';
    ctx.fill();
    // Crisp center dot
    ctx.beginPath();
    ctx.arc(snapBindPoint.x, snapBindPoint.y, 4.8 / zoom, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? '#60a5fa' : '#2563eb';
    ctx.fill();
    ctx.lineWidth = 1.8 / zoom;
    ctx.strokeStyle = fillBg;
    ctx.stroke();
    ctx.restore();
  }

  if (marqueeBox) {
    ctx.save();
    ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.11)' : 'rgba(37, 99, 235, 0.07)';
    ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.65)' : 'rgba(37, 99, 235, 0.55)';
    ctx.lineWidth = 1.1 / zoom;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(marqueeBox.x, marqueeBox.y, marqueeBox.width, marqueeBox.height, 4 / zoom);
    } else {
      ctx.rect(marqueeBox.x, marqueeBox.y, marqueeBox.width, marqueeBox.height);
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Smooth, frame-free selection visuals!
  // During active drag/move/resize, hide chrome handles so shapes glide cleanly without box frames.
  if (selectedElements.length > 0 && !isInteracting) {
    const single = selectedElements.length === 1 ? selectedElements[0] : null;
    const bounds = single ? getElementBounds(single) : getSelectionBounds(selectedElements);
    const isSingleConnector =
      single &&
      (single.type === 'arrow' || single.type === 'line') &&
      (single.points?.length ?? 0) >= 2;

    // Shape-hugging luminous contour on each selected element (zero outer rectangular frame!)
    ctx.save();
    const selGlow = anyLocked
      ? isDark
        ? 'rgba(148, 163, 184, 0.18)'
        : 'rgba(100, 116, 139, 0.14)'
      : isDark
        ? 'rgba(96, 165, 250, 0.22)'
        : 'rgba(37, 99, 235, 0.15)';
    const selEdge = anyLocked
      ? isDark
        ? 'rgba(148, 163, 184, 0.7)'
        : 'rgba(100, 116, 139, 0.65)'
      : isDark
        ? 'rgba(96, 165, 250, 0.85)'
        : 'rgba(37, 99, 235, 0.78)';

    for (const el of selectedElements) {
      const eb = getElementBounds(el);
      const ec = { x: eb.x + eb.width / 2, y: eb.y + eb.height / 2 };
      const isLinear = el.type === 'arrow' || el.type === 'line' || el.type === 'freedraw';
      ctx.save();
      if (el.angle && !isLinear) {
        ctx.translate(ec.x, ec.y);
        ctx.rotate(el.angle);
        ctx.translate(-ec.x, -ec.y);
      }
      traceElementContour(ctx, el, isLinear ? 0 : 1.5 / zoom);
      ctx.strokeStyle = selGlow;
      ctx.lineWidth = (isLinear ? Math.max(7, el.strokeWidth + 5) : 5.5) / zoom;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      if (!isLinear) {
        ctx.strokeStyle = selEdge;
        ctx.lineWidth = 1.25 / zoom;
        if (el.isLocked) ctx.setLineDash([4 / zoom, 3 / zoom]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
    ctx.restore();

    if (bounds && !anyLocked) {
      const angle = single ? single.angle : 0;
      const handles = getSelectionHandles(bounds, zoom, angle, isSingleConnector ? single : null);

      const isUnifiedGroup = (() => {
        if (single || selectedElements.length < 2) return false;
        const gids = new Set(selectedElements.map((el) => getOutermostGroupId(el)));
        return gids.size === 1 && Array.from(gids)[0] !== null;
      })();
      const handleAccent = isUnifiedGroup ? (isDark ? '#a78bfa' : '#7c3aed') : accent;

      // Subtle dashed group/multi-select bounding frame so rotating & resizing a group feels unified
      if (!single && selectedElements.length > 1) {
        const pad = 6 / zoom;
        ctx.save();
        ctx.strokeStyle = isUnifiedGroup
          ? isDark
            ? 'rgba(167, 139, 250, 0.5)'
            : 'rgba(124, 58, 237, 0.42)'
          : isDark
            ? 'rgba(96, 165, 250, 0.42)'
            : 'rgba(37, 99, 235, 0.36)';
        ctx.lineWidth = 1.1 / zoom;
        ctx.setLineDash([4 / zoom, 3.5 / zoom]);
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(
            bounds.x - pad,
            bounds.y - pad,
            bounds.width + pad * 2,
            bounds.height + pad * 2,
            5 / zoom
          );
        } else {
          ctx.rect(bounds.x - pad, bounds.y - pad, bounds.width + pad * 2, bounds.height + pad * 2);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Subtle connecting stem between top-center and rotate knob
      const topHandle = handles.find((item) => item.id === 'n');
      const rotateHandle = handles.find((item) => item.id === 'rotate');
      if (topHandle && rotateHandle && !isSingleConnector) {
        ctx.save();
        ctx.strokeStyle = isUnifiedGroup
          ? isDark
            ? 'rgba(167, 139, 250, 0.58)'
            : 'rgba(124, 58, 237, 0.48)'
          : isDark
            ? 'rgba(96, 165, 250, 0.52)'
            : 'rgba(37, 99, 235, 0.44)';
        ctx.lineWidth = 1.15 / zoom;
        ctx.beginPath();
        ctx.moveTo(topHandle.x, topHandle.y);
        ctx.lineTo(rotateHandle.x, rotateHandle.y);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(15, 23, 42, 0.18)';
      ctx.shadowBlur = 4 / zoom;
      ctx.shadowOffsetY = 1 / zoom;
      const dotR = 4.4 / zoom;
      for (const h of handles) {
        // Show sleek corner handles (nw, ne, se, sw), rotate knob on BOTH single shapes & groups/multi-selections,
        // and connector handles. Edge handles (n, e, s, w) remain active for cursor hover/drag without clutter.
        if (!isSingleConnector && (h.id === 'n' || h.id === 'e' || h.id === 's' || h.id === 'w')) {
          continue;
        }

        if (h.id === 'start' || h.id === 'end' || h.id === 'curve') {
          const isBoundEnd =
            single &&
            ((h.id === 'start' && Boolean(single.startBinding)) ||
              (h.id === 'end' && Boolean(single.endBinding)));
          ctx.beginPath();
          const radius = h.id === 'curve' ? 4 / zoom : 5 / zoom;
          ctx.arc(h.x, h.y, radius, 0, Math.PI * 2);
          ctx.fillStyle =
            h.id === 'start' || h.id === 'end'
              ? isBoundEnd
                ? accent
                : fillBg
              : '#f59e0b';
          ctx.fill();
          ctx.strokeStyle = h.id === 'curve' ? '#b45309' : accent;
          ctx.lineWidth = 1.5 / zoom;
          ctx.stroke();
        } else if (h.id.startsWith('wp:')) {
          // Crisp diamond handle for existing user waypoints (drag to move, double-click to remove)
          const r = 4.8 / zoom;
          ctx.beginPath();
          ctx.moveTo(h.x, h.y - r);
          ctx.lineTo(h.x + r, h.y);
          ctx.lineTo(h.x, h.y + r);
          ctx.lineTo(h.x - r, h.y);
          ctx.closePath();
          ctx.fillStyle = accent;
          ctx.fill();
          ctx.strokeStyle = fillBg;
          ctx.lineWidth = 1.5 / zoom;
          ctx.stroke();
        } else if (h.id.startsWith('addwp:')) {
          // Subtle ghost midpoint dot for drag-to-add waypoint
          const r = 3.5 / zoom;
          ctx.beginPath();
          ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
          ctx.fillStyle = fillBg;
          ctx.fill();
          ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.72)' : 'rgba(37, 99, 235, 0.65)';
          ctx.lineWidth = 1.2 / zoom;
          ctx.stroke();
          // Tiny plus mark inside
          const p = 1.6 / zoom;
          ctx.beginPath();
          ctx.moveTo(h.x - p, h.y);
          ctx.lineTo(h.x + p, h.y);
          ctx.moveTo(h.x, h.y - p);
          ctx.lineTo(h.x, h.y + p);
          ctx.stroke();
        } else if (h.id === 'rotate') {
          // Unmistakable circular rotation knob with curved arc glyph (works on single shapes & groups)
          const knobR = 6.2 / zoom;
          ctx.beginPath();
          ctx.arc(h.x, h.y, knobR, 0, Math.PI * 2);
          ctx.fillStyle = fillBg;
          ctx.fill();
          ctx.strokeStyle = handleAccent;
          ctx.lineWidth = 1.5 / zoom;
          ctx.stroke();

          // Tiny curved arrow arc inside the rotation knob
          ctx.save();
          ctx.shadowColor = 'transparent';
          ctx.strokeStyle = handleAccent;
          ctx.lineWidth = 1.25 / zoom;
          ctx.lineCap = 'round';
          const arcR = 2.8 / zoom;
          ctx.beginPath();
          ctx.arc(h.x, h.y, arcR, -Math.PI * 0.75, Math.PI * 0.65);
          ctx.stroke();
          // Tiny arrowhead tip at arc end
          const tipAngle = Math.PI * 0.65;
          const tx = h.x + Math.cos(tipAngle) * arcR;
          const ty = h.y + Math.sin(tipAngle) * arcR;
          const head = 1.65 / zoom;
          ctx.beginPath();
          ctx.moveTo(tx - head * 0.9, ty - head * 0.55);
          ctx.lineTo(tx, ty);
          ctx.lineTo(tx + head * 0.55, ty - head * 0.9);
          ctx.stroke();
          ctx.restore();
        } else {
          // Sleek soft circular corner resize handles (replaces boxy square handles)
          ctx.beginPath();
          ctx.arc(h.x, h.y, dotR, 0, Math.PI * 2);
          ctx.fillStyle = fillBg;
          ctx.fill();
          ctx.strokeStyle = handleAccent;
          ctx.lineWidth = 1.5 / zoom;
          ctx.stroke();
        }
      }

      // Draw 4 floating magnetic Quick-Connect ports (N, E, S, W) around a single selected bindable shape!
      // Dragging from any port immediately links to another shape with zero tool switching.
      if (single && isBindableForQuickLink(single)) {
        const quickPorts = getShapeQuickPorts(single, 14 / zoom, 6);
        for (const port of quickPorts) {
          const isHovered =
            hoveredQuickPort?.elementId === single.id && hoveredQuickPort?.portId === port.id;
          const r = (isHovered ? 5.8 : 3.8) / zoom;

          if (isHovered) {
            ctx.beginPath();
            ctx.arc(port.x, port.y, 9.5 / zoom, 0, Math.PI * 2);
            ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.24)' : 'rgba(37, 99, 235, 0.18)';
            ctx.fill();
          }

          ctx.beginPath();
          ctx.arc(port.x, port.y, r, 0, Math.PI * 2);
          ctx.fillStyle = isHovered
            ? accent
            : isDark
              ? 'rgba(96, 165, 250, 0.28)'
              : 'rgba(37, 99, 235, 0.22)';
          ctx.fill();
          ctx.strokeStyle = isHovered
            ? fillBg
            : isDark
              ? 'rgba(96, 165, 250, 0.72)'
              : 'rgba(37, 99, 235, 0.65)';
          ctx.lineWidth = (isHovered ? 1.6 : 1.15) / zoom;
          ctx.stroke();

          if (isHovered) {
            const p = 2.6 / zoom;
            ctx.save();
            ctx.shadowColor = 'transparent';
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.4 / zoom;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(port.x - p, port.y);
            ctx.lineTo(port.x + p, port.y);
            ctx.moveTo(port.x, port.y - p);
            ctx.lineTo(port.x, port.y + p);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      ctx.restore();
    }
  }

  if (rotationPivot) {
    const r = 5 / zoom;
    const arm = 8.5 / zoom;
    ctx.save();
    ctx.strokeStyle = isDark ? 'rgba(167, 139, 250, 0.9)' : 'rgba(124, 58, 237, 0.85)';
    ctx.fillStyle = fillBg;
    ctx.lineWidth = 1.3 / zoom;
    ctx.beginPath();
    ctx.moveTo(rotationPivot.x - arm, rotationPivot.y);
    ctx.lineTo(rotationPivot.x + arm, rotationPivot.y);
    ctx.moveTo(rotationPivot.x, rotationPivot.y - arm);
    ctx.lineTo(rotationPivot.x, rotationPivot.y + arm);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rotationPivot.x, rotationPivot.y, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if (transformHud) {
    renderTransformHud(ctx, transformHud, zoom, isDark);
  }
}

export function renderLaserTrail(
  ctx: CanvasRenderingContext2D,
  points: LaserPoint[],
  now: number,
  zoom: number
) {
  if (points.length < 2) return;
  const maxAge = 680;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Pass 1: Soft outer crimson aura
  for (let i = 1; i < points.length; i += 1) {
    const p0 = points[i - 1];
    const p1 = points[i];
    const age = now - p1.createdAt;
    if (age > maxAge) continue;
    const life = Math.pow(1 - age / maxAge, 1.15);

    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.strokeStyle = `rgba(239, 68, 68, ${(life * 0.28).toFixed(3)})`;
    ctx.lineWidth = (4 + 9 * life) / zoom;
    ctx.stroke();
  }

  // Pass 2: Crisp luminous presentation core
  for (let i = 1; i < points.length; i += 1) {
    const p0 = points[i - 1];
    const p1 = points[i];
    const age = now - p1.createdAt;
    if (age > maxAge) continue;
    const life = Math.pow(1 - age / maxAge, 1.1);

    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.strokeStyle = `rgba(248, 113, 113, ${(life * 0.95).toFixed(3)})`;
    ctx.lineWidth = (1.6 + 3.2 * life) / zoom;
    ctx.stroke();
  }

  const head = points[points.length - 1];
  const headAge = now - head.createdAt;
  if (headAge < maxAge) {
    const life = 1 - headAge / maxAge;
    ctx.beginPath();
    ctx.arc(head.x, head.y, (8.5 * life) / zoom, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(239, 68, 68, ${(life * 0.28).toFixed(3)})`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(head.x, head.y, (4.2 * life) / zoom, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(239, 68, 68, ${life.toFixed(3)})`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(head.x, head.y, (1.8 * life) / zoom, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${(life * 0.92).toFixed(3)})`;
    ctx.fill();
  }

  ctx.restore();
}
