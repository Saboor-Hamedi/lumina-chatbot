import {
  DEFAULT_STYLE,
  RESEARCH_CARD_META,
  resolveBgForTheme,
  resolveLabelColorForFill,
  resolveStrokeForTheme,
} from '../constants/defaults';
import { buildArchIconSvgMarkup, getArchIconPreset } from '../constants/archIcons';
import { getConnectorLabelCenter } from '../geometry/arrows';
import { getSelectionBounds, randomSeed, uid } from '../geometry/math';
import { measureTextBlock } from '../geometry/textMetrics';
import { buildInkRibbonOutline } from './inkSmoothing';
import { renderDrawElement, wrapTextLines } from './roughRenderer';
import type {
  ArchitectureIconId,
  ArrowheadType,
  AskLuminaMode,
  DrawElement,
  DrawScene,
  FontFamilyType,
  GridStyleMode,
  Point,
  ResearchCardKind,
} from '../types/draw';

export function serializeScene(
  elements: DrawElement[],
  gridEnabled: boolean,
  snapToGrid: boolean,
  gridStyle: GridStyleMode = 'dots',
  groupNames?: Record<string, string>
): string {
  const payload: DrawScene = {
    type: 'lumina-draw',
    version: 2,
    elements,
    groupNames: groupNames && Object.keys(groupNames).length > 0 ? groupNames : undefined,
    gridEnabled,
    snapToGrid,
    gridStyle,
  };
  return JSON.stringify(payload, null, 2);
}

function mapFontFromExcalidraw(family: unknown): FontFamilyType {
  if (family === 2 || family === 6 || family === 'sans') return 'sans';
  if (family === 3 || family === 7 || family === 'mono') return 'mono';
  if (family === 'hand' || family === 1 || family === 5) return 'hand';
  return 'sans';
}

function mapArrowheadFromExcalidraw(head: unknown, fallback: DrawElement['endArrowhead'] = 'none'): DrawElement['endArrowhead'] {
  if (head === null || head === undefined || head === 'none') return fallback;
  if (head === 'triangle' || head === 'triangle_outline') return 'triangle';
  if (head === 'dot' || head === 'circle' || head === 'circle_outline' || head === 'bar') return 'dot';
  if (typeof head === 'string') return 'arrow';
  return fallback;
}

const VALID_CARD_KINDS = new Set<ResearchCardKind>(['paper', 'claim', 'query', 'metric', 'code']);

