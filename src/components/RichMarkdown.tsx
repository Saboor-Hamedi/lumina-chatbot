import React, { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import mermaid from 'mermaid';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Globe,
  Image as ImageIcon,
  Maximize2,
  PenSquare,
  Play,
  Workflow,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { useTheme } from '../contexts/ThemeContext';
import { CodeBlockWrapper } from './CodeBlockWrapper';
import { DuckDbCodeBlock } from './DuckDbCodeBlock';
import { LuminaChartBlock } from './LuminaChartBlock';
import { MotionMediaRenderer } from './MotionMediaRenderer';
import type { GeneratedMediaItem } from '../types/lumina';

interface ExtractedMediaItem {
  kind: 'image' | 'video' | 'youtube';
  url: string;
  embedUrl?: string;
  thumbnailUrl?: string;
  title: string;
  host: string;
}

interface ExtractedLinkItem {
  url: string;
  title: string;
  host: string;
}

function safeParseHttpUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u;
  } catch {
    return null;
  }
}

function getYouTubeId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'm.youtube.com') {
    const v = url.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const match = url.pathname.match(/^\/(?:embed|shorts)\/([a-zA-Z0-9_-]{11})/);
    if (match) return match[1];
  }
  return null;
}

function isDirectVideoPath(pathname: string): boolean {
  return /\.(mp4|webm|ogg|mov)$/i.test(pathname);
}

function isDirectImagePath(pathname: string): boolean {
  return /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(pathname);
}

/**
 * Extracts images, videos (direct + YouTube), and external links from Markdown
 * so they can be showcased in clean max-3-column architectural grids.
 */
function extractRichAssets(markdown: string): {
  media: ExtractedMediaItem[];
  links: ExtractedLinkItem[];
} {
  const media: ExtractedMediaItem[] = [];
  const links: ExtractedLinkItem[] = [];
  const seenMedia = new Set<string>();
  const seenLinks = new Set<string>();

  // 1. Markdown Images ![alt](url)
  const imgRegex = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of markdown.matchAll(imgRegex)) {
    const alt = match[1]?.trim() || 'Visual reference';
    const parsed = safeParseHttpUrl(match[2] ?? '');
    if (!parsed || seenMedia.has(parsed.href)) continue;
    seenMedia.add(parsed.href);
    media.push({
      kind: 'image',
      url: parsed.href,
      title: alt,
      host: parsed.hostname.replace(/^www\./, ''),
    });
  }

  // 2. Markdown Links [label](url) (excluding images prefixed with !)
  const linkRegex = /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of markdown.matchAll(linkRegex)) {
    const label = match[1]?.trim() || 'Reference';
    const parsed = safeParseHttpUrl(match[2] ?? '');
    if (!parsed) continue;
    const host = parsed.hostname.replace(/^www\./, '');

    const ytId = getYouTubeId(parsed);
    if (ytId) {
      if (!seenMedia.has(parsed.href)) {
        seenMedia.add(parsed.href);
        media.push({
          kind: 'youtube',
          url: parsed.href,
          embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1`,
          thumbnailUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
          title: label,
          host: 'youtube.com',
        });
      }
      continue;
    }

    if (isDirectVideoPath(parsed.pathname)) {
      if (!seenMedia.has(parsed.href)) {
        seenMedia.add(parsed.href);
        media.push({
          kind: 'video',
          url: parsed.href,
          title: label,
          host,
        });
      }
      continue;
    }

    if (isDirectImagePath(parsed.pathname)) {
      if (!seenMedia.has(parsed.href)) {
        seenMedia.add(parsed.href);
        media.push({
          kind: 'image',
          url: parsed.href,
          title: label,
          host,
        });
      }
      continue;
    }

    if (!seenLinks.has(parsed.href)) {
      seenLinks.add(parsed.href);
      links.push({
        url: parsed.href,
        title: label,
        host,
      });
    }
  }

  return {
    media: media.slice(0, 9),
    links: links.slice(0, 9),
  };
}

/**
 * Best-effort sanitizer for common LLM Mermaid syntax mistakes (unquoted labels
 * containing parentheses/brackets/colons, curly quotes, CRLF, or markdown fences).
 */
function sanitizeMermaidSyntax(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/^\s*```(?:mermaid)?\s*\n?/i, '')
    .replace(/\n?\s*```\s*$/i, '')
    .split('\n')
    .map((line) => {
      // Quote unquoted flowchart node labels that contain () or [] or :
      return line.replace(
        /(\b[A-Za-z0-9_-]+)\[(?!["'])([^\]\n]*[():][^\]\n]*)\]/g,
        (_m, id: string, label: string) => `${id}["${label.replace(/"/g, "'")}"]`
      );
    })
    .join('\n')
    .trim();
}

