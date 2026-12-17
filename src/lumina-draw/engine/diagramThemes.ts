import type { DrawElement, FillStyle, FontFamilyType, RoughnessLevel, RoundnessType, StyleConfig } from '../types/draw';

export type DiagramThemeId =
  | 'academic-ieee'
  | 'blueprint'
  | 'dark-neon'
  | 'minimal-mono'
  | 'warm-sketch';

export interface DrawStylePreset {
  id: string;
  name: string;
  style: Partial<StyleConfig>;
  createdAt: number;
}

export interface DiagramThemeDef {
  id: DiagramThemeId;
  name: string;
  tagline: string;
  swatches: [string, string, string, string];
  shapeStroke: string;
  shapeFills: string[];
  fillStyle: FillStyle;
  strokeWidth: number;
  roughness: RoughnessLevel;
  roundness: RoundnessType;
  fontFamily: FontFamilyType;
  connectorStroke: string;
  textStroke: string;
  stickyBg: string;
  stickyStroke: string;
  cardBg: string;
  cardStroke: string;
  tableBg: string;
  tableStroke: string;
  frameBg: string;
  frameStroke: string;
}

export const DIAGRAM_THEMES: DiagramThemeDef[] = [
  {
    id: 'academic-ieee',
    name: 'Academic IEEE',
    tagline: 'Clean publication figures',
    swatches: ['#1E293B', '#EFF6FF', '#2563EB', '#F8FAFC'],
    shapeStroke: '#1E293B',
    shapeFills: ['#EFF6FF', '#F8FAFC', '#ECFEFF', '#EEF2FF'],
    fillStyle: 'solid',
    strokeWidth: 2,
    roughness: 0,
    roundness: 'sharp',
    fontFamily: 'sans',
    connectorStroke: '#334155',
    textStroke: '#0F172A',
    stickyBg: '#FEF9C3',
    stickyStroke: '#A16207',
    cardBg: '#F8FAFC',
    cardStroke: '#1D4ED8',
    tableBg: '#FFFFFF',
    tableStroke: '#334155',
    frameBg: '#F8FAFC',
    frameStroke: '#94A3B8',
  },
  {
    id: 'blueprint',
    name: 'Blueprint',
    tagline: 'Technical CAD schematic',
    swatches: ['#1D4ED8', '#DBEAFE', '#0284C7', '#EFF6FF'],
    shapeStroke: '#1D4ED8',
    shapeFills: ['#DBEAFE', '#E0F2FE', '#EFF6FF', '#E0E7FF'],
    fillStyle: 'tint',
    strokeWidth: 2,
    roughness: 0,
    roundness: 'sharp',
    fontFamily: 'mono',
    connectorStroke: '#2563EB',
    textStroke: '#1E3A8A',
    stickyBg: '#E0F2FE',
    stickyStroke: '#0369A1',
    cardBg: '#EFF6FF',
    cardStroke: '#1D4ED8',
    tableBg: '#EFF6FF',
    tableStroke: '#1D4ED8',
    frameBg: '#EFF6FF',
    frameStroke: '#60A5FA',
  },
  {
    id: 'dark-neon',
    name: 'Dark Neon',
    tagline: 'High-contrast cyber glow',
    swatches: ['#38BDF8', '#0F172A', '#A855F7', '#34D399'],
    shapeStroke: '#38BDF8',
    shapeFills: ['#0F172A', '#1E1B4B', '#064E3B', '#172554'],
    fillStyle: 'solid',
    strokeWidth: 2,
    roughness: 0,
    roundness: 'round',
    fontFamily: 'mono',
    connectorStroke: '#A855F7',
    textStroke: '#38BDF8',
    stickyBg: '#312E81',
    stickyStroke: '#818CF8',
    cardBg: '#0F172A',
    cardStroke: '#34D399',
    tableBg: '#0F172A',
    tableStroke: '#38BDF8',
    frameBg: '#111827',
    frameStroke: '#6366F1',
  },
  {
    id: 'minimal-mono',
    name: 'Minimal Mono',
    tagline: 'Crisp monochrome ink',
    swatches: ['#18181B', '#FFFFFF', '#52525B', '#F4F4F5'],
    shapeStroke: '#18181B',
    shapeFills: ['#FFFFFF', '#F4F4F5', '#FAFAFA', '#E4E4E7'],
    fillStyle: 'solid',
    strokeWidth: 2,
    roughness: 0,
    roundness: 'round',
    fontFamily: 'sans',
    connectorStroke: '#3F3F46',
    textStroke: '#18181B',
    stickyBg: '#F4F4F5',
    stickyStroke: '#52525B',
    cardBg: '#FFFFFF',
    cardStroke: '#27272A',
    tableBg: '#FFFFFF',
    tableStroke: '#27272A',
    frameBg: '#FAFAFA',
    frameStroke: '#A1A1AA',
  },
  {
    id: 'warm-sketch',
    name: 'Warm Sketch',
    tagline: 'Hand-drawn studio notebook',
    swatches: ['#7C2D12', '#FEF3C7', '#D97706', '#FFEDD5'],
    shapeStroke: '#7C2D12',
    shapeFills: ['#FEF3C7', '#FFEDD5', '#FCE7F3', '#ECFCCB'],
    fillStyle: 'hachure',
    strokeWidth: 2,
    roughness: 2,
    roundness: 'round',
    fontFamily: 'hand',
    connectorStroke: '#9A3412',
    textStroke: '#431407',
    stickyBg: '#FEF08A',
    stickyStroke: '#B45309',
    cardBg: '#FFFBEB',
    cardStroke: '#B45309',
    tableBg: '#FFFBEB',
    tableStroke: '#92400E',
    frameBg: '#FFF7ED',
    frameStroke: '#EA580C',
  },
];

