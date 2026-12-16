import { DEFAULT_STYLE, resolveBgForTheme, resolveStrokeForTheme } from '../constants/defaults';
import { getConnectorLabelCenter } from '../geometry/arrows';
import { getSelectionBounds, randomSeed, uid } from '../geometry/math';
import { measureTextBlock } from '../geometry/textMetrics';
import { renderDrawElement, wrapTextLines } from './roughRenderer';
import type { DrawElement, DrawScene, FontFamilyType, Point } from '../types/draw';

export function serializeScene(elements: DrawElement[], gridEnabled: boolean, snapToGrid: boolean): string {
  const payload: DrawScene = {
    type: 'lumina-draw',
    version: 1,
    elements,
    gridEnabled,
    snapToGrid,
  };
  return JSON.stringify(payload, null, 2);
}

function mapFontFromExcalidraw(family: unknown): FontFamilyType {
  if (family === 2 || family === 'sans') return 'sans';
  if (family === 3 || family === 'mono') return 'mono';
  return 'hand';
}

export function parseSceneJson(rawText: string): {
  elements: DrawElement[];
  gridEnabled?: boolean;
  snapToGrid?: boolean;
} {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const rawElements = Array.isArray(parsed?.elements) ? parsed.elements : null;
  if (!rawElements) {
    throw new Error('File does not contain a valid elements array.');
  }

  const supportedTypes = new Set([
    'rectangle',
    'diamond',
    'ellipse',
    'arrow',
    'line',
    'freedraw',
    'text',
    'image',
  ]);

  const elements: DrawElement[] = [];
  for (const item of rawElements) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (r.isDeleted === true) continue;
    const type = typeof r.type === 'string' ? r.type : '';
    if (!supportedTypes.has(type)) continue;

    const pointsRaw = Array.isArray(r.points) ? r.points : undefined;
    const points: Point[] | undefined = pointsRaw
      ?.map((pt) => {
        if (Array.isArray(pt) && pt.length >= 2) {
          return { x: Number(pt[0]) || 0, y: Number(pt[1]) || 0 };
        }
        if (pt && typeof pt === 'object' && 'x' in pt && 'y' in pt) {
          return { x: Number((pt as Point).x) || 0, y: Number((pt as Point).y) || 0 };
        }
        return null;
      })
      .filter((p): p is Point => p !== null);

    elements.push({
      id: typeof r.id === 'string' && r.id ? r.id : uid(),
      type: type as DrawElement['type'],
      x: Number(r.x) || 0,
      y: Number(r.y) || 0,
      width: Math.max(4, Number(r.width) || 40),
      height: Math.max(4, Number(r.height) || 40),
      angle: Number(r.angle) || 0,
      seed: Number(r.seed) || randomSeed(),
      strokeColor: typeof r.strokeColor === 'string' ? r.strokeColor : DEFAULT_STYLE.strokeColor,
      backgroundColor: typeof r.backgroundColor === 'string' ? r.backgroundColor : 'transparent',
      fillStyle: r.fillStyle === 'solid' || r.fillStyle === 'cross-hatch' ? r.fillStyle : 'hachure',
      strokeWidth: Number(r.strokeWidth) || 2,
      strokeStyle: r.strokeStyle === 'dashed' || r.strokeStyle === 'dotted' ? r.strokeStyle : 'solid',
      roughness: r.roughness === 0 || r.roughness === 2 ? r.roughness : 1,
      roundness: r.roundness === 'sharp' || r.roundness === null ? 'sharp' : 'round',
      opacity: typeof r.opacity === 'number' ? Math.max(10, Math.min(100, r.opacity)) : 100,
      points,
      pressures: Array.isArray(r.pressures) ? r.pressures.map(Number) : undefined,
      curvePoint:
        r.curvePoint && typeof r.curvePoint === 'object' ? (r.curvePoint as Point) : null,
      imageDataUrl: typeof r.imageDataUrl === 'string' ? r.imageDataUrl : undefined,
      naturalWidth: typeof r.naturalWidth === 'number' ? r.naturalWidth : undefined,
      naturalHeight: typeof r.naturalHeight === 'number' ? r.naturalHeight : undefined,
      text: typeof r.text === 'string' ? r.text : undefined,
      fontFamily: mapFontFromExcalidraw(r.fontFamily),
      fontSize: Number(r.fontSize) || 20,
      textAlign: r.textAlign === 'left' || r.textAlign === 'right' ? r.textAlign : 'center',
      startArrowhead: typeof r.startArrowhead === 'string' ? (r.startArrowhead as DrawElement['startArrowhead']) : 'none',
      endArrowhead:
        typeof r.endArrowhead === 'string'
          ? (r.endArrowhead as DrawElement['endArrowhead'])
          : type === 'arrow'
            ? 'arrow'
            : 'none',
      elbowed: Boolean(r.elbowed),
      startBinding:
        r.startBinding && typeof r.startBinding === 'object' ? (r.startBinding as DrawElement['startBinding']) : null,
      endBinding:
        r.endBinding && typeof r.endBinding === 'object' ? (r.endBinding as DrawElement['endBinding']) : null,
      groupIds: Array.isArray(r.groupIds) ? r.groupIds.map(String) : undefined,
      isLocked: Boolean(r.isLocked),
      updatedAt: Number(r.updatedAt) || Date.now(),
    });
  }

  return {
    elements,
    gridEnabled: typeof parsed.gridEnabled === 'boolean' ? parsed.gridEnabled : undefined,
    snapToGrid: typeof parsed.snapToGrid === 'boolean' ? parsed.snapToGrid : undefined,
  };
}