let mermaidRenderSeq = 0;

const MermaidDiagram = memo(function MermaidDiagram({
  code,
  isStreaming,
}: {
  code: string;
  isStreaming?: boolean;
}) {
  const { resolvedTheme } = useTheme();
  const uniqueId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);
  const [svgMarkup, setSvgMarkup] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomScale, setZoomScale] = useState(1.25);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const zoomScaleRef = useRef(1.25);
  const panRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const touchPinchRef = useRef<{
    dist: number;
    scale: number;
    midX: number;
    midY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  useEffect(() => {
    zoomScaleRef.current = zoomScale;
  }, [zoomScale]);

  useEffect(() => {
    panRef.current = pan;
  }, [pan]);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setZoomOpen(false);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoomScale((s) => Math.min(5, Number((s * 1.2).toFixed(3))));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoomScale((s) => Math.max(0.3, Number((s / 1.2).toFixed(3))));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoomScale(1);
        setPan({ x: 0, y: 0 });
      }
    };

    // Capture-phase non-passive window wheel listener: catches Windows/macOS two-finger
    // trackpad pinch (ctrlKey=true), two-finger scroll, and mouse wheel before WebView2 swallows it.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rawY = e.deltaMode === 1 ? e.deltaY * 24 : e.deltaMode === 2 ? e.deltaY * 120 : e.deltaY;
      if (rawY === 0) return;
      const factor = e.ctrlKey || e.metaKey ? 0.015 : 0.0045;
      const clamped = Math.max(-180, Math.min(180, rawY));
      setZoomScale((s) => {
        const next = s * Math.exp(-clamped * factor);
        return Math.max(0.3, Math.min(5, Number(next.toFixed(3))));
      });
    };

    // Native non-passive Touch events for touchscreen laptops & tablets (two-finger pinch + pan)
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const [a, b] = [e.touches[0], e.touches[1]];
        touchPinchRef.current = {
          dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
          scale: zoomScaleRef.current,
          midX: (a.clientX + b.clientX) / 2,
          midY: (a.clientY + b.clientY) / 2,
          origPanX: panRef.current.x,
          origPanY: panRef.current.y,
        };
        dragRef.current = null;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && touchPinchRef.current) {
        e.preventDefault();
        const [a, b] = [e.touches[0], e.touches[1]];
        const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        const midX = (a.clientX + b.clientX) / 2;
        const midY = (a.clientY + b.clientY) / 2;
        if (touchPinchRef.current.dist > 0) {
          const next = touchPinchRef.current.scale * (dist / touchPinchRef.current.dist);
          setZoomScale(Math.max(0.3, Math.min(5, Number(next.toFixed(3)))));
        }
        setPan({
          x: touchPinchRef.current.origPanX + (midX - touchPinchRef.current.midX),
          y: touchPinchRef.current.origPanY + (midY - touchPinchRef.current.midY),
        });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) touchPinchRef.current = null;
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    window.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('wheel', onWheel, true);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [zoomOpen]);

  useEffect(() => {
    if (showSource || isStreaming) return;
    const trimmed = code.trim();
    if (!trimmed) return;
    let cancelled = false;

    const renderGraph = async () => {
      try {
        const isDark = resolvedTheme === 'dark';
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          fontFamily: 'DM Sans, sans-serif',
          flowchart: { curve: 'basis', htmlLabels: true, padding: 14 },
          themeVariables: isDark
            ? {
                darkMode: true,
                background: '#11141A',
                primaryColor: '#1E3A8A',
                primaryTextColor: '#F8FAFC',
                primaryBorderColor: '#60A5FA',
                secondaryColor: '#065F46',
                secondaryTextColor: '#ECFDF5',
                secondaryBorderColor: '#34D399',
                tertiaryColor: '#4C1D95',
                tertiaryTextColor: '#F5F3FF',
                tertiaryBorderColor: '#A78BFA',
                lineColor: '#94A3B8',
                textColor: '#E2E8F0',
                mainBkg: '#1E293B',
                nodeBorder: '#60A5FA',
                clusterBkg: '#161B26',
                clusterBorder: '#475569',
                titleColor: '#F8FAFC',
                edgeLabelBackground: '#1E293B',
                actorBkg: '#1E3A8A',
                actorBorder: '#60A5FA',
                actorTextColor: '#F8FAFC',
                signalColor: '#93C5FD',
                pie1: '#3B82F6',
                pie2: '#10B981',
                pie3: '#8B5CF6',
                pie4: '#F59E0B',
                pie5: '#EC4899',
                pie6: '#06B6D4',
                pie7: '#F97316',
                pie8: '#84CC16',
              }
            : {
                darkMode: false,
                background: '#F8F9FB',
                primaryColor: '#DBEAFE',
                primaryTextColor: '#1E3A8A',
                primaryBorderColor: '#2563EB',
                secondaryColor: '#D1FAE5',
                secondaryTextColor: '#065F46',
                secondaryBorderColor: '#059669',
                tertiaryColor: '#EDE9FE',
                tertiaryTextColor: '#4C1D95',
                tertiaryBorderColor: '#7C3AED',
                lineColor: '#475569',
                textColor: '#0F172A',
                mainBkg: '#EFF6FF',
                nodeBorder: '#2563EB',
                clusterBkg: '#F1F5F9',
                clusterBorder: '#94A3B8',
                titleColor: '#0F172A',
                edgeLabelBackground: '#FFFFFF',
                actorBkg: '#DBEAFE',
                actorBorder: '#2563EB',
                actorTextColor: '#1E3A8A',
                signalColor: '#2563EB',
                pie1: '#2563EB',
                pie2: '#059669',
                pie3: '#7C3AED',
                pie4: '#D97706',
                pie5: '#DB2777',
                pie6: '#0891B2',
                pie7: '#EA580C',
                pie8: '#65A30D',
              },
        });

        const renderId = `lumina-mmd-${uniqueId}-${++mermaidRenderSeq}`;
        let svg: string;
        try {
          ({ svg } = await mermaid.render(renderId, trimmed));
        } catch {
          const sanitized = sanitizeMermaidSyntax(trimmed);
          const retryId = `lumina-mmd-${uniqueId}-${++mermaidRenderSeq}`;
          ({ svg } = await mermaid.render(retryId, sanitized));
        }
        if (!cancelled) {
          setSvgMarkup(svg);
          setRenderError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setSvgMarkup(null);
          setRenderError(err instanceof Error ? err.message : 'Unable to render diagram');
        }
      }
    };

    void renderGraph();
    return () => {
      cancelled = true;
    };
  }, [code, resolvedTheme, showSource, uniqueId, isStreaming]);

  const copyCode = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const downloadSvg = () => {
    if (!svgMarkup) return;
    try {
      const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'lumina-diagram.svg';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore fallback error
    }
  };

  const openInCanvas = () => {
    window.dispatchEvent(new CustomEvent('lumina:open-mermaid-in-canvas', { detail: { code } }));
  };

  return (
    <div className="my-4 rounded-[13px] border border-black/[0.085] dark:border-white/[0.085] bg-[#FAFBFD] dark:bg-[#0F121B] overflow-hidden shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-[0_8px_22px_-8px_rgba(0,0,0,0.5)]">
      <div className="h-9 px-3.5 border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F2F5FA] dark:bg-[#161B26] flex items-center justify-between gap-2 text-[11px] font-mono text-[#525A69] dark:text-[#94A3B8]">
        <span className="inline-flex items-center gap-1.5 font-sans font-medium text-[#181B20] dark:text-[#E6EAF2]">
          <Workflow className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
          <span>Diagram</span>
        </span>
        <div className="flex items-center gap-1">
          {!isStreaming && (
            <button
              type="button"
              onClick={openInCanvas}
              className="h-6 px-2 rounded-[6px] bg-[#2563EB]/[0.1] dark:bg-[#60A5FA]/[0.15] hover:bg-[#2563EB]/[0.18] dark:hover:bg-[#60A5FA]/[0.24] text-[#1D4ED8] dark:text-[#93C5FD] inline-flex items-center gap-1 font-sans text-[11px] font-medium transition-colors cursor-pointer"
              title="Insert this Mermaid diagram directly onto your Lumina Canvas"
            >
              <PenSquare className="w-3 h-3" />
              <span>Open in Canvas</span>
            </button>
          )}
          {svgMarkup && !isStreaming && (
            <button
              type="button"
              onClick={downloadSvg}
              data-lumina-tooltip="Download SVG"
              aria-label="Download SVG"
              className="w-6 h-6 rounded-[6px] inline-flex items-center justify-center hover:bg-black/[0.055] dark:hover:bg-white/[0.08] text-[#374151] dark:text-[#CBD5E1] transition-colors cursor-pointer"
            >
              <Download className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSource((v) => !v)}
            className="h-6 px-2 rounded-[6px] inline-flex items-center gap-1 hover:bg-black/[0.055] dark:hover:bg-white/[0.08] text-[#374151] dark:text-[#CBD5E1] font-sans text-[11px] font-medium transition-colors cursor-pointer"
          >
            <Code2 className="w-3 h-3" />
            <span>{showSource ? 'Preview' : 'Source'}</span>
          </button>
          <button
            type="button"
            onClick={copyCode}
            className={`h-6 px-2 rounded-[6px] inline-flex items-center gap-1 font-sans text-[11px] font-medium transition-colors cursor-pointer ${
              copied
                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                : 'hover:bg-black/[0.055] dark:hover:bg-white/[0.08] text-[#374151] dark:text-[#CBD5E1]'
            }`}
          >
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {showSource || isStreaming ? (
        <pre className="p-3.5 text-xs font-mono text-[#1E2430] dark:text-[#D7DCE5] overflow-x-auto leading-relaxed">
          <code>{code}</code>
        </pre>
      ) : renderError ? (
        <div className="p-3.5 space-y-2">
          <p className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
            Diagram preview error: {renderError}
          </p>
          <pre className="text-xs font-mono text-[#1E2430] dark:text-[#D7DCE5] overflow-x-auto leading-relaxed">
            <code>{code}</code>
          </pre>
        </div>
      ) : svgMarkup ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            setZoomScale(1.25);
            setPan({ x: 0, y: 0 });
            setZoomOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setZoomScale(1.25);
              setPan({ x: 0, y: 0 });
              setZoomOpen(true);
            }
          }}
          title="Click to zoom diagram"
          className="group relative p-4 overflow-x-auto flex items-center justify-center min-h-[96px] cursor-zoom-in [&_svg]:max-w-full [&_svg]:h-auto"
        >
          <div dangerouslySetInnerHTML={{ __html: svgMarkup }} />
          <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/70 text-white">
            <ZoomIn className="w-3 h-3" />
            <span>Zoom</span>
          </span>
        </div>
      ) : (
        <div className="p-4 flex items-center justify-center min-h-[96px] text-xs font-mono text-[#6B7280] dark:text-[#8E95A5]">
          Rendering diagram…
        </div>
      )}

      {zoomOpen &&
        svgMarkup &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{ touchAction: 'none' }}
            className="lumina-backdrop-enter fixed inset-0 z-[100] bg-black/68 backdrop-blur-[4px] flex items-center justify-center p-5"
            onClick={() => setZoomOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Zoomed Mermaid diagram"
          >
            <div
              style={{ touchAction: 'none' }}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                if (e.pointerType === 'touch') return; // Handled by native touchstart/touchmove
                e.currentTarget.setPointerCapture(e.pointerId);
                dragRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: pan.x,
                  origY: pan.y,
                };
              }}
              onPointerMove={(e) => {
                if (!dragRef.current) return;
                setPan({
                  x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
                  y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
                });
              }}
              onPointerUp={() => {
                dragRef.current = null;
              }}
              onPointerCancel={() => {
                dragRef.current = null;
              }}
              className="lumina-modal-enter relative max-w-6xl w-full h-[88vh] rounded-[18px] bg-[#F8F9FB] dark:bg-[#11141A] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing select-none"
            >
              {/* Integrated floating controls */}
              <div className="absolute top-3 right-3 z-10 inline-flex items-center gap-1 p-1 rounded-full bg-white/92 dark:bg-[#1A1E29]/92 backdrop-blur-md border border-black/[0.08] dark:border-white/[0.1] shadow-sm">
                <button
                  type="button"
                  onClick={() => {
                    setZoomOpen(false);
                    openInCanvas();
                  }}
                  data-lumina-tooltip="Edit in Lumina Canvas"
                  className="h-7 px-2.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <PenSquare className="w-3 h-3" />
                  <span>Open in Canvas</span>
                </button>
                <button
                  type="button"
                  onClick={downloadSvg}
                  data-lumina-tooltip="Download SVG"
                  aria-label="Download SVG"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#374151] dark:text-[#D1D5DB] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <div className="w-px h-4 bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />
                <button
                  type="button"
                  onClick={() => setZoomScale((s) => Math.max(0.4, Number((s - 0.25).toFixed(2))))}
                  data-lumina-tooltip="Zoom out"
                  data-tooltip-shortcut="-"
                  aria-label="Zoom out"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#374151] dark:text-[#D1D5DB] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer transition-colors"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoomScale(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  data-lumina-tooltip="Reset zoom"
                  data-tooltip-shortcut="0"
                  aria-label="Reset zoom"
                  className="px-2 h-7 rounded-full text-[11px] font-mono tabular-nums text-[#374151] dark:text-[#D1D5DB] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer transition-colors"
                >
                  {Math.round(zoomScale * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoomScale((s) => Math.min(4, Number((s + 0.25).toFixed(2))))}
                  data-lumina-tooltip="Zoom in"
                  data-tooltip-shortcut="+"
                  aria-label="Zoom in"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#374151] dark:text-[#D1D5DB] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer transition-colors"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <div className="w-px h-4 bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />
                <button
                  type="button"
                  onClick={() => setZoomOpen(false)}
                  data-lumina-tooltip="Close"
                  data-tooltip-shortcut="Esc"
                  aria-label="Close zoom view"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#374151] dark:text-[#D1D5DB] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoomScale})`,
                  transformOrigin: 'center center',
                }}
                className="transition-transform duration-75 ease-out pointer-events-none"
                dangerouslySetInnerHTML={{ __html: svgMarkup }}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
});