export function getDiagramTheme(id: DiagramThemeId): DiagramThemeDef {
  return DIAGRAM_THEMES.find((t) => t.id === id) ?? DIAGRAM_THEMES[0];
}

export function applyDiagramThemeToElements(
  elements: DrawElement[],
  selectedIds: Set<string>,
  themeId: DiagramThemeId,
  scope: 'selection' | 'board'
): DrawElement[] {
  const theme = getDiagramTheme(themeId);
  const now = Date.now();
  let shapeIndex = 0;

  return elements.map((el) => {
    if (el.isLocked) return el;
    if (scope === 'selection' && !selectedIds.has(el.id)) return el;

    if (el.type === 'image') return el;

    if (el.type === 'arrow' || el.type === 'line' || el.type === 'freedraw') {
      return {
        ...el,
        strokeColor: theme.connectorStroke,
        strokeWidth: theme.strokeWidth,
        roughness: theme.roughness,
        fontFamily: theme.fontFamily,
        updatedAt: now,
      };
    }

    if (el.type === 'text') {
      return {
        ...el,
        strokeColor: theme.textStroke,
        fontFamily: theme.fontFamily,
        updatedAt: now,
      };
    }

    if (el.type === 'sticky') {
      return {
        ...el,
        strokeColor: theme.stickyStroke,
        backgroundColor: theme.stickyBg,
        roughness: theme.roughness,
        fontFamily: theme.fontFamily,
        updatedAt: now,
      };
    }

    if (el.type === 'card') {
      return {
        ...el,
        strokeColor: theme.cardStroke,
        backgroundColor: theme.cardBg,
        fillStyle: theme.fillStyle,
        roughness: theme.roughness,
        roundness: theme.roundness,
        fontFamily: theme.fontFamily,
        updatedAt: now,
      };
    }

    if (el.type === 'table') {
      return {
        ...el,
        strokeColor: theme.tableStroke,
        backgroundColor: theme.tableBg,
        fillStyle: 'solid',
        roughness: 0,
        fontFamily: theme.fontFamily,
        updatedAt: now,
      };
    }

    if (el.type === 'frame') {
      return {
        ...el,
        strokeColor: theme.frameStroke,
        backgroundColor: theme.frameBg,
        fontFamily: theme.fontFamily,
        updatedAt: now,
      };
    }

    const fill = theme.shapeFills[shapeIndex % theme.shapeFills.length];
    shapeIndex += 1;
    return {
      ...el,
      strokeColor: theme.shapeStroke,
      backgroundColor: fill,
      fillStyle: theme.fillStyle,
      strokeWidth: theme.strokeWidth,
      roughness: theme.roughness,
      roundness: theme.roundness,
      fontFamily: theme.fontFamily,
      updatedAt: now,
    };
  });
}

/**
 * Resets unlocked elements in scope back to Lumina's clean default palette & typography.
 */