export function parseSceneJson(rawText: string): {
  elements: DrawElement[];
  groupNames?: Record<string, string>;
  gridEnabled?: boolean;
  snapToGrid?: boolean;
  gridStyle?: GridStyleMode;
  sourceFormat?: 'lumina' | 'excalidraw';
} {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const rawElements = Array.isArray(parsed?.elements) ? parsed.elements : null;
  if (!rawElements) {
    throw new Error('File does not contain a valid elements array.');
  }

  const isExcalidraw = parsed.type === 'excalidraw';
  const rawFiles =
    parsed.files && typeof parsed.files === 'object' && !Array.isArray(parsed.files)
      ? (parsed.files as Record<string, { dataURL?: string }>)
      : {};

  // Excalidraw stores shape/arrow labels as separate text elements referencing `containerId`.
  // Merge them cleanly into their parent elements so moved shapes keep their labels attached.
  const boundTextByContainer = new Map<
    string,
    { text: string; fontFamily: FontFamilyType; fontSize: number; textAlign: DrawElement['textAlign'] }
  >();
  const consumedBoundTextIds = new Set<string>();
  const rawIdSet = new Set<string>();
  for (const item of rawElements) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (r.isDeleted === true) continue;
    if (typeof r.id === 'string' && r.id) rawIdSet.add(r.id);
  }
  for (const item of rawElements) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (r.isDeleted === true) continue;
    if (
      r.type === 'text' &&
      typeof r.containerId === 'string' &&
      r.containerId &&
      rawIdSet.has(r.containerId)
    ) {
      const txt = typeof r.originalText === 'string' ? r.originalText : typeof r.text === 'string' ? r.text : '';
      boundTextByContainer.set(r.containerId, {
        text: txt,
        fontFamily: mapFontFromExcalidraw(r.fontFamily),
        fontSize: Number(r.fontSize) || 18,
        textAlign: r.textAlign === 'left' || r.textAlign === 'right' ? r.textAlign : 'center',
      });
      if (typeof r.id === 'string') consumedBoundTextIds.add(r.id);
    }
  }

  const supportedTypes = new Set([
    'rectangle',
    'diamond',
    'ellipse',
    'triangle',
    'cylinder',
    'parallelogram',
    'pill',
    'cloud',
    'callout',
    'table',
    'frame',
    'sticky',
    'card',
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
    if (typeof r.id === 'string' && consumedBoundTextIds.has(r.id)) continue;

    const rawType = typeof r.type === 'string' ? r.type : '';
    const type = rawType === 'magicframe' ? 'frame' : rawType;
    if (!supportedTypes.has(type)) continue;

    const id = typeof r.id === 'string' && r.id ? r.id : uid();
    const pointsRaw = Array.isArray(r.points) ? r.points : undefined;
    let points: Point[] | undefined = pointsRaw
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

    const waypointsRaw = Array.isArray(r.waypoints) ? r.waypoints : undefined;
    const waypoints: Point[] | undefined = waypointsRaw
      ?.map((pt) => {
        if (pt && typeof pt === 'object' && 'x' in pt && 'y' in pt) {
          return { x: Number((pt as Point).x) || 0, y: Number((pt as Point).y) || 0 };
        }
        return null;
      })
      .filter((p): p is Point => p !== null);

    let curvePoint: Point | null =
      r.curvePoint && typeof r.curvePoint === 'object' ? (r.curvePoint as Point) : null;

    // Convert Excalidraw 3-point curved arrow/line into a smooth quadratic curvePoint
    const isElbowed = Boolean(r.elbowed);
    if (
      (type === 'arrow' || type === 'line') &&
      !isElbowed &&
      !curvePoint &&
      (!waypoints || waypoints.length === 0) &&
      points &&
      points.length === 3
    ) {
      const [p0, pMid, p2] = points;
      const chordMidX = (p0.x + p2.x) / 2;
      const chordMidY = (p0.y + p2.y) / 2;
      if (Math.hypot(pMid.x - chordMidX, pMid.y - chordMidY) > 4) {
        curvePoint = {
          x: 2 * pMid.x - chordMidX,
          y: 2 * pMid.y - chordMidY,
        };
        points = [p0, p2];
      }
    }

    const rawFill = r.fillStyle;
    const fillStyle: DrawElement['fillStyle'] =
      rawFill === 'solid' || rawFill === 'cross-hatch' || rawFill === 'hachure' || rawFill === 'tint'
        ? rawFill
        : rawFill === 'zigzag'
          ? 'hachure'
          : isExcalidraw
            ? 'hachure'
            : 'tint';

    const boundText = boundTextByContainer.get(id);
    const resolvedText =
      typeof r.text === 'string'
        ? r.text
        : boundText?.text ??
          (type === 'frame' && typeof r.name === 'string' ? r.name : undefined);

    const fileId = typeof r.fileId === 'string' ? r.fileId : '';
    const imageDataUrl =
      typeof r.imageDataUrl === 'string'
        ? r.imageDataUrl
        : fileId && typeof rawFiles[fileId]?.dataURL === 'string'
          ? rawFiles[fileId].dataURL
          : undefined;

    const rawStartBinding =
      r.startBinding && typeof r.startBinding === 'object'
        ? (r.startBinding as Record<string, unknown>)
        : null;
    const rawEndBinding =
      r.endBinding && typeof r.endBinding === 'object'
        ? (r.endBinding as Record<string, unknown>)
        : null;

    const startBinding =
      rawStartBinding && typeof rawStartBinding.elementId === 'string'
        ? {
            elementId: rawStartBinding.elementId,
            focus: Number(rawStartBinding.focus) || 0,
            gap: Math.max(2, Number(rawStartBinding.gap) || 6),
          }
        : null;
    const endBinding =
      rawEndBinding && typeof rawEndBinding.elementId === 'string'
        ? {
            elementId: rawEndBinding.elementId,
            focus: Number(rawEndBinding.focus) || 0,
            gap: Math.max(2, Number(rawEndBinding.gap) || 6),
          }
        : null;

    elements.push({
      id,
      type: type as DrawElement['type'],
      name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : undefined,
      x: Number(r.x) || 0,
      y: Number(r.y) || 0,
      width: Math.max(4, Math.abs(Number(r.width) || 40)),
      height: Math.max(4, Math.abs(Number(r.height) || 40)),
      angle: Number(r.angle) || 0,
      seed: Number(r.seed) || randomSeed(),
      strokeColor: typeof r.strokeColor === 'string' ? r.strokeColor : DEFAULT_STYLE.strokeColor,
      backgroundColor: typeof r.backgroundColor === 'string' ? r.backgroundColor : 'transparent',
      fillStyle,
      strokeWidth: Number(r.strokeWidth) || 2,
      strokeStyle: r.strokeStyle === 'dashed' || r.strokeStyle === 'dotted' ? r.strokeStyle : 'solid',
      roughness: r.roughness === 0 || r.roughness === 1 || r.roughness === 2 ? r.roughness : 0,
      roundness: r.roundness === 'sharp' || r.roundness === null ? 'sharp' : 'round',
      opacity: typeof r.opacity === 'number' ? Math.max(10, Math.min(100, r.opacity)) : 100,
      points,
      waypoints: waypoints && waypoints.length > 0 ? waypoints : undefined,
      pressures: Array.isArray(r.pressures) ? r.pressures.map(Number) : undefined,
      curvePoint,
      iconName:
        typeof r.iconName === 'string' && getArchIconPreset(r.iconName as ArchitectureIconId)
          ? (r.iconName as ArchitectureIconId)
          : undefined,
      imageDataUrl,
      naturalWidth: typeof r.naturalWidth === 'number' ? r.naturalWidth : undefined,
      naturalHeight: typeof r.naturalHeight === 'number' ? r.naturalHeight : undefined,
      text: resolvedText,
      tableRows: typeof r.tableRows === 'number' ? Math.max(1, Math.min(20, Math.round(r.tableRows))) : undefined,
      tableCols: typeof r.tableCols === 'number' ? Math.max(1, Math.min(12, Math.round(r.tableCols))) : undefined,
      tableHeader: typeof r.tableHeader === 'boolean' ? r.tableHeader : undefined,
      tableData: Array.isArray(r.tableData)
        ? (r.tableData as unknown[]).map((row) =>
            Array.isArray(row) ? row.map((cell) => (typeof cell === 'string' ? cell : String(cell ?? ''))) : []
          )
        : undefined,
      cardTitle: typeof r.cardTitle === 'string' ? r.cardTitle : undefined,
      cardKind:
        typeof r.cardKind === 'string' && VALID_CARD_KINDS.has(r.cardKind as ResearchCardKind)
          ? (r.cardKind as ResearchCardKind)
          : undefined,
      cardSource: typeof r.cardSource === 'string' ? r.cardSource : undefined,
      cardRefId: typeof r.cardRefId === 'string' ? r.cardRefId : undefined,
      fontFamily: boundText ? boundText.fontFamily : mapFontFromExcalidraw(r.fontFamily),
      fontSize: boundText ? boundText.fontSize : Number(r.fontSize) || 18,
      textAlign: boundText
        ? boundText.textAlign
        : r.textAlign === 'left' || r.textAlign === 'right'
          ? r.textAlign
          : 'center',
      startArrowhead: mapArrowheadFromExcalidraw(r.startArrowhead, 'none'),
      endArrowhead: mapArrowheadFromExcalidraw(r.endArrowhead, type === 'arrow' ? 'arrow' : 'none'),
      elbowed: isElbowed,
      startBinding,
      endBinding,
      groupIds: Array.isArray(r.groupIds) ? r.groupIds.map(String) : undefined,
      isLocked: Boolean(r.isLocked || r.locked),
      isHidden: Boolean(r.isHidden),
      updatedAt: Number(r.updatedAt) || Date.now(),
    });
  }

  const gs = parsed.gridStyle;
  const rawGroupNames =
    parsed.groupNames && typeof parsed.groupNames === 'object' && !Array.isArray(parsed.groupNames)
      ? Object.fromEntries(
          Object.entries(parsed.groupNames as Record<string, unknown>)
            .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
            .map(([k, v]) => [k, (v as string).trim()])
        )
      : undefined;
  return {
    elements,
    groupNames: rawGroupNames,
    gridEnabled: typeof parsed.gridEnabled === 'boolean' ? parsed.gridEnabled : undefined,
    snapToGrid: typeof parsed.snapToGrid === 'boolean' ? parsed.snapToGrid : undefined,
    gridStyle: gs === 'dots' || gs === 'lines' ? gs : gs === 'blueprint' ? 'lines' : undefined,
    sourceFormat: isExcalidraw ? 'excalidraw' : 'lumina',
  };
}

