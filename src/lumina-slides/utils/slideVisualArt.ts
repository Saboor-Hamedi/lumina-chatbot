import { getSlideTemplate } from '../data/slideTemplates.ts';
import type { SlideTemplateId } from '../slideTypes.ts';

type VisualTheme = 'network' | 'analytics' | 'architecture' | 'orbital' | 'editorial' | 'landscape';

function hashStr(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function pickVisualTheme(prompt: string, seed: number): VisualTheme {
  const p = prompt.toLowerCase();
  if (/\b(ai|neural|network|graph|agent|model|ml|brain|connect|node|cloud|api|system)\b/.test(p)) {
    return 'network';
  }
  if (/\b(metric|revenue|growth|chart|finance|market|kpi|roi|data|sales|cost|budget|trend|scale)\b/.test(p)) {
    return 'analytics';
  }
  if (/\b(architecture|platform|infra|stack|build|product|engine|security|code|software|pipeline)\b/.test(p)) {
    return 'architecture';
  }
  if (/\b(space|future|vision|global|world|strategy|orbit|energy|climate|quantum|science)\b/.test(p)) {
    return 'orbital';
  }
  if (/\b(nature|earth|ocean|mountain|travel|city|urban|sustain|green|forest|solar)\b/.test(p)) {
    return 'landscape';
  }
  const pool: VisualTheme[] = ['architecture', 'network', 'analytics', 'orbital', 'editorial', 'landscape'];
  return pool[seed % pool.length];
}

function hexAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(59,130,246,${alpha})`;
  return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${alpha})`;
}

/**
 * Generates a crisp, publication-grade 1200x900 editorial SVG artwork data URI
 * harmonised with the active presentation template palette. Used as an instant,
 * zero-dependency visual when a raster AI image API key is not configured or
 * while authoring offline — renders razor-sharp in both browser and 1920x1080 PDF.
 */