export function resetElementsToDefaultStyle(
  elements: DrawElement[],
  selectedIds: Set<string>,
  scope: 'selection' | 'board'
): DrawElement[] {
  const now = Date.now();
  return elements.map((el) => {
    if (el.isLocked) return el;
    if (scope === 'selection' && !selectedIds.has(el.id)) return el;
    if (el.type === 'image') return el;

    if (el.type === 'arrow' || el.type === 'line' || el.type === 'freedraw') {
      return {
        ...el,
        strokeColor: '#181b20',
        strokeWidth: 2,
        roughness: 0,
        fontFamily: 'sans',
        updatedAt: now,
      };
    }

    if (el.type === 'text') {
      return {
        ...el,
        strokeColor: '#181b20',
        fontFamily: 'sans',
        updatedAt: now,
      };
    }

    if (el.type === 'sticky') {
      return {
        ...el,
        strokeColor: '#d97706',
        backgroundColor: '#fef3c7',
        roughness: 0,
        fontFamily: 'sans',
        updatedAt: now,
      };
    }

    if (el.type === 'card') {
      return {
        ...el,
        strokeColor: '#2563eb',
        backgroundColor: 'transparent',
        fillStyle: 'tint',
        roughness: 0,
        roundness: 'round',
        fontFamily: 'sans',
        updatedAt: now,
      };
    }

    if (el.type === 'table') {
      return {
        ...el,
        strokeColor: '#334155',
        backgroundColor: '#ffffff',
        fillStyle: 'solid',
        roughness: 0,
        fontFamily: 'sans',
        updatedAt: now,
      };
    }

    if (el.type === 'frame') {
      return {
        ...el,
        strokeColor: '#94a3b8',
        backgroundColor: 'transparent',
        fontFamily: 'sans',
        updatedAt: now,
      };
    }

    return {
      ...el,
      strokeColor: '#181b20',
      backgroundColor: 'transparent',
      fillStyle: 'tint',
      strokeWidth: 2,
      roughness: 0,
      roundness: 'round',
      fontFamily: 'sans',
      updatedAt: now,
    };
  });
}

