/**
 * SlideMermaidRenderer
 * Renders real Mermaid v12 diagrams (`flowchart`, `sequenceDiagram`, `mindmap`,
 * `stateDiagram-v2`, `classDiagram`, `erDiagram`, `pie`, `gantt`, `timeline`,
 * `journey`) directly on Lumina Slides with Claude-grade visual polish:
 * - Semantic color-coded `classDef` roles (input, process, decision, data, output, warn)
 * - Soft node elevation shadows, rounded corners, sleek tinted `subgraph` cards
 * - Pill-badged edge labels that never collide with connectors
 * - Bold title + muted subtitle hierarchy matching the active slide template
 * - Subtle hover toolbar to flip `TD ↔ LR` or download the crisp SVG
 */

import { useEffect, useId, useMemo, useState } from 'react';
import { ArrowLeftRight, Download } from 'lucide-react';
import mermaid from 'mermaid';
import type { SlideTemplateSpec } from '../slideTypes';

let slideMermaidSeq = 0;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return `rgba(37, 99, 235, ${alpha})`;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Injects theme-aware semantic `classDef` definitions into flowcharts so every
 * diagram automatically supports `:::input`, `:::process`, `:::decision`,
 * `:::data`, `:::output`, and `:::warn` without verbose boilerplate from the LLM.
 */
function injectSemanticClassDefs(code: string, isDark: boolean, accent: string, titleColor: string): string {
  const isFlowchart = /^(?:flowchart|graph)\s+(?:LR|RL|TB|TD|BT)\b/i.test(code.trim());
  if (!isFlowchart) return code;
  if (/\bclassDef\s+(?:input|process|decision|data|output|warn)\b/i.test(code)) return code;

  const palette = isDark
    ? [
        `classDef input fill:#1E3A5F,stroke:#60A5FA,stroke-width:1.6px,color:#F8FAFC;`,
        `classDef process fill:${hexToRgba(accent, 0.24)},stroke:${accent},stroke-width:1.6px,color:#F8FAFC;`,
        `classDef decision fill:#452B0A,stroke:#FBBF24,stroke-width:1.6px,color:#FEF3C7;`,
        `classDef data fill:#0B3B3A,stroke:#2DD4BF,stroke-width:1.6px,color:#CCFBF1;`,
        `classDef output fill:#0A3622,stroke:#34D399,stroke-width:1.6px,color:#D1FAE5;`,
        `classDef warn fill:#4C1124,stroke:#FB7185,stroke-width:1.6px,color:#FFE4E6;`,
      ]
    : [
        `classDef input fill:#EFF6FF,stroke:#3B82F6,stroke-width:1.6px,color:#1E3A8A;`,
        `classDef process fill:${hexToRgba(accent, 0.12)},stroke:${accent},stroke-width:1.6px,color:${titleColor};`,
        `classDef decision fill:#FFFBEB,stroke:#D97706,stroke-width:1.6px,color:#78350F;`,
        `classDef data fill:#F0FDFA,stroke:#0D9488,stroke-width:1.6px,color:#134E4A;`,
        `classDef output fill:#ECFDF5,stroke:#059669,stroke-width:1.6px,color:#065F46;`,
        `classDef warn fill:#FFF1F2,stroke:#E11D48,stroke-width:1.6px,color:#881337;`,
      ];

  return `${code}\n${palette.join('\n')}`;
}

/**
 * Post-processes Mermaid's raw SVG string to add soft drop shadows, rounded
 * card geometry, pill edge labels, and clean typographic polish.
 */