/** Export Lumina elements into standard `.excalidraw` JSON for 2-way Excalidraw compatibility. */
export function serializeExcalidrawScene(elements: DrawElement[]): string {
  const outElements: Record<string, unknown>[] = [];
  const files: Record<string, unknown> = {};

  for (const el of elements) {
    if (el.isHidden) continue;
    const exType =
      el.type === 'sticky' ||
      el.type === 'card' ||
      el.type === 'table' ||
      el.type === 'triangle' ||
      el.type === 'cylinder' ||
      el.type === 'parallelogram' ||
      el.type === 'pill' ||
      el.type === 'cloud' ||
      el.type === 'callout'
        ? 'rectangle'
        : el.type;

    const boundTextId =
      el.text && (exType === 'rectangle' || exType === 'diamond' || exType === 'ellipse' || exType === 'arrow' || exType === 'line')
        ? `${el.id}_txt`
        : null;

    let fileId: string | undefined;
    if (el.type === 'image' && el.imageDataUrl) {
      fileId = `file_${el.id}`;
      files[fileId] = {
        id: fileId,
        dataURL: el.imageDataUrl,
        mimeType: el.imageDataUrl.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png',
        created: el.updatedAt || Date.now(),
      };
    }

    const base: Record<string, unknown> = {
      id: el.id,
      type: exType,
      x: el.x,
      y: el.y,
      width: el.width,
      height: el.height,
      angle: el.angle,
      strokeColor: el.strokeColor,
      backgroundColor: el.backgroundColor,
      fillStyle: el.fillStyle === 'tint' ? 'solid' : el.fillStyle,
      strokeWidth: el.strokeWidth,
      strokeStyle: el.strokeStyle,
      roughness: el.roughness,
      opacity: el.opacity,
      groupIds: el.groupIds ?? [],
      roundness: el.roundness === 'sharp' ? null : { type: 3 },
      seed: el.seed,
      version: 1,
      versionNonce: el.seed,
      isDeleted: false,
      boundElements: boundTextId ? [{ id: boundTextId, type: 'text' }] : null,
      updated: el.updatedAt || Date.now(),
      locked: Boolean(el.isLocked),
    };

    if (exType === 'frame') {
      base.name = el.text || el.name || 'Section Frame';
    }
    if (fileId) {
      base.fileId = fileId;
    }
    if ((exType === 'arrow' || exType === 'line' || exType === 'freedraw') && el.points) {
      if ((exType === 'arrow' || exType === 'line') && el.curvePoint && !el.elbowed && el.points.length >= 2) {
        const p0 = el.points[0];
        const p1 = el.points[el.points.length - 1];
        const midX = 0.25 * p0.x + 0.5 * el.curvePoint.x + 0.25 * p1.x;
        const midY = 0.25 * p0.y + 0.5 * el.curvePoint.y + 0.25 * p1.y;
        base.points = [
          [p0.x, p0.y],
          [midX, midY],
          [p1.x, p1.y],
        ];
      } else {
        base.points = el.points.map((p) => [p.x, p.y]);
      }
      base.startArrowhead = el.startArrowhead === 'none' ? null : el.startArrowhead ?? null;
      base.endArrowhead = el.endArrowhead === 'none' ? null : el.endArrowhead ?? (exType === 'arrow' ? 'arrow' : null);
      base.startBinding = el.startBinding ?? null;
      base.endBinding = el.endBinding ?? null;
      base.elbowed = Boolean(el.elbowed);
    }
    if (exType === 'text') {
      base.text = el.text ?? '';
      base.originalText = el.text ?? '';
      base.fontSize = el.fontSize;
      base.fontFamily = el.fontFamily === 'mono' ? 3 : el.fontFamily === 'sans' ? 2 : 1;
      base.textAlign = el.textAlign;
      base.verticalAlign = 'top';
      base.containerId = null;
    }

    outElements.push(base);

    if (boundTextId) {
      const labelText =
        el.type === 'card'
          ? [el.cardTitle, el.text].filter(Boolean).join('\n')
          : el.text ?? '';
      outElements.push({
        id: boundTextId,
        type: 'text',
        x: el.x + 8,
        y: el.y + 8,
        width: Math.max(24, el.width - 16),
        height: Math.max(20, el.height - 16),
        angle: el.angle,
        strokeColor: el.strokeColor,
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 1,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: el.opacity,
        groupIds: el.groupIds ?? [],
        roundness: null,
        seed: el.seed + 1,
        version: 1,
        versionNonce: el.seed + 1,
        isDeleted: false,
        boundElements: null,
        updated: el.updatedAt || Date.now(),
        locked: Boolean(el.isLocked),
        text: labelText,
        originalText: labelText,
        fontSize: el.fontSize,
        fontFamily: el.fontFamily === 'mono' ? 3 : el.fontFamily === 'sans' ? 2 : 1,
        textAlign: el.textAlign,
        verticalAlign: 'middle',
        containerId: el.id,
      });
    }
  }

  return JSON.stringify(
    {
      type: 'excalidraw',
      version: 2,
      source: 'lumina-chatbot',
      elements: outElements,
      appState: { gridSize: null, viewBackgroundColor: '#ffffff' },
      files,
    },
    null,
    2
  );
}