export interface CanvasTextMatch {
  id: string;
  elementId: string;
  elementType: DrawElement['type'];
  field: 'text' | 'cardTitle' | 'cardSource' | 'tableCell';
  row?: number;
  col?: number;
  preview: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsQuery(haystack: string | undefined, query: string, caseSensitive: boolean): boolean {
  if (!haystack || !query) return false;
  return caseSensitive
    ? haystack.includes(query)
    : haystack.toLowerCase().includes(query.toLowerCase());
}

function replaceTextValue(
  source: string,
  query: string,
  replacement: string,
  caseSensitive: boolean
): { value: string; count: number } {
  if (!query) return { value: source, count: 0 };
  const rx = new RegExp(escapeRegExp(query), caseSensitive ? 'g' : 'gi');
  let count = 0;
  const value = source.replace(rx, () => {
    count += 1;
    return replacement;
  });
  return { value, count };
}

export function findMatchesInElements(
  elements: DrawElement[],
  rawQuery: string,
  caseSensitive = false
): CanvasTextMatch[] {
  const query = rawQuery.trim();
  if (!query) return [];
  const matches: CanvasTextMatch[] = [];

  for (const el of elements) {
    if (el.isHidden) continue;

    if (el.type === 'table' && Array.isArray(el.tableData)) {
      el.tableData.forEach((rowArr, rIdx) => {
        if (!Array.isArray(rowArr)) return;
        rowArr.forEach((cell, cIdx) => {
          if (containsQuery(cell, query, caseSensitive)) {
            matches.push({
              id: `${el.id}:cell:${rIdx}:${cIdx}`,
              elementId: el.id,
              elementType: el.type,
              field: 'tableCell',
              row: rIdx,
              col: cIdx,
              preview: cell.trim().slice(0, 72),
            });
          }
        });
      });
    }

    if (containsQuery(el.cardTitle, query, caseSensitive)) {
      matches.push({
        id: `${el.id}:cardTitle`,
        elementId: el.id,
        elementType: el.type,
        field: 'cardTitle',
        preview: (el.cardTitle ?? '').trim().slice(0, 72),
      });
    }

    if (containsQuery(el.cardSource, query, caseSensitive)) {
      matches.push({
        id: `${el.id}:cardSource`,
        elementId: el.id,
        elementType: el.type,
        field: 'cardSource',
        preview: (el.cardSource ?? '').trim().slice(0, 72),
      });
    }

    if (containsQuery(el.text, query, caseSensitive)) {
      matches.push({
        id: `${el.id}:text`,
        elementId: el.id,
        elementType: el.type,
        field: 'text',
        preview: (el.text ?? '').trim().slice(0, 72),
      });
    }
  }

  return matches;
}

export function replaceSingleMatchInElements(
  elements: DrawElement[],
  match: CanvasTextMatch,
  rawQuery: string,
  replacement: string,
  caseSensitive = false
): { elements: DrawElement[]; replaced: boolean } {
  const query = rawQuery.trim();
  if (!query) return { elements, replaced: false };
  const now = Date.now();
  let replaced = false;

  const next = elements.map((el) => {
    if (el.id !== match.elementId || el.isLocked) return el;

    if (match.field === 'tableCell' && match.row !== undefined && match.col !== undefined && Array.isArray(el.tableData)) {
      const targetRow = el.tableData[match.row];
      if (!targetRow || targetRow[match.col] === undefined) return el;
      const res = replaceTextValue(targetRow[match.col], query, replacement, caseSensitive);
      if (res.count === 0) return el;
      replaced = true;
      const nextData = el.tableData.map((r, rIdx) =>
        rIdx === match.row ? r.map((c, cIdx) => (cIdx === match.col ? res.value : c)) : r
      );
      return { ...el, tableData: nextData, updatedAt: now };
    }

    if (match.field === 'cardTitle' && el.cardTitle) {
      const res = replaceTextValue(el.cardTitle, query, replacement, caseSensitive);
      if (res.count === 0) return el;
      replaced = true;
      return { ...el, cardTitle: res.value, updatedAt: now };
    }

    if (match.field === 'cardSource' && el.cardSource) {
      const res = replaceTextValue(el.cardSource, query, replacement, caseSensitive);
      if (res.count === 0) return el;
      replaced = true;
      return { ...el, cardSource: res.value, updatedAt: now };
    }

    if (match.field === 'text' && el.text) {
      const res = replaceTextValue(el.text, query, replacement, caseSensitive);
      if (res.count === 0) return el;
      replaced = true;
      return { ...el, text: res.value, updatedAt: now };
    }

    return el;
  });

  return { elements: next, replaced };
}

export function replaceAllMatchesInElements(
  elements: DrawElement[],
  rawQuery: string,
  replacement: string,
  caseSensitive = false
): { elements: DrawElement[]; replacedCount: number } {
  const query = rawQuery.trim();
  if (!query) return { elements, replacedCount: 0 };
  const now = Date.now();
  let replacedCount = 0;

  const next = elements.map((el) => {
    if (el.isHidden || el.isLocked) return el;
    let changed = false;
    let nextEl = el;

    if (el.type === 'table' && Array.isArray(el.tableData)) {
      let tableChanged = false;
      const nextData = el.tableData.map((rowArr) =>
        Array.isArray(rowArr)
          ? rowArr.map((cell) => {
              const res = replaceTextValue(cell, query, replacement, caseSensitive);
              if (res.count > 0) {
                tableChanged = true;
                replacedCount += res.count;
                return res.value;
              }
              return cell;
            })
          : rowArr
      );
      if (tableChanged) {
        changed = true;
        nextEl = { ...nextEl, tableData: nextData };
      }
    }

    if (nextEl.cardTitle) {
      const res = replaceTextValue(nextEl.cardTitle, query, replacement, caseSensitive);
      if (res.count > 0) {
        changed = true;
        replacedCount += res.count;
        nextEl = { ...nextEl, cardTitle: res.value };
      }
    }

    if (nextEl.cardSource) {
      const res = replaceTextValue(nextEl.cardSource, query, replacement, caseSensitive);
      if (res.count > 0) {
        changed = true;
        replacedCount += res.count;
        nextEl = { ...nextEl, cardSource: res.value };
      }
    }

    if (nextEl.text) {
      const res = replaceTextValue(nextEl.text, query, replacement, caseSensitive);
      if (res.count > 0) {
        changed = true;
        replacedCount += res.count;
        nextEl = { ...nextEl, text: res.value };
      }
    }

    return changed ? { ...nextEl, updatedAt: now } : el;
  });

  return { elements: next, replacedCount };
}