export function buildEditorialSlideVisualUrl(
  prompt: string,
  templateId: SlideTemplateId = 'obsidian-executive'
): string {
  const tpl = getSlideTemplate(templateId);
  const seed = hashStr(prompt || templateId);
  const theme = pickVisualTheme(prompt, seed);

  const bgA = tpl.bg;
  const bgB = tpl.bgSecondary;
  const acc = tpl.accent;
  const acc2 = tpl.accentSecondary;
  const ink = tpl.titleColor;
  const muted = tpl.mutedColor;
  const softLine = hexAlpha(ink, tpl.isDark ? 0.14 : 0.12);
  const softFill = hexAlpha(acc, tpl.isDark ? 0.16 : 0.11);
  const softFill2 = hexAlpha(acc2, tpl.isDark ? 0.2 : 0.14);

  let body = '';

  if (theme === 'network') {
    const pts = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2 + (seed % 7) * 0.2;
      const r = i % 3 === 0 ? 290 : i % 2 === 0 ? 195 : 105;
      return {
        x: Math.round(600 + Math.cos(a) * r * 1.25),
        y: Math.round(450 + Math.sin(a) * r * 0.95),
        rad: i % 3 === 0 ? 14 : i % 2 === 0 ? 9 : 6,
        hi: i % 3 === 0,
      };
    });
    const edges: string[] = [];
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
        if (d < 340) {
          edges.push(
            `<line x1="${pts[i].x}" y1="${pts[i].y}" x2="${pts[j].x}" y2="${pts[j].y}" stroke="${hexAlpha(
              acc,
              0.34
            )}" stroke-width="${d < 200 ? 2 : 1.2}" />`
          );
        }
      }
    }
    const nodes = pts
      .map(
        (p) =>
          `<circle cx="${p.x}" cy="${p.y}" r="${p.rad + 12}" fill="${hexAlpha(
            p.hi ? acc : acc2,
            0.14
          )}" />` +
          `<circle cx="${p.x}" cy="${p.y}" r="${p.rad}" fill="${p.hi ? acc : bgB}" stroke="${
            p.hi ? ink : acc
          }" stroke-width="2.5" />`
      )
      .join('');
    body = `
      <circle cx="600" cy="450" r="340" fill="none" stroke="${softLine}" stroke-width="1.2" stroke-dasharray="6 10" />
      <circle cx="600" cy="450" r="215" fill="none" stroke="${softLine}" stroke-width="1.2" />
      <circle cx="600" cy="450" r="90" fill="${softFill}" stroke="${acc}" stroke-width="2" />
      ${edges.join('')}
      ${nodes}
      <circle cx="600" cy="450" r="24" fill="${acc}" />
      <circle cx="600" cy="450" r="10" fill="${bgA}" />
    `;
  } else if (theme === 'analytics') {
    const bars = [0.34, 0.48, 0.43, 0.62, 0.58, 0.77, 0.72, 0.91].map((v, idx) => {
      const h = Math.round(v * 430);
      const x = 165 + idx * 112;
      const y = 710 - h;
      const isPeak = idx >= 6;
      return `<rect x="${x}" y="${y}" width="64" height="${h}" rx="12" fill="${
        isPeak ? acc : softFill2
      }" stroke="${isPeak ? acc : hexAlpha(acc, 0.45)}" stroke-width="2" />`;
    });
    const curvePts = [
      [197, 565],
      [309, 495],
      [421, 515],
      [533, 415],
      [645, 435],
      [757, 330],
      [869, 345],
      [981, 240],
    ];
    const pathD = curvePts
      .map((pt, i) => (i === 0 ? `M ${pt[0]} ${pt[1]}` : `L ${pt[0]} ${pt[1]}`))
      .join(' ');
    const dots = curvePts
      .map(
        (pt, i) =>
          `<circle cx="${pt[0]}" cy="${pt[1]}" r="${i === 7 ? 11 : 7}" fill="${bgA}" stroke="${acc}" stroke-width="3.5" />`
      )
      .join('');
    body = `
      ${[240, 360, 480, 600, 710]
        .map((y) => `<line x1="120" y1="${y}" x2="1080" y2="${y}" stroke="${softLine}" stroke-width="1.2" />`)
        .join('')}
      ${bars.join('')}
      <path d="${pathD} L 981 710 L 197 710 Z" fill="url(#areaGrad)" />
      <path d="${pathD}" fill="none" stroke="${acc}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" />
      ${dots}
    `;
  } else if (theme === 'architecture') {
    body = `
      <g transform="translate(600, 460)">
        <polygon points="0,-270 360,-90 0,90 -360,-90" fill="${softFill}" stroke="${acc}" stroke-width="2.5" />
        <polygon points="0,-165 360,15 0,195 -360,15" fill="${softFill2}" stroke="${hexAlpha(acc2, 0.7)}" stroke-width="2" />
        <polygon points="0,-60 360,120 0,300 -360,120" fill="${hexAlpha(ink, tpl.isDark ? 0.08 : 0.06)}" stroke="${softLine}" stroke-width="2" />
        <line x1="0" y1="-270" x2="0" y2="300" stroke="${hexAlpha(acc, 0.4)}" stroke-width="1.5" stroke-dasharray="8 8" />
        <rect x="-86" y="-215" width="172" height="58" rx="14" fill="${bgA}" stroke="${acc}" stroke-width="2.5" />
        <rect x="-54" y="-194" width="108" height="14" rx="7" fill="${acc}" />
        <circle cx="-210" cy="-90" r="14" fill="${acc}" />
        <circle cx="210" cy="-90" r="14" fill="${acc2}" />
        <circle cx="0" cy="15" r="16" fill="${acc}" />
        <circle cx="-170" cy="120" r="12" fill="${muted}" />
        <circle cx="170" cy="120" r="12" fill="${acc}" />
      </g>
    `;
  } else if (theme === 'orbital') {
    body = `
      <circle cx="600" cy="450" r="330" fill="none" stroke="${softLine}" stroke-width="1.5" />
      <ellipse cx="600" cy="450" rx="430" ry="155" transform="rotate(-18 600 450)" fill="none" stroke="${hexAlpha(
        acc,
        0.55
      )}" stroke-width="2.5" />
      <ellipse cx="600" cy="450" rx="340" ry="125" transform="rotate(24 600 450)" fill="none" stroke="${hexAlpha(
        acc2,
        0.48
      )}" stroke-width="2" stroke-dasharray="10 10" />
      <circle cx="600" cy="450" r="136" fill="url(#orbGrad)" stroke="${acc}" stroke-width="2.5" />
      <circle cx="600" cy="450" r="56" fill="${bgA}" stroke="${hexAlpha(ink, 0.3)}" stroke-width="2" />
      <circle cx="240" cy="340" r="26" fill="${acc}" />
      <circle cx="935" cy="545" r="18" fill="${acc2}" />
      <circle cx="770" cy="215" r="14" fill="${ink}" opacity="0.7" />
    `;
  } else if (theme === 'landscape') {
    body = `
      <circle cx="840" cy="240" r="105" fill="url(#orbGrad)" />
      <circle cx="840" cy="240" r="58" fill="${acc}" opacity="0.88" />
      <path d="M 0 620 Q 240 420 480 540 T 960 470 L 1200 520 L 1200 900 L 0 900 Z" fill="${softFill2}" />
      <path d="M 0 690 Q 320 520 620 630 T 1200 560 L 1200 900 L 0 900 Z" fill="${softFill}" stroke="${hexAlpha(
        acc,
        0.5
      )}" stroke-width="2" />
      <path d="M 0 770 Q 360 660 720 755 T 1200 710 L 1200 900 L 0 900 Z" fill="${hexAlpha(
        acc,
        tpl.isDark ? 0.28 : 0.22
      )}" />
    `;
  } else {
    // Editorial Swiss Bauhaus composition
    body = `
      <rect x="140" y="130" width="420" height="420" rx="28" fill="${softFill}" stroke="${acc}" stroke-width="2.5" />
      <circle cx="760" cy="360" r="215" fill="url(#orbGrad)" stroke="${hexAlpha(acc2, 0.65)}" stroke-width="2.5" />
      <rect x="330" y="340" width="490" height="390" rx="28" fill="${bgA}" fill-opacity="0.82" stroke="${softLine}" stroke-width="2" />
      <rect x="390" y="410" width="120" height="14" rx="7" fill="${acc}" />
      <rect x="390" y="454" width="350" height="22" rx="11" fill="${hexAlpha(ink, 0.2)}" />
      <rect x="390" y="496" width="270" height="22" rx="11" fill="${hexAlpha(ink, 0.14)}" />
      <rect x="390" y="574" width="160" height="100" rx="16" fill="${softFill}" stroke="${hexAlpha(acc, 0.45)}" stroke-width="2" />
      <rect x="574" y="574" width="186" height="100" rx="16" fill="${softFill2}" stroke="${hexAlpha(acc2, 0.45)}" stroke-width="2" />
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" width="1200" height="900">
    <defs>
      <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bgA}" />
        <stop offset="100%" stop-color="${bgB}" />
      </linearGradient>
      <radialGradient id="orbGrad" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="${acc}" stop-opacity="0.55" />
        <stop offset="100%" stop-color="${acc2}" stop-opacity="0.06" />
      </radialGradient>
      <linearGradient id="areaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${acc}" stop-opacity="0.28" />
        <stop offset="100%" stop-color="${acc}" stop-opacity="0" />
      </linearGradient>
      <pattern id="gridPat" width="60" height="60" patternUnits="userSpaceOnUse">
        <path d="M 60 0 L 0 0 0 60" fill="none" stroke="${softLine}" stroke-width="1" />
      </pattern>
    </defs>
    <rect width="1200" height="900" fill="url(#bgGrad)" />
    <rect width="1200" height="900" fill="url(#gridPat)" opacity="0.55" />
    ${body}
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
