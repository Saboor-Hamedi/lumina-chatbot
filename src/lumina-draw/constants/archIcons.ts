import { randomSeed, uid } from '../geometry/math';
import type { ArchitectureIconId, DrawElement } from '../types/draw';

export interface ArchIconPreset {
  id: ArchitectureIconId;
  label: string;
  category: 'AI & ML' | 'Backend' | 'Infra' | 'Client';
  defaultText: string;
  strokeColor: string;
  backgroundColor: string;
  /** Crisp 24×24 Lucide-style stroke SVG paths. */
  paths: string[];
}

export const ARCH_ICON_PRESETS: ArchIconPreset[] = [
  {
    id: 'llm',
    label: 'LLM Model',
    category: 'AI & ML',
    defaultText: 'LLM Engine',
    strokeColor: '#7c3aed',
    backgroundColor: '#ede9fe',
    paths: [
      'M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z',
      'M18 15l1 2.2L21 18l-2 1-1 2-1-2-2-1 2-.8L18 15z',
    ],
  },
  {
    id: 'agent',
    label: 'AI Agent',
    category: 'AI & ML',
    defaultText: 'AI Agent',
    strokeColor: '#2563eb',
    backgroundColor: '#dbeafe',
    paths: [
      'M12 8V4H8',
      'M5 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z',
      'M9 13v2',
      'M15 13v2',
      'M2 14h1',
      'M21 14h1',
    ],
  },
  {
    id: 'vector',
    label: 'Vector DB',
    category: 'AI & ML',
    defaultText: 'pgvector Index',
    strokeColor: '#0891b2',
    backgroundColor: '#cffafe',
    paths: [
      'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z',
      'M12 12l8-4.5',
      'M12 12v9',
      'M12 12L4 7.5',
    ],
  },
  {
    id: 'gpu',
    label: 'GPU / Compute',
    category: 'AI & ML',
    defaultText: 'GPU Worker',
    strokeColor: '#059669',
    backgroundColor: '#d1fae5',
    paths: [
      'M7 7h10v10H7z',
      'M10 10h4v4h-4z',
      'M9 3v4',
      'M15 3v4',
      'M9 17v4',
      'M15 17v4',
      'M3 9h4',
      'M3 15h4',
      'M17 9h4',
      'M17 15h4',
    ],
  },
  {
    id: 'database',
    label: 'Database',
    category: 'Backend',
    defaultText: 'PostgreSQL',
    strokeColor: '#2563eb',
    backgroundColor: '#dbeafe',
    paths: [
      'M4 6c0 1.66 3.58 3 8 3s8-1.34 8-3-3.58-3-8-3-8 1.34-8 3z',
      'M4 6v12c0 1.66 3.58 3 8 3s8-1.34 8-3V6',
      'M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3',
    ],
  },
  {
    id: 'api',
    label: 'API Service',
    category: 'Backend',
    defaultText: 'REST / RPC API',
    strokeColor: '#4f46e5',
    backgroundColor: '#e0e7ff',
    paths: [
      'M4 6h16a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z',
      'M4 14h16a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z',
      'M7 9h.01',
      'M7 17h.01',
    ],
  },
  {
    id: 'queue',
    label: 'Queue / Bus',
    category: 'Backend',
    defaultText: 'Event Queue',
    strokeColor: '#d97706',
    backgroundColor: '#fef3c7',
    paths: [
      'M3 6h12',
      'M3 12h18',
      'M3 18h12',
      'M17 8l4 4-4 4',
    ],
  },
  {
    id: 'cache',
    label: 'Cache',
    category: 'Backend',
    defaultText: 'Redis Cache',
    strokeColor: '#dc2626',
    backgroundColor: '#fee2e2',
    paths: [
      'M13 2L4 14h7l-1 8 9-12h-7l1-8z',
    ],
  },
  {
    id: 'pipeline',
    label: 'Pipeline',
    category: 'Backend',
    defaultText: 'ETL Pipeline',
    strokeColor: '#0284c7',
    backgroundColor: '#e0f2fe',
    paths: [
      'M6 3v12',
      'M6 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
      'M18 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
      'M6 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
      'M18 10c0 4-3 6-12 6',
    ],
  },
  {
    id: 'cloud',
    label: 'Cloud',
    category: 'Infra',
    defaultText: 'Cloud Cluster',
    strokeColor: '#0284c7',
    backgroundColor: '#e0f2fe',
    paths: [
      'M17.5 19H9a5 5 0 1 1 .9-9.92A6 6 0 0 1 21 11.5a4.5 4.5 0 0 1-3.5 7.5z',
    ],
  },
  {
    id: 'storage',
    label: 'File Vault',
    category: 'Infra',
    defaultText: 'Local Vault',
    strokeColor: '#475569',
    backgroundColor: '#f1f5f9',
    paths: [
      'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z',
    ],
  },
  {
    id: 'auth',
    label: 'Auth / Key',
    category: 'Infra',
    defaultText: 'Auth Guard',
    strokeColor: '#b45309',
    backgroundColor: '#fef3c7',
    paths: [
      'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
      'M9.5 12l2 2 3.5-4',
    ],
  },
  {
    id: 'browser',
    label: 'Desktop / UI',
    category: 'Client',
    defaultText: 'Client App',
    strokeColor: '#334155',
    backgroundColor: '#f1f5f9',
    paths: [
      'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5z',
      'M3 9h18',
      'M7 6h.01',
      'M10 6h.01',
    ],
  },
  {
    id: 'user',
    label: 'User / Actor',
    category: 'Client',
    defaultText: 'Researcher',
    strokeColor: '#0f766e',
    backgroundColor: '#ccfbf1',
    paths: [
      'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
      'M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
    ],
  },
];