export function exportToPngBlob(elements: DrawElement[], isDark: boolean, includeBackground = true): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const visible = elements.filter((el) => !el.isHidden);
    const bounds = getSelectionBounds(visible) ?? { x: 0, y: 0, width: 800, height: 500 };
    const pad = 32;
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
      ctx.fillStyle = isDark ? '#0f1219' : '#f9fafc';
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
  const visible = elements.filter((el) => !el.isHidden);
  const bounds = getSelectionBounds(visible) ?? { x: 0, y: 0, width: 800, height: 500 };
  const pad = 32;
  const vx = bounds.x - pad;
  const vy = bounds.y - pad;
  const vw = Math.max(120, Math.ceil(bounds.width + pad * 2));
  const vh = Math.max(120, Math.ceil(bounds.height + pad * 2));

  const measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  const body: string[] = [];
  if (includeBackground) {
    body.push(`<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${isDark ? '#0f1219' : '#f9fafc'}" />`);
  }

  const pullBack = (tip: Point, from: Point, amount: number): Point => {
    const dx = tip.x - from.x;
    const dy = tip.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= amount + 1) return tip;
    return { x: tip.x - (dx / dist) * amount, y: tip.y - (dy / dist) * amount };
  };

  const buildRoundedPolylinePath = (pts: Point[], maxRadius: number): string => {
    if (pts.length < 2) return '';
    if (pts.length === 2 || maxRadius <= 0) {
      return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    }
    const cmds: string[] = [`M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`];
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
        cmds.push(`L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`);
        continue;
      }
      const inX = curr.x - (dx1 / len1) * r;
      const inY = curr.y - (dy1 / len1) * r;
      const outX = curr.x + (dx2 / len2) * r;
      const outY = curr.y + (dy2 / len2) * r;
      cmds.push(`L ${inX.toFixed(1)} ${inY.toFixed(1)} Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${outX.toFixed(1)} ${outY.toFixed(1)}`);
    }
    const last = pts[pts.length - 1];
    cmds.push(`L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`);
    return cmds.join(' ');
  };

  const buildSvgArrowhead = (
    tip: Point,
    from: Point,
    type: ArrowheadType,
    strokeColor: string,
    strokeWidth: number
  ): string => {
    if (type === 'none') return '';
    if (type === 'dot') {
      const r = Math.max(4, strokeWidth * 2);
      return `<circle cx="${tip.x.toFixed(1)}" cy="${tip.y.toFixed(1)}" r="${r.toFixed(1)}" fill="${strokeColor}" />`;
    }
    const ang = Math.atan2(tip.y - from.y, tip.x - from.x);
    const sz = Math.max(11, strokeWidth * 4.2);
    const p1x = tip.x - sz * Math.cos(ang - Math.PI / 6);
    const p1y = tip.y - sz * Math.sin(ang - Math.PI / 6);
    const p2x = tip.x - sz * Math.cos(ang + Math.PI / 6);
    const p2y = tip.y - sz * Math.sin(ang + Math.PI / 6);
    if (type === 'triangle') {
      return `<polygon points="${tip.x.toFixed(1)},${tip.y.toFixed(1)} ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}" fill="${strokeColor}" />`;
    }
    return `<path d="M ${p1x.toFixed(1)} ${p1y.toFixed(1)} L ${tip.x.toFixed(1)} ${tip.y.toFixed(1)} L ${p2x.toFixed(1)} ${p2y.toFixed(1)}" fill="none" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`;
  };

  for (const el of visible) {
    const stroke = resolveStrokeForTheme(el.strokeColor, isDark);
    const fill = resolveBgForTheme(el.backgroundColor, isDark);
    const fillOp = el.fillStyle === 'tint' ? ` fill-opacity="${isDark ? '0.56' : '0.72'}"` : '';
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

    if (el.type === 'frame') {
      const frameBg = fill === 'transparent' ? (isDark ? '#94a3b8' : '#0f172a') : fill;
      const frameOp = fill === 'transparent' ? '0.05' : isDark ? '0.22' : '0.3';
      body.push(
        `<g${op}${rot}><rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="12" fill="${frameBg}" fill-opacity="${frameOp}" stroke="${stroke}" stroke-opacity="0.5" stroke-width="1.5" stroke-dasharray="8 6" />`
      );
      body.push(
        `<line x1="${el.x + 12}" y1="${el.y + 30}" x2="${el.x + el.width - 12}" y2="${el.y + 30}" stroke="${stroke}" stroke-opacity="0.16" stroke-width="1" />`
      );
      body.push(
        `<text x="${el.x + 14}" y="${el.y + 19}" fill="${stroke}" font-size="13" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${escapeXml(el.text || 'Section Frame')}</text></g>`
      );
      continue;
    }

    if (el.type === 'sticky') {
      const noteBg = fill === 'transparent' ? (isDark ? '#3f3518' : '#fef3c7') : fill;
      const fold = Math.min(20, Math.min(el.width, el.height) * 0.16);
      const pts = `${el.x},${el.y} ${el.x + el.width},${el.y} ${el.x + el.width},${el.y + el.height - fold} ${el.x + el.width - fold},${el.y + el.height} ${el.x},${el.y + el.height}`;
      body.push(`<g${op}${rot}><polygon points="${pts}" fill="${noteBg}" stroke="${isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)'}" stroke-width="1" />`);
      if (el.text) {
        const lines = el.text.split('\n');
        const fSize = Math.min(el.fontSize, 20);
        lines.forEach((ln, idx) => {
          body.push(
            `<text x="${el.x + 16}" y="${el.y + 16 + fSize + idx * fSize * 1.34}" fill="${isDark ? '#f8fafc' : '#1e293b'}" font-size="${fSize}" font-family="Plus Jakarta Sans, sans-serif">${escapeXml(ln)}</text>`
          );
        });
      }
      body.push('</g>');
      continue;
    }

    if (el.type === 'card') {
      const meta = RESEARCH_CARD_META[el.cardKind ?? 'paper'];
      const accent = isDark ? meta.accentDark : meta.accentLight;
      const tint = isDark ? meta.tintDark : meta.tintLight;
      const surface = isDark ? '#181c26' : '#ffffff';
      const title = el.cardTitle?.trim() || (el.text?.split('\n')[0] ?? 'Knowledge Card');
      const sourceText = `${meta.label}${el.cardSource ? ` · ${el.cardSource}` : ''}`;
      body.push(`<g${op}${rot}><rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="10" fill="${surface}" stroke="${accent}" stroke-opacity="0.4" stroke-width="1.5" />`);
      body.push(`<rect x="${el.x + 1}" y="${el.y + 1}" width="${Math.max(1, el.width - 2)}" height="27" rx="9" fill="${tint}" />`);
      body.push(`<text x="${el.x + 12}" y="${el.y + 18}" fill="${accent}" font-size="10.5" font-weight="600" font-family="JetBrains Mono, monospace">${escapeXml(sourceText)}</text>`);
      body.push(`<text x="${el.x + 12}" y="${el.y + 50}" fill="${isDark ? '#f1f5f9' : '#0f172a'}" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${escapeXml(title)}</text></g>`);
      continue;
    }

    if (el.type === 'image' && el.imageDataUrl) {
      body.push(
        `<g${op}${rot}><image x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" href="${escapeXml(el.imageDataUrl)}" preserveAspectRatio="none" />`
      );
    } else if (el.type === 'rectangle') {
      const rx = el.roundness === 'round' ? Math.min(18, Math.min(el.width, el.height) * 0.2) : 0;
      body.push(
        `<g${op}${rot}><rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rx}" fill="${fill === 'transparent' ? 'none' : fill}"${fillOp} stroke="${stroke}" stroke-width="${el.strokeWidth}"${dashAttr} />`
      );
    } else if (el.type === 'ellipse') {
      body.push(
        `<g${op}${rot}><ellipse cx="${cx}" cy="${cy}" rx="${el.width / 2}" ry="${el.height / 2}" fill="${fill === 'transparent' ? 'none' : fill}"${fillOp} stroke="${stroke}" stroke-width="${el.strokeWidth}"${dashAttr} />`
      );
    } else if (el.type === 'table') {
      const rows = Math.max(1, el.tableRows ?? el.tableData?.length ?? 3);
      const cols = Math.max(1, el.tableCols ?? el.tableData?.[0]?.length ?? 3);
      const hasHeader = el.tableHeader !== false;
      const cellW = el.width / cols;
      const cellH = el.height / rows;
      const surface = fill === 'transparent' ? (isDark ? '#151924' : '#ffffff') : fill;
      const headerTint = isDark ? 'rgba(96,165,250,0.14)' : 'rgba(37,99,235,0.08)';
      const divStroke = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.14)';
      const textFg = resolveLabelColorForFill(stroke, surface, 'solid');
      const r = el.roundness === 'sharp' ? 0 : 8;
      body.push(`<g${op}${rot}><rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${r}" fill="${surface}" stroke="${stroke}" stroke-opacity="0.45" stroke-width="1.25" />`);
      if (hasHeader) {
        body.push(`<rect x="${el.x + 1}" y="${el.y + 1}" width="${Math.max(1, el.width - 2)}" height="${Math.max(1, cellH - 1)}" rx="${r}" fill="${headerTint}" />`);
      }
      for (let row = 1; row < rows; row += 1) {
        const gy = el.y + row * cellH;
        body.push(`<line x1="${el.x}" y1="${gy.toFixed(1)}" x2="${el.x + el.width}" y2="${gy.toFixed(1)}" stroke="${divStroke}" stroke-width="1" />`);
      }
      for (let col = 1; col < cols; col += 1) {
        const gx = el.x + col * cellW;
        body.push(`<line x1="${gx.toFixed(1)}" y1="${el.y}" x2="${gx.toFixed(1)}" y2="${el.y + el.height}" stroke="${divStroke}" stroke-width="1" />`);
      }
      const fSize = Math.max(10, Math.min(16, el.fontSize || 14));
      const data = el.tableData ?? [];
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          const val = data[row]?.[col] ?? '';
          if (!val) continue;
          const tx = el.x + col * cellW + 8;
          const ty = el.y + row * cellH + cellH / 2 + fSize * 0.34;
          const fw = hasHeader && row === 0 ? '600' : '400';
          body.push(`<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" fill="${textFg}" font-size="${fSize}" font-weight="${fw}" font-family="Plus Jakarta Sans, sans-serif">${escapeXml(val)}</text>`);
        }
      }
      body.push('</g>');
      continue;
    } else if (el.type === 'triangle') {
      const pts = `${cx.toFixed(1)},${el.y.toFixed(1)} ${(el.x + el.width).toFixed(1)},${(el.y + el.height).toFixed(1)} ${el.x.toFixed(1)},${(el.y + el.height).toFixed(1)}`;
      body.push(
        `<g${op}${rot}><polygon points="${pts}" fill="${fill === 'transparent' ? 'none' : fill}"${fillOp} stroke="${stroke}" stroke-width="${el.strokeWidth}" stroke-linejoin="round"${dashAttr} />`
      );
    } else if (el.type === 'parallelogram') {
      const skew = Math.min(el.width * 0.24, Math.max(12, el.height * 0.28));
      const pts = `${(el.x + skew).toFixed(1)},${el.y.toFixed(1)} ${(el.x + el.width).toFixed(1)},${el.y.toFixed(1)} ${(el.x + el.width - skew).toFixed(1)},${(el.y + el.height).toFixed(1)} ${el.x.toFixed(1)},${(el.y + el.height).toFixed(1)}`;
      body.push(
        `<g${op}${rot}><polygon points="${pts}" fill="${fill === 'transparent' ? 'none' : fill}"${fillOp} stroke="${stroke}" stroke-width="${el.strokeWidth}" stroke-linejoin="round"${dashAttr} />`
      );
    } else if (el.type === 'pill') {
      const rx = Math.min(el.width, el.height) / 2;
      body.push(
        `<g${op}${rot}><rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${rx.toFixed(1)}" fill="${fill === 'transparent' ? 'none' : fill}"${fillOp} stroke="${stroke}" stroke-width="${el.strokeWidth}"${dashAttr} />`
      );
    } else if (el.type === 'cylinder') {
      const ry = Math.min(20, Math.max(6, el.height * 0.14));
      const rx = Math.max(1, el.width / 2);
      const topY = el.y + ry;
      const botY = el.y + el.height - ry;
      const d = `M ${el.x.toFixed(1)} ${topY.toFixed(1)} A ${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 1 ${(el.x + el.width).toFixed(1)} ${topY.toFixed(1)} L ${(el.x + el.width).toFixed(1)} ${botY.toFixed(1)} A ${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 1 ${el.x.toFixed(1)} ${botY.toFixed(1)} Z`;
      const rim = `M ${el.x.toFixed(1)} ${topY.toFixed(1)} A ${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 0 ${(el.x + el.width).toFixed(1)} ${topY.toFixed(1)}`;
      body.push(
        `<g${op}${rot}><path d="${d}" fill="${fill === 'transparent' ? 'none' : fill}"${fillOp} stroke="${stroke}" stroke-width="${el.strokeWidth}"${dashAttr} /><path d="${rim}" fill="none" stroke="${stroke}" stroke-width="${el.strokeWidth}"${dashAttr} />`
      );
    } else if (el.type === 'cloud') {
      const { x, y, width: w, height: h } = el;
      const d = [
        `M ${(x + w * 0.24).toFixed(1)} ${(y + h * 0.84).toFixed(1)}`,
        `C ${(x + w * 0.04).toFixed(1)} ${(y + h * 0.84).toFixed(1)}, ${(x + w * 0.02).toFixed(1)} ${(y + h * 0.56).toFixed(1)}, ${(x + w * 0.15).toFixed(1)} ${(y + h * 0.46).toFixed(1)}`,
        `C ${(x + w * 0.12).toFixed(1)} ${(y + h * 0.2).toFixed(1)}, ${(x + w * 0.34).toFixed(1)} ${(y + h * 0.06).toFixed(1)}, ${(x + w * 0.5).toFixed(1)} ${(y + h * 0.16).toFixed(1)}`,
        `C ${(x + w * 0.64).toFixed(1)} ${(y + h * 0.02).toFixed(1)}, ${(x + w * 0.88).toFixed(1)} ${(y + h * 0.16).toFixed(1)}, ${(x + w * 0.85).toFixed(1)} ${(y + h * 0.4).toFixed(1)}`,
        `C ${(x + w * 0.99).toFixed(1)} ${(y + h * 0.46).toFixed(1)}, ${(x + w * 0.98).toFixed(1)} ${(y + h * 0.84).toFixed(1)}, ${(x + w * 0.78).toFixed(1)} ${(y + h * 0.84).toFixed(1)}`,
        `C ${(x + w * 0.68).toFixed(1)} ${(y + h * 0.96).toFixed(1)}, ${(x + w * 0.36).toFixed(1)} ${(y + h * 0.96).toFixed(1)}, ${(x + w * 0.24).toFixed(1)} ${(y + h * 0.84).toFixed(1)} Z`,
      ].join(' ');
      body.push(
        `<g${op}${rot}><path d="${d}" fill="${fill === 'transparent' ? 'none' : fill}"${fillOp} stroke="${stroke}" stroke-width="${el.strokeWidth}"${dashAttr} />`
      );
    } else if (el.type === 'callout') {
      const { x, y, width: w, height: h } = el;
      const tailH = Math.min(22, Math.max(10, h * 0.2));
      const bodyH = Math.max(12, h - tailH);
      const r = el.roundness === 'sharp' ? 0 : Math.min(14, Math.min(w, bodyH) * 0.22);
      const tailLeft = x + Math.min(w * 0.3, Math.max(r + 6, w * 0.2));
      const tailRight = Math.min(x + w - r - 4, tailLeft + Math.max(14, w * 0.14));
      const tailTipX = Math.max(x + 6, tailLeft - Math.max(4, w * 0.04));
      const d = `M ${(x + r).toFixed(1)} ${y.toFixed(1)} L ${(x + w - r).toFixed(1)} ${y.toFixed(1)} Q ${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + r).toFixed(1)} L ${(x + w).toFixed(1)} ${(y + bodyH - r).toFixed(1)} Q ${(x + w).toFixed(1)} ${(y + bodyH).toFixed(1)} ${(x + w - r).toFixed(1)} ${(y + bodyH).toFixed(1)} L ${tailRight.toFixed(1)} ${(y + bodyH).toFixed(1)} L ${tailTipX.toFixed(1)} ${(y + h).toFixed(1)} L ${tailLeft.toFixed(1)} ${(y + bodyH).toFixed(1)} L ${(x + r).toFixed(1)} ${(y + bodyH).toFixed(1)} Q ${x.toFixed(1)} ${(y + bodyH).toFixed(1)} ${x.toFixed(1)} ${(y + bodyH - r).toFixed(1)} L ${x.toFixed(1)} ${(y + r).toFixed(1)} Q ${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)} Z`;
      body.push(
        `<g${op}${rot}><path d="${d}" fill="${fill === 'transparent' ? 'none' : fill}"${fillOp} stroke="${stroke}" stroke-width="${el.strokeWidth}" stroke-linejoin="round"${dashAttr} />`
      );
    } else if (el.type === 'diamond') {
      if (el.roundness === 'round') {
        const verts: Point[] = [
          { x: cx, y: el.y },
          { x: el.x + el.width, y: cy },
          { x: cx, y: el.y + el.height },
          { x: el.x, y: cy },
        ];
        const frac = 0.14;
        const cmds: string[] = [];
        for (let i = 0; i < 4; i += 1) {
          const prev = verts[(i + 3) % 4];
          const curr = verts[i];
          const next = verts[(i + 1) % 4];
          const pIn = { x: curr.x + (prev.x - curr.x) * frac, y: curr.y + (prev.y - curr.y) * frac };
          const pOut = { x: curr.x + (next.x - curr.x) * frac, y: curr.y + (next.y - curr.y) * frac };
          cmds.push(`${i === 0 ? 'M' : 'L'} ${pIn.x.toFixed(1)} ${pIn.y.toFixed(1)} Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${pOut.x.toFixed(1)} ${pOut.y.toFixed(1)}`);
        }
        cmds.push('Z');
        body.push(
          `<g${op}${rot}><path d="${cmds.join(' ')}" fill="${fill === 'transparent' ? 'none' : fill}"${fillOp} stroke="${stroke}" stroke-width="${el.strokeWidth}" stroke-linejoin="round"${dashAttr} />`
        );
      } else {
        const pts = `${cx},${el.y} ${el.x + el.width},${cy} ${cx},${el.y + el.height} ${el.x},${cy}`;
        body.push(
          `<g${op}${rot}><polygon points="${pts}" fill="${fill === 'transparent' ? 'none' : fill}"${fillOp} stroke="${stroke}" stroke-width="${el.strokeWidth}" stroke-linejoin="round"${dashAttr} />`
        );
      }
    } else if (el.type === 'freedraw' && el.points && el.points.length >= 1) {
      const outline = buildInkRibbonOutline(el.points, el.pressures, el.strokeWidth, el.x, el.y);
      if (outline.length >= 3) {
        const mid0 = { x: (outline[0].x + outline[1].x) / 2, y: (outline[0].y + outline[1].y) / 2 };
        const cmds: string[] = [`M ${mid0.x.toFixed(1)} ${mid0.y.toFixed(1)}`];
        for (let i = 1; i < outline.length; i += 1) {
          const a = outline[i];
          const b = outline[(i + 1) % outline.length];
          cmds.push(`Q ${a.x.toFixed(1)} ${a.y.toFixed(1)} ${((a.x + b.x) / 2).toFixed(1)} ${((a.y + b.y) / 2).toFixed(1)}`);
        }
        cmds.push('Z');
        body.push(`<g${op}${rot}><path d="${cmds.join(' ')}" fill="${stroke}" />`);
      } else {
        const d = el.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${(el.x + p.x).toFixed(1)} ${(el.y + p.y).toFixed(1)}`).join(' ');
        body.push(`<g${op}${rot}><path d="${d}" fill="none" stroke="${stroke}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`);
      }
    } else if ((el.type === 'line' || el.type === 'arrow') && el.points && el.points.length >= 2) {
      const abs = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
      const p0 = abs[0];
      const pLast = abs[abs.length - 1];
      const startHead: ArrowheadType = el.startArrowhead ?? 'none';
      const endHead: ArrowheadType = el.endArrowhead ?? (el.type === 'arrow' ? 'arrow' : 'none');
      const startPull = startHead === 'triangle' ? Math.max(4, el.strokeWidth * 1.45) : 0;
      const endPull = endHead === 'triangle' ? Math.max(4, el.strokeWidth * 1.45) : 0;

      let startTangentFrom = abs[1];
      let endTangentFrom = abs[abs.length - 2];
      let d: string;

      if (el.curvePoint && !el.elbowed) {
        const ctrl = { x: el.x + el.curvePoint.x, y: el.y + el.curvePoint.y };
        const drawP0 = startPull > 0 ? pullBack(p0, ctrl, startPull) : p0;
        const drawPLast = endPull > 0 ? pullBack(pLast, ctrl, endPull) : pLast;
        d = `M ${drawP0.x.toFixed(1)} ${drawP0.y.toFixed(1)} Q ${ctrl.x.toFixed(1)} ${ctrl.y.toFixed(1)} ${drawPLast.x.toFixed(1)} ${drawPLast.y.toFixed(1)}`;
        startTangentFrom = ctrl;
        endTangentFrom = ctrl;
      } else {
        const shaftPts = abs.map((p) => ({ ...p }));
        if (startPull > 0) shaftPts[0] = pullBack(shaftPts[0], shaftPts[1], startPull);
        if (endPull > 0) {
          const lastIdx = shaftPts.length - 1;
          shaftPts[lastIdx] = pullBack(shaftPts[lastIdx], shaftPts[lastIdx - 1], endPull);
        }
        const bendRadius = el.roundness === 'sharp' ? 0 : 14;
        d = buildRoundedPolylinePath(shaftPts, bendRadius);
      }

      body.push(`<g${op}${rot}><path d="${d}" fill="none" stroke="${stroke}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`);
      if (startHead !== 'none') {
        body.push(buildSvgArrowhead(p0, startTangentFrom, startHead, stroke, el.strokeWidth));
      }
      if (endHead !== 'none') {
        body.push(buildSvgArrowhead(pLast, endTangentFrom, endHead, stroke, el.strokeWidth));
      }
    } else {
      body.push(`<g${op}${rot}>`);
    }

    if (el.iconName && (el.type === 'rectangle' || el.type === 'diamond' || el.type === 'ellipse')) {
      const iconSize = Math.min(26, Math.max(16, Math.min(el.width, el.height) * 0.3));
      const iconCy = el.text?.trim()
        ? el.y + Math.max(16 + iconSize / 2, el.height * 0.34)
        : cy;
      body.push(buildArchIconSvgMarkup(el.iconName, cx, iconCy, iconSize, stroke));
    }

    if (el.text) {
      const ff = el.fontFamily === 'mono' ? 'JetBrains Mono, monospace' : el.fontFamily === 'sans' ? 'Plus Jakarta Sans, sans-serif' : 'Segoe Print, cursive, sans-serif';
      if (el.type === 'arrow' || el.type === 'line') {
        const mid = getConnectorLabelCenter(el);
        const fSize = Math.min(el.fontSize, 18);
        const measured = measureTextBlock(el.text, el.fontFamily, fSize, 220);
        const bgHex = isDark ? '#0f1219' : '#f9fafc';
        const labelBorder = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)';
        const boxW = measured.width + 14;
        const boxH = measured.height + 6;
        body.push(`<rect x="${(mid.x - boxW / 2).toFixed(1)}" y="${(mid.y - boxH / 2).toFixed(1)}" width="${boxW.toFixed(1)}" height="${boxH.toFixed(1)}" rx="6" fill="${bgHex}" fill-opacity="0.94" stroke="${labelBorder}" stroke-width="1" />`);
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
        let topY = isShape ? el.y + (el.height - totalH) / 2 : el.y;
        if (isShape && el.iconName) {
          const iconSize = Math.min(26, Math.max(16, Math.min(el.width, el.height) * 0.3));
          const lowerTop = el.y + Math.max(16 + iconSize / 2, el.height * 0.34 + iconSize / 2) + 4;
          const lowerH = Math.max(lh, el.y + el.height - 6 - lowerTop);
          topY = lowerTop + Math.max(0, (lowerH - totalH) / 2);
        }
        const startY = topY + fSize * 0.85;
        const tx = isShape ? cx : el.textAlign === 'center' ? cx : el.textAlign === 'right' ? el.x + el.width : el.x;
        const anchor = isShape || el.textAlign === 'center' ? 'middle' : el.textAlign === 'right' ? 'end' : 'start';
        const labelFill = isShape ? resolveLabelColorForFill(stroke, fill, el.fillStyle) : stroke;
        lines.forEach((ln, idx) => {
          body.push(`<text x="${tx.toFixed(1)}" y="${(startY + idx * lh).toFixed(1)}" fill="${labelFill}" font-size="${fSize}" font-family="${ff}" text-anchor="${anchor}">${escapeXml(ln)}</text>`);
        });
      }
    }
    body.push('</g>');
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}">\n${body.join('\n')}\n</svg>`;
}