function ResilientMediaTile({
  item,
  onExpandImage,
}: {
  item: ExtractedMediaItem;
  onExpandImage: (item: ExtractedMediaItem) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [playingYoutube, setPlayingYoutube] = useState(false);

  if (item.kind === 'youtube' && item.embedUrl) {
    return (
      <div className="group rounded-xl border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#141720] overflow-hidden flex flex-col shadow-xs hover:border-[#2563EB]/50 transition-colors">
        <div className="aspect-video bg-black relative overflow-hidden">
          {playingYoutube ? (
            <iframe
              src={item.embedUrl}
              title={item.title}
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <button
              type="button"
              onClick={() => setPlayingYoutube(true)}
              className="w-full h-full relative block cursor-pointer"
              aria-label={`Play ${item.title}`}
            >
              {item.thumbnailUrl && !imgFailed ? (
                <img
                  src={item.thumbnailUrl}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-[#0F1218] text-white/60">
                  <Film className="w-7 h-7" />
                </div>
              )}
              <span className="absolute inset-0 bg-black/25 group-hover:bg-black/15 transition-colors flex items-center justify-center">
                <span className="w-11 h-11 rounded-full bg-red-600/95 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </span>
              </span>
              <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-white">
                YouTube
              </span>
            </button>
          )}
        </div>
        <div className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-[#111318] dark:text-[#ECEFF4] line-clamp-1">{item.title}</span>
          <button
            type="button"
            onClick={() =>
              void apiJson('/api/system/open-url', {
                method: 'POST',
                body: JSON.stringify({ url: item.url }),
              }).catch(() => {})
            }
            className="text-[#525A69] dark:text-[#8B94A7] hover:text-[#2563EB] dark:hover:text-[#60A5FA] shrink-0 cursor-pointer"
            aria-label={`Open ${item.title} in browser`}
            title="Open on YouTube"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  if (item.kind === 'video') {
    return (
      <div className="rounded-[12px] border border-black/[0.08] dark:border-white/[0.09] bg-[#F7F8FB] dark:bg-[#141720] overflow-hidden flex flex-col">
        <div className="aspect-video bg-black flex items-center justify-center">
          <video controls preload="metadata" className="w-full h-full object-contain">
            <source src={item.url} />
          </video>
        </div>
        <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#111318] dark:text-[#ECEFF4] truncate">
            <Film className="w-3.5 h-3.5 text-[#525A69] shrink-0" />
            <span className="truncate">{item.title}</span>
          </span>
          <span className="font-mono text-[10px] text-[#525A69] dark:text-[#8B94A7] shrink-0">
            {item.host}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="group rounded-[12px] border border-black/[0.08] dark:border-white/[0.09] bg-[#F7F8FB] dark:bg-[#141720] overflow-hidden flex flex-col">
      <div className="aspect-video relative bg-[#EAECEF] dark:bg-[#0E1014] overflow-hidden">
        {imgFailed ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-3 text-center text-[#525A69] dark:text-[#8B94A7]">
            <ImageIcon className="w-5 h-5 opacity-60" />
            <span className="text-[11px] truncate max-w-full">{item.title}</span>
          </div>
        ) : (
          <img
            src={item.url}
            alt={item.title}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        )}
        {!imgFailed && (
          <button
            type="button"
            onClick={() => onExpandImage(item)}
            className="opacity-0 group-hover:opacity-100 absolute top-2 right-2 p-1.5 rounded-[8px] bg-[#111318]/80 text-white backdrop-blur-xs transition-opacity cursor-pointer"
            aria-label="Preview image"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[#111318] dark:text-[#ECEFF4] truncate">{item.title}</span>
        <span className="font-mono text-[10px] text-[#525A69] dark:text-[#8B94A7] shrink-0">
          {item.host}
        </span>
      </div>
    </div>
  );
}

function RichLinkPreviewCard({ lnk }: { lnk: ExtractedLinkItem }) {
  const handleOpen = () => {
    void apiJson('/api/system/open-url', {
      method: 'POST',
      body: JSON.stringify({ url: lnk.url }),
    }).catch(() => {});
  };

  return (
    <button
      type="button"
      onClick={handleOpen}
      className="group text-left p-2.5 rounded-[12px] border border-black/[0.08] dark:border-white/[0.08] bg-[#F7F8FB] dark:bg-[#161923] hover:bg-white dark:hover:bg-[#1C202D] hover:border-black/[0.15] dark:hover:border-white/[0.16] hover:shadow-[0_4px_14px_-6px_rgba(15,23,42,0.12)] transition-all flex items-start gap-2.5 min-w-0 cursor-pointer"
    >
      <div className="w-7 h-7 rounded-[8px] bg-white dark:bg-[#222736] border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5 text-[#525A69] dark:text-[#94A3B8] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors">
        <Globe className="w-3.5 h-3.5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-[#111318] dark:text-[#ECEFF4] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] line-clamp-2 leading-snug">
          {lnk.title}
        </p>
        <p className="text-[10.5px] font-mono text-[#64748B] dark:text-[#94A3B8] truncate mt-0.5 flex items-center gap-1">
          <span className="truncate">{lnk.host}</span>
          <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-60" />
        </p>
      </div>
    </button>
  );
}

const REMARK_PLUGINS = [remarkGfm];

export const RichMarkdown = memo(function RichMarkdown({
  content,
  isStreaming = false,
}: {
  content: string;
  isStreaming?: boolean;
}) {
  const [lightboxItem, setLightboxItem] = useState<ExtractedMediaItem | null>(null);

  const { media, links } = useMemo(() => extractRichAssets(content), [content]);

  const markdownComponents = useMemo(
    () => ({
      code({ className, children, ...props }: React.HTMLAttributes<HTMLElement> & { children?: React.ReactNode }) {
        const match = /language-([\w-]+)/.exec(className || '');
        const lang = (match?.[1] || '').toLowerCase();
        const text = String(children).replace(/\n$/, '');
        const isBlock = Boolean(match) || text.includes('\n');

        if (lang === 'mermaid') {
          return <MermaidDiagram code={text} isStreaming={isStreaming} />;
        }

        if ((lang === 'chart' || lang === 'lumina-chart') && !isStreaming) {
          return <LuminaChartBlock code={text} />;
        }

        if (lang === 'lumina-media' && !isStreaming) {
          try {
            const parsed = JSON.parse(text) as {
              kind?: 'image' | 'gif' | 'video';
              title?: string;
              note?: string;
              width?: number;
              height?: number;
              durationSec?: number;
              fps?: number;
              script?: string;
            };
            if (parsed?.script && typeof parsed.script === 'string') {
              const kind =
                parsed.kind === 'video' || parsed.kind === 'image' ? parsed.kind : 'gif';
              const inlineItem: GeneratedMediaItem = {
                id: `inline-${text.length}-${(parsed.title || 'media').slice(0, 12)}`,
                kind,
                prompt: parsed.title || 'Lumina Media',
                title: parsed.title || 'Lumina Media Studio',
                engine: kind === 'image' ? 'lumina-visual-studio' : 'lumina-motion-studio',
                provider: 'local',
                model: 'studio',
                mimeType: kind === 'video' ? 'video/webm' : kind === 'gif' ? 'image/gif' : 'image/png',
                width: Number(parsed.width) || (kind === 'image' ? 896 : 640),
                height: Number(parsed.height) || (kind === 'image' ? 896 : 360),
                durationSec: Number(parsed.durationSec) || (kind === 'video' ? 6 : kind === 'gif' ? 4 : undefined),
                fps: Number(parsed.fps) || (kind === 'video' ? 30 : kind === 'gif' ? 16 : undefined),
                motionScript: parsed.script,
                note: parsed.note,
                createdAt: new Date().toISOString(),
              };
              return <MotionMediaRenderer item={inlineItem} />;
            }
          } catch {
            // Fall through to standard code block if invalid JSON
          }
        }

        if (isBlock && (lang === 'duckdb' || lang === 'sql')) {
          return (
            <DuckDbCodeBlock
              code={text}
              language={lang}
              isStreaming={isStreaming}
              autoRun={lang === 'duckdb'}
            />
          );
        }

        if (isBlock) {
          const shouldAutoPreview =
            !isStreaming && (lang === 'svg' || (lang === 'html' && /<canvas|<svg|three/i.test(text)));
          return (
            <CodeBlockWrapper
              language={match?.[1] || 'text'}
              code={text}
              autoRun={shouldAutoPreview}
            />
          );
        }

        return (
          <code className={className} {...props}>
            {children}
          </code>
        );
      },
      pre({ children }: { children?: React.ReactNode }) {
        return <>{children}</>;
      },
      table({ children }: { children?: React.ReactNode }) {
        return (
          <div className="my-4 overflow-x-auto island-scroll rounded-[12px] border border-black/[0.08] dark:border-white/[0.085]">
            <table className="!my-0 !border-0 !rounded-none">{children}</table>
          </div>
        );
      },
      // Suppress raw inline <img> duplicates when already showcased in the 3-column visual grid
      img({ src, alt }: { src?: string; alt?: string }) {
        const parsed = src ? safeParseHttpUrl(src) : null;
        if (!parsed) return null;
        return (
          <span className="inline-flex items-center gap-1 text-xs font-mono text-[#525A69] dark:text-[#8B94A7] px-1.5 py-0.5 rounded-[5px] bg-[#F5F6F8] dark:bg-[#11141A] border border-[#D9DEE6] dark:border-[#262B36]">
            <ImageIcon className="w-3 h-3" />
            <span>{alt || parsed.hostname}</span>
          </span>
        );
      },
      a({ href, children }: { href?: string; children?: React.ReactNode }) {
        const parsed = href ? safeParseHttpUrl(href) : null;
        if (!parsed) return <span>{children}</span>;
        return (
          <a
            href={parsed.href}
            onClick={(e) => {
              e.preventDefault();
              void apiJson('/api/system/open-url', {
                method: 'POST',
                body: JSON.stringify({ url: parsed.href }),
              }).catch(() => {});
            }}
          >
            {children}
          </a>
        );
      },
    }),
    [isStreaming]
  );

  return (
    <div className="space-y-4">
      {/* ChatGPT / Perplexity-style Top Media & Source Cards (shown BEFORE the text explanation) */}
      {media.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {media.map((item) => (
            <ResilientMediaTile
              key={item.url}
              item={item}
              onExpandImage={setLightboxItem}
            />
          ))}
        </div>
      )}

      {links.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {links.map((lnk) => (
            <RichLinkPreviewCard key={lnk.url} lnk={lnk} />
          ))}
        </div>
      )}

      <div className="lumina-prose text-[#1E2430] dark:text-[#DCE1EA]">
        <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={markdownComponents}>
          {content}
        </ReactMarkdown>
      </div>

      {/* Lightbox Modal for Images */}
      {lightboxItem &&
        createPortal(
          <div
            className="lumina-backdrop-enter fixed inset-0 z-[110] bg-black/72 backdrop-blur-[4px] flex items-center justify-center p-6"
            onClick={() => setLightboxItem(null)}
            role="presentation"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={lightboxItem.title}
              className="lumina-modal-enter max-w-4xl w-full rounded-[16px] bg-[#161922] border border-white/[0.1] shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between text-xs text-[#ECEFF4]">
                <span className="truncate font-medium">{lightboxItem.title}</span>
                <button
                  type="button"
                  onClick={() => setLightboxItem(null)}
                  className="p-1 rounded-[7px] text-[#8B94A7] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 flex items-center justify-center bg-[#0E1016]">
                <img
                  src={lightboxItem.url}
                  alt={lightboxItem.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[75vh] max-w-full object-contain rounded-[9px]"
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
});
