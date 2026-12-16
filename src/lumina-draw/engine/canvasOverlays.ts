import { GRID_SIZE } from '../constants/defaults';
import { getEffectiveGroupId, getGroupMembers } from '../geometry/align';
import { getElementBounds, getSelectionBounds, getSelectionHandles, rotatePoint } from '../geometry/math';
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
  if (gridEnabled && gridStyle === 'blueprint') {
    ctx.fillStyle = isDark ? '#0d1424' : '#f1f6fd';
  } else {
    ctx.fillStyle = isDark ? '#10131a' : '#f8fafc';
  }
  ctx.fillRect(0, 0, width, height);

  if (!gridEnabled) return;

  const step = GRID_SIZE;
  if (step * camera.zoom < 8) return;

  const leftScene = -camera.x / camera.zoom;
  const topScene = -camera.y / camera.zoom;
  const rightScene = leftScene + width / camera.zoom;
  const bottomScene = topScene + height / camera.zoom;

  const startX = Math.floor(leftScene / step) * step;
  const startY = Math.floor(topScene / step) * step;

  ctx.save();
  if (gridStyle === 'dots') {
    ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.2)' : 'rgba(100, 116, 139, 0.25)';
    const dotRadius = camera.zoom < 0.7 ? 0.9 : 1.15;
    for (let gx = startX; gx <= rightScene; gx += step) {
      const sx = Math.round(gx * camera.zoom + camera.x);
      for (let gy = startY; gy <= bottomScene; gy += step) {
        const sy = Math.round(gy * camera.zoom + camera.y);
        ctx.fillRect(sx - dotRadius * 0.5, sy - dotRadius * 0.5, dotRadius * 1.4, dotRadius * 1.4);
      }
    }
  } else if (gridStyle === 'blueprint') {
    const majorEvery = step * 5;
    const minorColor = isDark ? 'rgba(56, 189, 248, 0.08)' : 'rgba(37, 99, 235, 0.065)';
    const majorColor = isDark ? 'rgba(96, 165, 250, 0.19)' : 'rgba(37, 99, 235, 0.145)';
    ctx.lineWidth = 1;

    for (let gx = startX; gx <= rightScene; gx += step) {
      const sx = Math.round(gx * camera.zoom + camera.x) + 0.5;
      ctx.strokeStyle = Math.abs(gx % majorEvery) < 1e-4 ? majorColor : minorColor;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.stroke();
    }
    for (let gy = startY; gy <= bottomScene; gy += step) {
      const sy = Math.round(gy * camera.zoom + camera.y) + 0.5;
      ctx.strokeStyle = Math.abs(gy % majorEvery) < 1e-4 ? majorColor : minorColor;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 23, 42, 0.055)';
    ctx.lineWidth = 1;

    for (let gx = startX; gx <= rightScene; gx += step) {
      const sx = Math.round(gx * camera.zoom + camera.x) + 0.5;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.stroke();
    }
    for (let gy = startY; gy <= bottomScene; gy += step) {
      const sy = Math.round(gy * camera.zoom + camera.y) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
      ctx.stroke();
    }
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
  const tick = 4 / zoom;

  for (const g of guides) {
    const isSpacing = g.kind === 'spacing';
    ctx.strokeStyle = isSpacing ? '#0ea5e9' : '#ef4444';
    ctx.lineWidth = (isSpacing ? 1.25 : 1.15) / zoom;
    ctx.setLineDash(isSpacing ? [] : [4 / zoom, 3 / zoom]);

    ctx.beginPath();
    if (g.orientation === 'vertical') {
      ctx.moveTo(g.pos, g.start);
      ctx.lineTo(g.pos, g.end);
      ctx.moveTo(g.pos - tick, g.start);
      ctx.lineTo(g.pos + tick, g.start);
      ctx.moveTo(g.pos - tick, g.end);
      ctx.lineTo(g.pos + tick, g.end);
    } else {
      ctx.moveTo(g.start, g.pos);
      ctx.lineTo(g.end, g.pos);
      ctx.moveTo(g.start, g.pos - tick);
      ctx.lineTo(g.start, g.pos + tick);
      ctx.moveTo(g.end, g.pos - tick);
      ctx.lineTo(g.end, g.pos + tick);
    }
    ctx.stroke();

    if (isSpacing && g.label) {
      const mx = g.orientation === 'horizontal' ? (g.start + g.end) / 2 : g.pos;
      const my = g.orientation === 'vertical' ? (g.start + g.end) / 2 : g.pos;
      ctx.save();
      ctx.setLineDash([]);
      ctx.font = `600 ${10 / zoom}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const m = ctx.measureText(g.label);
      const pw = m.width + 8 / zoom;
      const ph = 14 / zoom;
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(mx - pw / 2, my - ph / 2, pw, ph, 3 / zoom);
      } else {
        ctx.rect(mx - pw / 2, my - ph / 2, pw, ph);
      }
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(g.label, mx, my);
      ctx.restore();
    }
  }
  ctx.restore();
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
  const groupMembers = effGroup ? getGroupMembers(allElements, effGroup) : [];
  const b =
    groupMembers.length > 1
      ? getSelectionBounds(groupMembers)
      : getElementBounds(hoveredElement);
  if (!b) return;

  const singleAngle = groupMembers.length > 1 ? 0 : hoveredElement.angle;
  const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const pad = 4 / zoom;

  ctx.save();
  if (singleAngle) {
    ctx.translate(center.x, center.y);
    ctx.rotate(singleAngle);
    ctx.translate(-center.x, -center.y);
  }
  ctx.strokeStyle = effGroup
    ? isDark
      ? 'rgba(167, 139, 250, 0.65)'
      : 'rgba(124, 58, 237, 0.55)'
    : isDark
      ? 'rgba(96, 165, 250, 0.55)'
      : 'rgba(37, 99, 235, 0.5)';
  ctx.lineWidth = 1.25 / zoom;
  ctx.setLineDash([4 / zoom, 3 / zoom]);
  ctx.strokeRect(b.x - pad, b.y - pad, b.width + pad * 2, b.height + pad * 2);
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

  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.94)' : 'rgba(15, 23, 42, 0.9)';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(rx, ry, w, h, 4 / zoom);
  } else {
    ctx.rect(rx, ry, w, h);
  }
  ctx.fill();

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
  groupNames?: Record<string, string>
) {
  renderAlignmentGuides(ctx, alignmentGuides, zoom);

  // Subtle dashed boundary showing the active drilled-in group context
  if (editingGroupId && allElements.length > 0) {
    const members = getGroupMembers(allElements, editingGroupId);
    const gBounds = getSelectionBounds(members);
    if (gBounds) {
      const gPad = 12 / zoom;
      ctx.save();
      ctx.strokeStyle = isDark ? 'rgba(167, 139, 250, 0.55)' : 'rgba(124, 58, 237, 0.45)';
      ctx.fillStyle = isDark ? 'rgba(139, 92, 246, 0.04)' : 'rgba(124, 58, 237, 0.03)';
      ctx.lineWidth = 1.25 / zoom;
      ctx.setLineDash([6 / zoom, 4 / zoom]);
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(
          gBounds.x - gPad,
          gBounds.y - gPad,
          gBounds.width + gPad * 2,
          gBounds.height + gPad * 2,
          6 / zoom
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
      ctx.font = `600 ${10 / zoom}px Inter, system-ui, sans-serif`;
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

  if (hoveredElement) {
    renderHoverHighlight(ctx, hoveredElement, allElements, editingGroupId, zoom, isDark);
  }

  const anyLocked = selectedElements.some((el) => el.isLocked);
  const accent = anyLocked ? (isDark ? '#94a3b8' : '#64748b') : isDark ? '#60a5fa' : '#2563eb';
  const groupAccent = isDark ? '#a78bfa' : '#7c3aed';
  const fillBg = isDark ? '#16181f' : '#ffffff';

  if (snapBindTarget) {
    const b = getElementBounds(snapBindTarget);
    const pad = 6 / zoom;
    const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    ctx.save();
    if (snapBindTarget.angle) {
      ctx.translate(center.x, center.y);
      ctx.rotate(snapBindTarget.angle);
      ctx.translate(-center.x, -center.y);
    }
    ctx.strokeStyle = isDark ? '#60a5fa' : '#2563eb';
    ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.12)' : 'rgba(37, 99, 235, 0.09)';
    ctx.lineWidth = 2 / zoom;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(b.x - pad, b.y - pad, b.width + pad * 2, b.height + pad * 2, 6 / zoom);
    } else {
      ctx.rect(b.x - pad, b.y - pad, b.width + pad * 2, b.height + pad * 2);
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if (snapBindPoint) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(snapBindPoint.x, snapBindPoint.y, 5.5 / zoom, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? '#60a5fa' : '#2563eb';
    ctx.fill();
    ctx.lineWidth = 2 / zoom;
    ctx.strokeStyle = fillBg;
    ctx.stroke();
    ctx.restore();
  }

  if (marqueeBox) {
    ctx.save();
    ctx.fillStyle = isDark ? 'rgba(96, 165, 250, 0.14)' : 'rgba(37, 99, 235, 0.09)';
    ctx.strokeStyle = isDark ? '#60a5fa' : '#2563eb';
    ctx.lineWidth = 1.2 / zoom;
    ctx.fillRect(marqueeBox.x, marqueeBox.y, marqueeBox.width, marqueeBox.height);
    ctx.strokeRect(marqueeBox.x, marqueeBox.y, marqueeBox.width, marqueeBox.height);
    ctx.restore();
  }

  if (selectedElements.length > 0) {
    const single = selectedElements.length === 1 ? selectedElements[0] : null;
    const bounds = single ? getElementBounds(single) : getSelectionBounds(selectedElements);

    // Clean per-item faint outlines + distinct per-group dashed boundaries when multi-selected
    if (selectedElements.length > 1) {
      ctx.save();
      for (const el of selectedElements) {
        const eb = getElementBounds(el);
        const ec = { x: eb.x + eb.width / 2, y: eb.y + eb.height / 2 };
        ctx.save();
        if (el.angle) {
          ctx.translate(ec.x, ec.y);
          ctx.rotate(el.angle);
          ctx.translate(-ec.x, -ec.y);
        }
        ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.34)' : 'rgba(37, 99, 235, 0.28)';
        ctx.lineWidth = 0.9 / zoom;
        ctx.strokeRect(eb.x - 2 / zoom, eb.y - 2 / zoom, eb.width + 4 / zoom, eb.height + 4 / zoom);
        ctx.restore();
      }

      // Draw distinct dashed violet frames for each effective group in the selection
      const groupedBuckets = new Map<string, DrawElement[]>();
      for (const el of selectedElements) {
        const effG = getEffectiveGroupId(el, editingGroupId);
        if (!effG) continue;
        const arr = groupedBuckets.get(effG) ?? [];
        arr.push(el);
        groupedBuckets.set(effG, arr);
      }
      for (const [gid, members] of groupedBuckets.entries()) {
        if (members.length < 2) continue;
        const gb = getSelectionBounds(members);
        if (!gb) continue;
        const gPad = 4 / zoom;
        ctx.strokeStyle = groupAccent;
        ctx.lineWidth = 1.15 / zoom;
        ctx.setLineDash([4 / zoom, 3 / zoom]);
        ctx.strokeRect(gb.x - gPad, gb.y - gPad, gb.width + gPad * 2, gb.height + gPad * 2);
        ctx.setLineDash([]);

        // Show subtle group label badge on top-left when only that group is selected
        if (groupedBuckets.size === 1 && members.length === selectedElements.length) {
          const gLabel = groupNames?.[gid] || 'Group';
          ctx.font = `600 ${9.5 / zoom}px Inter, system-ui, sans-serif`;
          const m = ctx.measureText(gLabel);
          const tw = m.width + 8 / zoom;
          const th = 14 / zoom;
          const tx = gb.x - gPad;
          const ty = gb.y - gPad - th - 5 / zoom;
          ctx.fillStyle = isDark ? 'rgba(109, 40, 217, 0.88)' : 'rgba(124, 58, 237, 0.88)';
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(tx, ty, tw, th, 3 / zoom);
          } else {
            ctx.rect(tx, ty, tw, th);
          }
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'left';
          ctx.fillText(gLabel, tx + 4 / zoom, ty + th / 2);
        }
      }
      ctx.restore();
    }

    if (bounds) {
      const isSingleConnector =
        single &&
        (single.type === 'arrow' || single.type === 'line') &&
        (single.points?.length ?? 0) >= 2;
      const angle = single ? single.angle : 0;
      const handles = anyLocked
        ? []
        : getSelectionHandles(bounds, zoom, angle, isSingleConnector ? single : null);

      ctx.save();

      if (!isSingleConnector) {
        const pad = 6 / zoom;
        const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };

        ctx.save();
        if (angle) {
          ctx.translate(center.x, center.y);
          ctx.rotate(angle);
          ctx.translate(-center.x, -center.y);
        }

        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.25 / zoom;
        ctx.setLineDash(selectedElements.length > 1 || anyLocked ? [5 / zoom, 4 / zoom] : []);
        ctx.strokeRect(
          bounds.x - pad,
          bounds.y - pad,
          bounds.width + pad * 2,
          bounds.height + pad * 2
        );
        ctx.setLineDash([]);

        if (!anyLocked && single) {
          const topMid = { x: bounds.x + bounds.width / 2, y: bounds.y - pad };
          const rotPos = { x: topMid.x, y: topMid.y - 24 / zoom };
          ctx.beginPath();
          ctx.moveTo(topMid.x, topMid.y);
          ctx.lineTo(rotPos.x, rotPos.y);
          ctx.stroke();
        }
        ctx.restore();
      } else if (single && single.points && single.points.length >= 2) {
        ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.32)' : 'rgba(37, 99, 235, 0.28)';
        ctx.lineWidth = 1 / zoom;
        ctx.setLineDash([4 / zoom, 4 / zoom]);
        ctx.strokeRect(
          bounds.x - 4 / zoom,
          bounds.y - 4 / zoom,
          bounds.width + 8 / zoom,
          bounds.height + 8 / zoom
        );
        ctx.setLineDash([]);
      }

      const hs = 8 / zoom;
      for (const h of handles) {
        // Hide rotate handle on multi-selection so users don't get confused by non-functional rotation
        if (h.id === 'rotate' && !single) continue;
        if (h.id === 'rotate' || h.id === 'start' || h.id === 'end' || h.id === 'curve') {
          const isBoundEnd =
            single &&
            ((h.id === 'start' && Boolean(single.startBinding)) ||
              (h.id === 'end' && Boolean(single.endBinding)));
          ctx.beginPath();
          const radius = h.id === 'curve' ? hs * 0.48 : hs * 0.56;
          ctx.arc(h.x, h.y, radius, 0, Math.PI * 2);
          ctx.fillStyle =
            h.id === 'start' || h.id === 'end'
              ? isBoundEnd
                ? accent
                : fillBg
              : h.id === 'curve'
                ? '#f59e0b'
                : fillBg;
          ctx.fill();
          ctx.strokeStyle = h.id === 'curve' ? '#b45309' : accent;
          ctx.lineWidth = 1.5 / zoom;
          ctx.stroke();
        } else {
          const boxCenter = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
          const p = angle ? rotatePoint({ x: h.x, y: h.y }, boxCenter, -angle) : { x: h.x, y: h.y };
          ctx.save();
          if (angle) {
            ctx.translate(boxCenter.x, boxCenter.y);
            ctx.rotate(angle);
            ctx.translate(-boxCenter.x, -boxCenter.y);
          }
          ctx.beginPath();
          ctx.rect(p.x - hs / 2, p.y - hs / 2, hs, hs);
          ctx.fillStyle = fillBg;
          ctx.fill();
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.4 / zoom;
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.restore();
    }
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
  const maxAge = 650;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 1; i < points.length; i += 1) {
    const p0 = points[i - 1];
    const p1 = points[i];
    const age = now - p1.createdAt;
    if (age > maxAge) continue;
    const life = 1 - age / maxAge;

    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.strokeStyle = `rgba(239, 68, 68, ${life * 0.9})`;
    ctx.lineWidth = (2 + 4 * life) / zoom;
    ctx.stroke();
  }

  const head = points[points.length - 1];
  const headAge = now - head.createdAt;
  if (headAge < maxAge) {
    const life = 1 - headAge / maxAge;
    ctx.beginPath();
    ctx.arc(head.x, head.y, (4.5 * life) / zoom, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(248, 113, 113, ${life})`;
    ctx.fill();
  }

  ctx.restore();
}