export function getAskLuminaPromptHint(mode: AskLuminaMode, isSelectionScope = false): string {
  const scopeNoun = isSelectionScope ? 'selected diagram branch' : 'diagram';
  switch (mode) {
    case 'expand':
      return `Expand this ${scopeNoun} with the next logical architecture stages, edge cases, or sub-components. Return a clean \`\`\`mermaid flowchart block so I can insert the new branch directly back onto my canvas:`;
    case 'implement':
      return `Turn this ${scopeNoun} into clean, runnable code (or SQL/pipeline steps) matching each stage:`;
    case 'papers':
      return `Search our knowledge corpus and suggest relevant research papers, methods, or citations for the concepts in this ${scopeNoun}:`;
    case 'analyze':
    default:
      return `Analyze, critique, and suggest concrete improvements for this ${scopeNoun} (include an updated \`\`\`mermaid block if proposing a better topology):`;
  }
}

/** Collect a selected subgraph plus any arrows/lines connecting selected nodes for focused AI sync. */
export function collectScopedDiagramElements(
  allElements: DrawElement[],
  selectedIds: string[]
): { elements: DrawElement[]; isSelectionScope: boolean } {
  if (selectedIds.length === 0) {
    return { elements: allElements.filter((e) => !e.isHidden), isSelectionScope: false };
  }
  const selSet = new Set(selectedIds);
  const scoped = allElements.filter((el) => {
    if (el.isHidden) return false;
    if (selSet.has(el.id)) return true;
    if (el.type === 'arrow' || el.type === 'line') {
      const s = el.startBinding?.elementId;
      const e = el.endBinding?.elementId;
      if (s && e && selSet.has(s) && selSet.has(e)) return true;
    }
    return false;
  });
  return {
    elements: scoped.length > 0 ? scoped : allElements.filter((e) => !e.isHidden),
    isSelectionScope: scoped.length > 0 && scoped.length < allElements.filter((e) => !e.isHidden).length,
  };
}

