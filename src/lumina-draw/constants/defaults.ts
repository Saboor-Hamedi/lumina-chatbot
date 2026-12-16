import type { StyleConfig, ToolId } from '../types/draw';

export const GRID_SIZE = 20;
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 5;
export const DEFAULT_INK_LIGHT = '#1e1e1e';
export const DEFAULT_INK_DARK = '#eceff4';

export interface ToolMeta {
  id: ToolId;
  label: string;
  shortcut: string;
  numericKey?: string;
}

export const TOOL_LIST: ToolMeta[] = [
  { id: 'hand', label: 'Hand (Pan)', shortcut: 'H' },
  { id: 'select', label: 'Selection', shortcut: 'V', numericKey: '1' },
  { id: 'rectangle', label: 'Rectangle', shortcut: 'R', numericKey: '2' },
  { id: 'diamond', label: 'Diamond', shortcut: 'D', numericKey: '3' },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'O', numericKey: '4' },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', numericKey: '5' },
  { id: 'line', label: 'Line', shortcut: 'L', numericKey: '6' },
  { id: 'freedraw', label: 'Draw', shortcut: 'P', numericKey: '7' },
  { id: 'text', label: 'Text', shortcut: 'T', numericKey: '8' },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', numericKey: '9' },
  { id: 'laser', label: 'Laser Pointer', shortcut: 'K', numericKey: '0' },
];

export const STROKE_SWATCHES: { value: string; label: string }[] = [
  { value: DEFAULT_INK_LIGHT, label: 'Ink' },
  { value: '#e03131', label: 'Crimson' },
  { value: '#2f9e44', label: 'Emerald' },
  { value: '#1971c2', label: 'Cobalt' },
  { value: '#f08c00', label: 'Amber' },
  { value: '#6741d9', label: 'Violet' },
];

export const FILL_SWATCHES: { value: string; label: string }[] = [
  { value: 'transparent', label: 'Transparent' },
  { value: '#ffc9c9', label: 'Soft Rose' },
  { value: '#b2f2bb', label: 'Mint' },
  { value: '#a5d8ff', label: 'Sky' },
  { value: '#ffec99', label: 'Sand' },
  { value: '#d0bfff', label: 'Lavender' },
];

export const DEFAULT_STYLE: StyleConfig = {
  strokeColor: DEFAULT_INK_LIGHT,
  backgroundColor: 'transparent',
  fillStyle: 'hachure',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 1,
  roundness: 'round',
  opacity: 100,
  fontFamily: 'hand',
  fontSize: 20,
  textAlign: 'center',
  startArrowhead: 'none',
  endArrowhead: 'arrow',
  elbowed: false,
};

/**
 * Resolve stored ink color dynamically for light or dark canvas surfaces so
 * default black strokes automatically read brightly in dark mode (and vice versa).
 */
export function resolveStrokeForTheme(color: string, isDark: boolean): string {
  const normalized = color.trim().toLowerCase();
  if (isDark && (normalized === '#1e1e1e' || normalized === '#000000' || normalized === '#181b20')) {
    return DEFAULT_INK_DARK;
  }
  if (!isDark && (normalized === '#eceff4' || normalized === '#ffffff' || normalized === '#f8fafc')) {
    return DEFAULT_INK_LIGHT;
  }
  return color;
}

const DARK_FILL_MAP: Record<string, string> = {
  '#ffc9c9': '#5c262b',
  '#b2f2bb': '#1f4d2e',
  '#a5d8ff': '#1d3b5c',
  '#ffec99': '#544318',
  '#d0bfff': '#3d2c66',
};

export function resolveBgForTheme(color: string, isDark: boolean): string {
  if (!color || color === 'transparent') return 'transparent';
  if (!isDark) return color;
  return DARK_FILL_MAP[color.toLowerCase()] ?? color;
}

export function getFontCss(family: StyleConfig['fontFamily'], fontSize: number): string {
  switch (family) {
    case 'hand':
      return `500 ${fontSize}px "Comic Sans MS", "Segoe Print", "Bradley Hand", "DM Sans", cursive, sans-serif`;
    case 'mono':
      return `500 ${fontSize}px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace`;
    case 'sans':
    default:
      return `500 ${fontSize}px "Plus Jakarta Sans", "DM Sans", -apple-system, sans-serif`;
  }
}