export function exportToPngBlob(elements: DrawElement[], isDark: boolean, includeBackground = true): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const bounds = getSelectionBounds(elements) ?? { x: 0, y: 0, width: 800, height: 500 };
    const pad = 28;
    const scale = 2;
    const width = Math.max(120, Math.ceil(bounds.width + pad * 2));
    const height = Math.max(120, Math.ceil(bounds.height + pad * 2));

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Canvas 2D context unavailable for PNG export.'));
      return;
    }

    ctx.scale(scale, scale);
    if (includeBackground) {
      ctx.fillStyle = isDark ? '#12151c' : '#fcfcfd';
      ctx.fillRect(0, 0, width, height);
    }

    ctx.translate(pad - bounds.x, pad - bounds.y);
    for (const el of elements) renderDrawElement(ctx, el, isDark);

    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Failed to encode PNG image.'));
      else resolve(blob);
    }, 'image/png');
  });
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportToSvgString(elements: DrawElement[], isDark: boolean, includeBackground = true): string {
  const bounds = getSelectionBounds(elements) ?? { x: 0, y: 0, width: 800, height: 500 };
  const pad = 28;
  const vx = bounds.x - pad;
  const vy = bounds.y - pad;
  const vw = Math.max(120, Math.ceil(bounds.width + pad * 2));
  const vh = Math.max(120, Math.ceil(bounds.height + pad * 2));

  const measureCtx = document.createElement('canvas').getContext('2d');
  const body: string[] = [];
  if (includeBackground) {
    body.push(`<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${isDark ? '#12151c' : '#fcfcfd'}" />`);
  }

  for (const el of elements) {
    const stroke = resolveStrokeForTheme(el.strokeColor, isDark);
    const fill = resolveBgForTheme(el.backgroundColor, isDark);
    const dashAttr =
      el.strokeStyle === 'dashed'
        ? ` stroke-dasharray="${Math.max(8, el.strokeWidth * 4)} ${Math.max(6, el.strokeWidth * 3)}"`
        : el.strokeStyle === 'dotted'
          ? ` stroke-dasharray="${Math.max(2, el.strokeWidth)} ${Math.max(5, el.strokeWidth * 2.4)}"`
          : '';
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const rot = el.angle ? ` transform="rotate(${((el.angle * 180) / Math.PI).toFixed(2)} ${cx} ${cy})"` : '';
    const op = ` opacity="${(el.opacity / 100).toFixed(2)}"`;

    if (el.type === 'image' && el.imageDataUrl) {
      body.push(
        `<g${op}${rot}><image x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" href="${escapeXml(el.imageDataUrl)}" preserveAspectRatio="none" />`
      );
    } else if (el.type === 'rectangle') {
      const rx = el.roundness === 'round' ? Math.min(20, Math.min(el.width, el.height) * 0.22) : 0;
      body.push(
        `<g${op}${rot}><rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rx}" fill="${fill === 'transparent' ? 'none' : fill}" stroke="${stroke}" stroke-width="${el.strokeWidth}"${dashAttr} />`
      );
    } else if (el.type === 'ellipse') {
      body.push(
        `<g${op}${rot}><ellipse cx="${cx}" cy="${cy}" rx="${el.width / 2}" ry="${el.height / 2}" fill="${fill === 'transparent' ? 'none' : fill}" stroke="${stroke}" stroke-width="${el.strokeWidth}"${dashAttr} />`
      );
    } else if (el.type === 'diamond') {
      const pts = `${cx},${el.y} ${el.x + el.width},${cy} ${cx},${el.y + el.height} ${el.x},${cy}`;
      body.push(
        `<g${op}${rot}><polygon points="${pts}" fill="${fill === 'transparent' ? 'none' : fill}" stroke="${stroke}" stroke-width="${el.strokeWidth}" stroke-linejoin="round"${dashAttr} />`
      );
    } else if ((el.type === 'line' || el.type === 'arrow' || el.type === 'freedraw') && el.points && el.points.length >= 2) {
      let d: string;
      const p0 = { x: el.x + el.points[0].x, y: el.y + el.points[0].y };
      const pLast = { x: el.x + el.points[el.points.length - 1].x, y: el.y + el.points[el.points.length - 1].y };
      let prevForHead = { x: el.x + el.points[el.points.length - 2].x, y: el.y + el.points[el.points.length - 2].y };

      if ((el.type === 'arrow' || el.type === 'line') && el.curvePoint && !el.elbowed) {
        const ctrl = { x: el.x + el.curvePoint.x, y: el.y + el.curvePoint.y };
        d = `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} Q ${ctrl.x.toFixed(1)} ${ctrl.y.toFixed(1)} ${pLast.x.toFixed(1)} ${pLast.y.toFixed(1)}`;
        prevForHead = ctrl;
      } else {
        d = el.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${(el.x + p.x).toFixed(1)} ${(el.y + p.y).toFixed(1)}`).join(' ');
      }

      body.push(`<g${op}${rot}><path d="${d}" fill="none" stroke="${stroke}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`);
      if (el.type === 'arrow') {
        const ang = Math.atan2(pLast.y - prevForHead.y, pLast.x - prevForHead.x);
        const sz = Math.max(11, el.strokeWidth * 4.2);
        const p1x = pLast.x - sz * Math.cos(ang - Math.PI / 6);
        const p1y = pLast.y - sz * Math.sin(ang - Math.PI / 6);
        const p2x = pLast.x - sz * Math.cos(ang + Math.PI / 6);
        const p2y = pLast.y - sz * Math.sin(ang + Math.PI / 6);
        body.push(
          `<path d="M ${p1x.toFixed(1)} ${p1y.toFixed(1)} L ${pLast.x.toFixed(1)} ${pLast.y.toFixed(1)} L ${p2x.toFixed(1)} ${p2y.toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`
        );
      }
    } else {
      body.push(`<g${op}${rot}>`);
    }

    if (el.text) {
      const ff = el.fontFamily === 'mono' ? 'JetBrains Mono, monospace' : el.fontFamily === 'sans' ? 'Plus Jakarta Sans, sans-serif' : 'Comic Sans MS, cursive, sans-serif';
      if (el.type === 'arrow' || el.type === 'line') {
        const mid = getConnectorLabelCenter(el);
        const fSize = Math.min(el.fontSize, 20);
        const measured = measureTextBlock(el.text, el.fontFamily, fSize, 220);
        const bgHex = isDark ? '#12151c' : '#fcfcfd';
        const boxW = measured.width + 14;
        const boxH = measured.height + 6;
        body.push(`<rect x="${(mid.x - boxW / 2).toFixed(1)}" y="${(mid.y - boxH / 2).toFixed(1)}" width="${boxW.toFixed(1)}" height="${boxH.toFixed(1)}" rx="6" fill="${bgHex}" fill-opacity="0.94" />`);
        const startY = mid.y - measured.height / 2 + fSize * 0.85;
        measured.lines.forEach((ln, idx) => {
          body.push(`<text x="${mid.x.toFixed(1)}" y="${(startY + idx * measured.lineHeight).toFixed(1)}" fill="${stroke}" font-size="${fSize}" font-family="${ff}" text-anchor="middle">${escapeXml(ln)}</text>`);
        });
      } else {
        const isShape = el.type !== 'text';
        const fSize = isShape ? Math.min(el.fontSize, 22) : el.fontSize;
        const lh = fSize * 1.28;
        let lines = el.text.split('\n');
        if (measureCtx && isShape) {
          measureCtx.font = `500 ${fSize}px sans-serif`;
          lines = wrapTextLines(measureCtx, el.text, Math.max(24, el.width - 20));
        }
        const totalH = lines.length * lh;
        const startY = (isShape ? el.y + (el.height - totalH) / 2 : el.y) + fSize * 0.85;
        const tx = isShape ? cx : el.textAlign === 'center' ? cx : el.textAlign === 'right' ? el.x + el.width : el.x;
        const anchor = isShape || el.textAlign === 'center' ? 'middle' : el.textAlign === 'right' ? 'end' : 'start';
        lines.forEach((ln, idx) => {
          body.push(`<text x="${tx.toFixed(1)}" y="${(startY + idx * lh).toFixed(1)}" fill="${stroke}" font-size="${fSize}" font-family="${ff}" text-anchor="${anchor}">${escapeXml(ln)}</text>`);
        });
      }
    }
    body.push('</g>');
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}">\n${body.join('\n')}\n</svg>`;
}

/** Generate clean structured Mermaid + node inventory for sending a whiteboard to Chat. */
export function buildDiagramChatSummary(elements: DrawElement[], boardName: string): string {
  const nodes = elements.filter(
    (e) => e.type === 'rectangle' || e.type === 'diamond' || e.type === 'ellipse' || e.type === 'text'
  );
  const arrows = elements.filter((e) => e.type === 'arrow' || e.type === 'line');
  const idToAlias = new Map<string, string>();
  const nodeLines: string[] = [];

  nodes.forEach((node, idx) => {
    const alias = `N${idx + 1}`;
    idToAlias.set(node.id, alias);
    const label = (node.text || `${node.type} ${idx + 1}`).replace(/[\r\n]+/g, ' ').replace(/"/g, "'").trim();
    if (node.type === 'diamond') nodeLines.push(`  ${alias}{"${label}"}`);
    else if (node.type === 'ellipse') nodeLines.push(`  ${alias}(("${label}"))`);
    else nodeLines.push(`  ${alias}["${label}"]`);
  });

  const edgeLines: string[] = [];
  arrows.forEach((conn) => {
    const src = conn.startBinding?.elementId ? idToAlias.get(conn.startBinding.elementId) : undefined;
    const dst = conn.endBinding?.elementId ? idToAlias.get(conn.endBinding.elementId) : undefined;
    if (src && dst) {
      const edgeText = conn.text?.replace(/[\r\n]+/g, ' ').replace(/"/g, "'").trim();
      const op = conn.type === 'arrow' ? '-->' : '---';
      edgeLines.push(edgeText ? `  ${src} ${op}|"${edgeText}"| ${dst}` : `  ${src} ${op} ${dst}`);
    }
  });

  const stats = `Board "${boardName}" (${elements.length} elements: ${nodes.length} nodes/labels, ${arrows.length} connectors, ${elements.filter((e) => e.type === 'freedraw').length} freehand strokes, ${elements.filter((e) => e.type === 'image').length} images)`;
  if (nodeLines.length > 0) {
    return `${stats}\n\n\`\`\`mermaid\nflowchart LR\n${nodeLines.join('\n')}${edgeLines.length ? `\n${edgeLines.join('\n')}` : ''}\n\`\`\``;
  }
  return stats;
}

export function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