function enhanceMermaidSvg(rawSvg: string, tpl: SlideTemplateSpec, filterId: string): string {
  const isDark = Boolean(tpl.isDark);
  const shadowColor = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.09)';
  const clusterFill = isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.025)';
  const clusterStroke = isDark ? 'rgba(255,255,255,0.20)' : hexToRgba(tpl.accent, 0.30);
  const edgeBg = isDark ? tpl.surface : '#FFFFFF';
  const edgeBorder = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)';
  const clusterLabelColor = isDark ? 'rgba(226,232,240,0.78)' : 'rgba(15,23,42,0.68)';

  const injectBlock = `
<defs>
  <filter id="${filterId}" x="-12%" y="-12%" width="124%" height="132%">
    <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="${shadowColor}" flood-opacity="1"/>
  </filter>
</defs>
<style>
  .node rect, .node circle, .node ellipse, .node polygon {
    filter: url(#${filterId});
    stroke-width: 1.6px !important;
  }
  .node rect { rx: 10px; ry: 10px; }
  .node .label, .nodeLabel {
    font-family: ${tpl.bodyFont || 'Inter, system-ui, sans-serif'} !important;
    line-height: 1.3 !important;
  }
  .cluster rect {
    rx: 14px !important;
    ry: 14px !important;
    fill: ${clusterFill} !important;
    stroke: ${clusterStroke} !important;
    stroke-width: 1.3px !important;
    stroke-dasharray: 5 4 !important;
  }
  .cluster-label .nodeLabel, .cluster-label span, .cluster-label text {
    font-size: 11px !important;
    font-weight: 700 !important;
    letter-spacing: 0.06em !important;
    text-transform: uppercase !important;
    fill: ${clusterLabelColor} !important;
    color: ${clusterLabelColor} !important;
  }
  .edgeLabel {
    background-color: ${edgeBg} !important;
    border: 1px solid ${edgeBorder} !important;
    border-radius: 999px !important;
    padding: 2px 8px !important;
    font-size: 11px !important;
    font-weight: 600 !important;
    box-shadow: 0 2px 6px ${shadowColor} !important;
  }
  .edgeLabel rect {
    fill: ${edgeBg} !important;
    stroke: ${edgeBorder} !important;
    rx: 999px !important;
    ry: 999px !important;
  }
  .flowchart-link {
    stroke-width: 1.8px !important;
    stroke-linecap: round !important;
  }
  @keyframes mmdFlowDash {
    to { stroke-dashoffset: -28; }
  }
  @keyframes mmdReveal {
    from { opacity: 0; transform: scale(0.975); }
    to { opacity: 1; transform: scale(1); }
  }
  svg {
    animation: mmdReveal 360ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  .edgePath path[style*="dasharray"],
  .flowchart-link[style*="dasharray"],
  .edge-pattern-dotted,
  .messageLine1 {
    stroke-dasharray: 8 6 !important;
    animation: mmdFlowDash 1.4s linear infinite !important;
  }
  @media (prefers-reduced-motion: reduce) {
    svg,
    .edgePath path[style*="dasharray"],
    .flowchart-link[style*="dasharray"],
    .edge-pattern-dotted,
    .messageLine1 {
      animation: none !important;
    }
  }
</style>`;

  return rawSvg.replace(/<svg\b([^>]*)>/i, (match) => `${match}${injectBlock}`);
}

export interface SlideMermaidRendererProps {
  code: string;
  tpl: SlideTemplateSpec;
  fallbackUrl?: string;
  alt?: string;
}