/** Export visible nodes, frames (as subgraphs), and bound connectors as clean Mermaid flowchart syntax. */
export function exportToMermaidCode(elements: DrawElement[]): string {
  const visible = elements.filter((e) => !e.isHidden);
  const nodes = visible.filter(
    (e) =>
      e.type === 'rectangle' ||
      e.type === 'diamond' ||
      e.type === 'ellipse' ||
      e.type === 'triangle' ||
      e.type === 'cylinder' ||
      e.type === 'parallelogram' ||
      e.type === 'pill' ||
      e.type === 'cloud' ||
      e.type === 'callout' ||
      e.type === 'table' ||
      e.type === 'card' ||
      e.type === 'sticky' ||
      e.type === 'text'
  );
  if (nodes.length === 0) return '';

  const frames = visible.filter((e) => e.type === 'frame');
  const arrows = visible.filter((e) => e.type === 'arrow' || e.type === 'line');

  // Auto-detect orientation from node spread (defaults to LR unless clearly taller than wide)
  const bounds = getSelectionBounds(nodes);
  const direction = bounds && bounds.height > bounds.width * 1.18 ? 'TB' : 'LR';

  const idToAlias = new Map<string, string>();
  const nodeDeclById = new Map<string, string>();

  nodes.forEach((node, idx) => {
    const alias = `N${idx + 1}`;
    idToAlias.set(node.id, alias);
    const rawLabel =
      node.type === 'card'
        ? [node.cardTitle, node.cardSource ? `(${node.cardSource})` : '', node.text]
            .filter(Boolean)
            .join(' — ')
        : node.text || node.name || `${node.type} ${idx + 1}`;
    const label = rawLabel.replace(/[\r\n]+/g, ' ').replace(/"/g, "'").trim().slice(0, 140);
    if (node.type === 'diamond') nodeDeclById.set(node.id, `${alias}{"${label}"}`);
    else if (node.type === 'ellipse') nodeDeclById.set(node.id, `${alias}(("${label}"))`);
    else if (node.type === 'cylinder') nodeDeclById.set(node.id, `${alias}[("${label}")]`);
    else if (node.type === 'pill') nodeDeclById.set(node.id, `${alias}(["${label}"])`);
    else if (node.type === 'parallelogram') nodeDeclById.set(node.id, `${alias}[/"${label}"/]`);
    else nodeDeclById.set(node.id, `${alias}["${label}"]`);
  });

  // Assign nodes whose center lies inside a frame to that frame's subgraph
  const frameMembers = new Map<string, string[]>();
  const assignedToFrame = new Set<string>();
  if (frames.length > 0) {
    for (const f of frames) {
      const members: string[] = [];
      for (const n of nodes) {
        if (assignedToFrame.has(n.id)) continue;
        const cx = n.x + n.width / 2;
        const cy = n.y + n.height / 2;
        if (cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height) {
          members.push(n.id);
          assignedToFrame.add(n.id);
        }
      }
      if (members.length > 0) frameMembers.set(f.id, members);
    }
  }

  const lines: string[] = [`flowchart ${direction}`];

  frames.forEach((f, idx) => {
    const memberIds = frameMembers.get(f.id);
    if (!memberIds || memberIds.length === 0) return;
    const fTitle = (f.text || f.name || `Section ${idx + 1}`)
      .replace(/[\r\n]+/g, ' ')
      .replace(/"/g, "'")
      .trim();
    lines.push(`  subgraph S${idx + 1}["${fTitle}"]`);
    for (const id of memberIds) {
      const decl = nodeDeclById.get(id);
      if (decl) lines.push(`    ${decl}`);
    }
    lines.push('  end');
  });

  for (const n of nodes) {
    if (assignedToFrame.has(n.id)) continue;
    const decl = nodeDeclById.get(n.id);
    if (decl) lines.push(`  ${decl}`);
  }

  arrows.forEach((conn) => {
    const src = conn.startBinding?.elementId ? idToAlias.get(conn.startBinding.elementId) : undefined;
    const dst = conn.endBinding?.elementId ? idToAlias.get(conn.endBinding.elementId) : undefined;
    if (src && dst) {
      const edgeText = conn.text?.replace(/[\r\n]+/g, ' ').replace(/"/g, "'").trim();
      const op = conn.type === 'arrow' ? (conn.strokeStyle === 'dashed' ? '-.->' : '-->') : '---';
      lines.push(edgeText ? `  ${src} ${op}|"${edgeText}"| ${dst}` : `  ${src} ${op} ${dst}`);
    }
  });

  return lines.join('\n');
}

/** Generate clean structured Mermaid + Lumina Research Card/Note inventory for sending a canvas to Chat. */
export function buildDiagramChatSummary(elements: DrawElement[], boardName: string): string {
  const nodes = elements.filter(
    (e) =>
      e.type === 'rectangle' ||
      e.type === 'diamond' ||
      e.type === 'ellipse' ||
      e.type === 'card' ||
      e.type === 'sticky' ||
      e.type === 'text'
  );
  const frames = elements.filter((e) => e.type === 'frame');
  const arrows = elements.filter((e) => e.type === 'arrow' || e.type === 'line');
  const sectionsNote =
    frames.length > 0
      ? `\nSections: ${frames.map((f) => f.text?.trim() || 'Untitled Frame').join(', ')}`
      : '';
  const stats = `Lumina Canvas "${boardName}" (${elements.length} elements: ${nodes.length} nodes/cards/notes, ${frames.length} sections, ${arrows.length} connectors)${sectionsNote}`;
  const mermaid = exportToMermaidCode(elements);
  if (mermaid) {
    return `${stats}\n\n\`\`\`mermaid\n${mermaid}\n\`\`\``;
  }
  return stats;
}

export interface PdfSlideImagePage {
  jpegBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
}

/**
 * Pure-TypeScript PDF 1.4 multi-page deck builder (zero external dependencies, 100% offline).
 * Embeds each JPEG-encoded canvas slide cleanly as a full-bleed landscape 16:9 PDF page.
 */
export function buildMultiPagePdfFromJpegs(pages: PdfSlideImagePage[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushStr = (str: string) => pushBytes(encoder.encode(str));

  // PDF 1.4 header + binary comment bytes
  pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // Object numbering:
  // 1 = Catalog, 2 = Pages, then for each page i (0..n-1):
  //   pageObj = 3 + i * 3
  //   contentObj = 4 + i * 3
  //   imageObj = 5 + i * 3
  const totalObjects = 2 + pages.length * 3;
  const offsets: number[] = new Array(totalObjects + 1).fill(0);

  const beginObj = (id: number) => {
    offsets[id] = offset;
    pushStr(`${id} 0 obj\n`);
  };

  beginObj(1);
  pushStr(`<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);

  const kidsRefs = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  beginObj(2);
  pushStr(`<< /Type /Pages /Kids [${kidsRefs}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((page, i) => {
    const pageId = 3 + i * 3;
    const contentId = 4 + i * 3;
    const imageId = 5 + i * 3;

    // 16:9 presentation slide in PDF points (11.11in x 6.25in -> 800 x 450 pt)
    const ptW = 800;
    const ptH = Math.max(200, Math.round((ptW * page.heightPx) / Math.max(1, page.widthPx)));

    beginObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );

    const streamStr = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;
    const streamBytes = encoder.encode(streamStr);
    beginObj(contentId);
    pushStr(`<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr(`endstream\nendobj\n`);

    beginObj(imageId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${page.widthPx} /Height ${page.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(page.jpegBytes);
    pushStr(`\nendstream\nendobj\n`);
  });

  const xrefOffset = offset;
  pushStr(`xref\n0 ${totalObjects + 1}\n`);
  pushStr(`0000000000 65535 f \n`);
  for (let id = 1; id <= totalObjects; id += 1) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const result = new Uint8Array(offset);
  let cursor = 0;
  for (const chunk of chunks) {
    result.set(chunk, cursor);
    cursor += chunk.length;
  }
  return result;
}

function decodeBase64DataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export interface PdfDeckSlideInput {
  title: string;
  elements: DrawElement[];
  bounds?: { x: number; y: number; width: number; height: number } | null;
}

/**
 * Render an array of canvas slides (project drawings or frame slides) onto 16:9 canvases
 * and package them into a valid local multi-page PDF Blob.
 */
export function exportSlidesToPdfBlob(
  slides: PdfDeckSlideInput[],
  isDark: boolean,
  annotationsBySlide?: Record<number, { points: Point[]; color: string }[]>
): Blob {
  const widthPx = 1600;
  const heightPx = 900;
  const pad = 48;
  const pages: PdfSlideImagePage[] = [];

  for (let idx = 0; idx < slides.length; idx += 1) {
    const slide = slides[idx];
    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = isDark ? '#0f1219' : '#f9fafc';
    ctx.fillRect(0, 0, widthPx, heightPx);

    const visible = slide.elements.filter((el) => !el.isHidden);
    const bounds = slide.bounds ?? getSelectionBounds(visible);
    if (bounds && bounds.width > 0 && bounds.height > 0) {
      const zoom = Math.min(
        (widthPx - pad * 2) / Math.max(1, bounds.width),
        (heightPx - pad * 2) / Math.max(1, bounds.height),
        2.5
      );
      const offsetX = (widthPx - bounds.width * zoom) / 2 - bounds.x * zoom;
      const offsetY = (heightPx - bounds.height * zoom) / 2 - bounds.y * zoom;

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(zoom, zoom);
      for (const el of visible) {
        renderDrawElement(ctx, el, isDark);
      }

      const strokes = annotationsBySlide?.[idx];
      if (strokes && strokes.length > 0) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const stroke of strokes) {
          if (stroke.points.length < 2) continue;
          ctx.beginPath();
          ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
          for (let p = 1; p < stroke.points.length; p += 1) {
            ctx.lineTo(stroke.points[p].x, stroke.points[p].y);
          }
          ctx.strokeStyle = stroke.color;
          ctx.lineWidth = 3.5 / zoom;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Subtle footer slide number & title
    ctx.save();
    ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.5)' : 'rgba(100, 116, 139, 0.55)';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText(slide.title, 28, heightPx - 18);
    ctx.textAlign = 'right';
    ctx.fillText(`${idx + 1} / ${slides.length}`, widthPx - 28, heightPx - 18);
    ctx.restore();

    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.91);
    pages.push({
      jpegBytes: decodeBase64DataUrlToBytes(jpegDataUrl),
      widthPx,
      heightPx,
    });
  }

  const pdfBytes = buildMultiPagePdfFromJpegs(pages);
  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  return new Blob([copy.buffer], { type: 'application/pdf' });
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