const ARCH_ICON_MAP = new Map<ArchitectureIconId, ArchIconPreset>(
  ARCH_ICON_PRESETS.map((p) => [p.id, p])
);

export function getArchIconPreset(id?: ArchitectureIconId): ArchIconPreset | undefined {
  return id ? ARCH_ICON_MAP.get(id) : undefined;
}

/** Render a razor-sharp vector architecture icon directly onto Canvas2D. */
export function drawArchIconCanvas(
  ctx: CanvasRenderingContext2D,
  iconId: ArchitectureIconId,
  cx: number,
  cy: number,
  size: number,
  color: string
) {
  const preset = ARCH_ICON_MAP.get(iconId);
  if (!preset) return;
  const scale = size / 24;

  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(scale, scale);
  ctx.strokeStyle = color;
  ctx.fillStyle = 'none';
  ctx.lineWidth = 1.85;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);

  for (const d of preset.paths) {
    if (typeof Path2D !== 'undefined') {
      ctx.stroke(new Path2D(d));
    }
  }
  ctx.restore();
}

/** Generate clean vector SVG markup for an architecture icon during SVG export. */
export function buildArchIconSvgMarkup(
  iconId: ArchitectureIconId,
  cx: number,
  cy: number,
  size: number,
  color: string
): string {
  const preset = ARCH_ICON_MAP.get(iconId);
  if (!preset) return '';
  const scale = size / 24;
  const tx = (cx - size / 2).toFixed(1);
  const ty = (cy - size / 2).toFixed(1);
  const pathNodes = preset.paths
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" />`
    )
    .join('');
  return `<g transform="translate(${tx} ${ty}) scale(${scale.toFixed(4)})">${pathNodes}</g>`;
}

/** Create a crisp architecture node ready to drop at (centerX, centerY). */
export function createArchIconElement(
  preset: ArchIconPreset,
  centerX: number,
  centerY: number
): DrawElement {
  const width = 148;
  const height = 84;
  return {
    id: uid(),
    type: 'rectangle',
    name: preset.label,
    iconName: preset.id,
    x: Math.round(centerX - width / 2),
    y: Math.round(centerY - height / 2),
    width,
    height,
    angle: 0,
    seed: randomSeed(),
    strokeColor: preset.strokeColor,
    backgroundColor: preset.backgroundColor,
    fillStyle: 'tint',
    strokeWidth: 1.75,
    strokeStyle: 'solid',
    roughness: 0,
    roundness: 'round',
    opacity: 100,
    text: preset.defaultText,
    fontFamily: 'sans',
    fontSize: 13.5,
    textAlign: 'center',
    updatedAt: Date.now(),
  };
}