export function SlideMermaidRenderer({
  code,
  tpl,
  fallbackUrl,
  alt = 'Mermaid diagram',
}: SlideMermaidRendererProps) {
  const reactId = useId().replace(/[:]/g, '');
  const [svgMarkup, setSvgMarkup] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [flippedDir, setFlippedDir] = useState(false);

  const sanitizedBase = useMemo(() => {
    return code
      .replace(/^```(?:mermaid)?\s*/i, '')
      .replace(/```\s*$/i, '')
      .replace(/→/g, '-->')
      .replace(/⇒/g, '==>')
      .split(/\r?\n/)
      .map((line) =>
        line
          .replace(
            /^(\s*subgraph\s+)([A-Za-z0-9_ -]+?)(\s*\[.+?\]\s*)$/i,
            (_m, pre: string, idPart: string, labelPart: string) =>
              `${pre}${idPart.trim().replace(/\s+/g, '_')}${labelPart}`
          )
          .replace(/\[([^\]"()]*[:()][^\]"]*)\]/g, (_m, inner: string) => `["${inner.replace(/"/g, "'").trim()}"]`)
      )
      .join('\n')
      .trim();
  }, [code]);

  const isFlowchart = /^(?:flowchart|graph)\s+(?:LR|RL|TB|TD|BT)\b/i.test(sanitizedBase);

  const effectiveCode = useMemo(() => {
    if (!flippedDir || !isFlowchart) return sanitizedBase;
    return sanitizedBase.replace(/^(flowchart|graph)\s+(LR|RL|TB|TD|BT)\b/i, (_m, kw: string, dir: string) => {
      const upper = dir.toUpperCase();
      return `${kw} ${upper === 'LR' || upper === 'RL' ? 'TD' : 'LR'}`;
    });
  }, [flippedDir, isFlowchart, sanitizedBase]);

  useEffect(() => {
    if (!effectiveCode) {
      setSvgMarkup(null);
      setFailed(true);
      return;
    }

    let cancelled = false;
    const render = async () => {
      try {
        const isDark = Boolean(tpl.isDark);
        const primaryFill = isDark ? hexToRgba(tpl.accent, 0.22) : hexToRgba(tpl.accent, 0.13);
        const secondaryFill = isDark ? hexToRgba('#38BDF8', 0.18) : hexToRgba('#0EA5E9', 0.11);
        const tertiaryFill = isDark ? hexToRgba('#A78BFA', 0.18) : hexToRgba('#8B5CF6', 0.10);
        const clusterBg = isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.025)';
        const clusterBorder = isDark ? 'rgba(255,255,255,0.18)' : hexToRgba(tpl.accent, 0.30);
        const lineColor = isDark ? 'rgba(226,232,240,0.68)' : hexToRgba(tpl.titleColor, 0.55);

        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          fontFamily: tpl.bodyFont || 'Inter, system-ui, sans-serif',
          flowchart: {
            useMaxWidth: true,
            htmlLabels: true,
            curve: 'basis',
            padding: 18,
            nodeSpacing: 48,
            rankSpacing: 54,
          },
          sequence: {
            useMaxWidth: true,
            mirrorActors: false,
            actorMargin: 44,
            messageMargin: 32,
          },
          themeVariables: {
            darkMode: isDark,
            background: 'transparent',
            primaryColor: primaryFill,
            primaryTextColor: tpl.titleColor,
            primaryBorderColor: tpl.accent,
            secondaryColor: secondaryFill,
            secondaryTextColor: tpl.titleColor,
            secondaryBorderColor: isDark ? '#38BDF8' : '#0284C7',
            tertiaryColor: tertiaryFill,
            tertiaryTextColor: tpl.titleColor,
            tertiaryBorderColor: isDark ? '#A78BFA' : '#7C3AED',
            mainBkg: primaryFill,
            nodeBorder: tpl.accent,
            clusterBkg: clusterBg,
            clusterBorder,
            lineColor,
            textColor: tpl.textColor,
            titleColor: tpl.titleColor,
            edgeLabelBackground: isDark ? tpl.surface : '#FFFFFF',
            actorBkg: primaryFill,
            actorBorder: tpl.accent,
            actorTextColor: tpl.titleColor,
            signalColor: tpl.accent,
            signalTextColor: tpl.titleColor,
            pie1: tpl.accent,
            pie2: '#0EA5E9',
            pie3: '#10B981',
            pie4: '#F59E0B',
            pie5: '#8B5CF6',
            pie6: '#EC4899',
            pie7: '#14B8A6',
            pie8: '#64748B',
            pieStrokeColor: isDark ? '#0F172A' : '#FFFFFF',
            pieLegendTextColor: tpl.textColor,
            pieTitleTextColor: tpl.titleColor,
          },
        });

        const withRoles = injectSemanticClassDefs(effectiveCode, isDark, tpl.accent, tpl.titleColor);
        const seq = ++slideMermaidSeq;
        const id = `lumina-slide-mmd-${reactId}-${seq}`;
        const { svg } = await mermaid.render(id, withRoles);
        const polished = enhanceMermaidSvg(svg, tpl, `mmd-elev-${reactId}-${seq}`);
        if (!cancelled) {
          setSvgMarkup(polished);
          setFailed(false);
        }
      } catch {
        if (!cancelled) {
          setSvgMarkup(null);
          setFailed(true);
        }
      }
    };

    void render();
    return () => {
      cancelled = true;
    };
  }, [effectiveCode, reactId, tpl]);

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(alt || 'diagram').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 48)}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (svgMarkup) {
    return (
      <div className="relative w-full h-full group/mmd">
        <div
          role="img"
          aria-label={alt}
          className="w-full h-full flex items-center justify-center p-2 overflow-hidden select-none pointer-events-none [&>svg]:max-w-full [&>svg]:max-h-full [&>svg]:w-full [&>svg]:h-full"
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-2 right-2 z-20 flex items-center gap-1 opacity-0 group-hover/mmd:opacity-100 transition-opacity bg-[#0F172A]/85 text-white px-1.5 py-1 rounded-full border border-white/15 backdrop-blur-md shadow-lg"
        >
          {isFlowchart && (
            <button
              type="button"
              title="Toggle vertical / horizontal layout"
              onClick={() => setFlippedDir((v) => !v)}
              className="px-2 py-0.5 rounded-full text-[10.5px] font-medium hover:bg-white/15 inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span>Flip</span>
            </button>
          )}
          <button
            type="button"
            title="Download diagram as SVG"
            onClick={handleDownloadSvg}
            className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
          >
            <Download className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  }

  if (failed && fallbackUrl) {
    return (
      <img
        src={fallbackUrl}
        alt={alt}
        draggable={false}
        className="w-full h-full object-contain select-none"
      />
    );
  }

  if (fallbackUrl) {
    return (
      <img
        src={fallbackUrl}
        alt={alt}
        draggable={false}
        className="w-full h-full object-contain select-none"
      />
    );
  }

  return null;
}
