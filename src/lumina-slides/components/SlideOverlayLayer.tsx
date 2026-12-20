/**
 * SlideOverlayLayer
 * Advanced freeform visual editor layer rendered on top of the 16:9 SlideCanvas.
 * Supports draggable/resizable Labels, Text Boxes, Shapes (rect, rounded, pill,
 * circle, triangle, diamond, callout), Lines, Arrows, Icons, Freehand Pen Strokes,
 * and 3D Studio Models, plus a sleek floating contextual inspector toolbar.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  BookOpen,
  Box,
  CheckCircle2,
  Copy,
  Cpu,
  Flame,
  Globe,
  Lightbulb,
  Minus,
  Pause,
  Play,
  Plus,
  Shield,
  Star,
  Target,
  Trash2,
  TrendingUp,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  makeSlideId,
  type SlideOverlayElement,
  type SlideTemplateSpec,
} from '../slideTypes';
import { Slide3DOverlayRenderer } from './Slide3DOverlayRenderer';

const OVERLAY_ICON_MAP = {
  star: Star,
  check: CheckCircle2,
  lightbulb: Lightbulb,
  target: Target,
  trending: TrendingUp,
  award: Award,
  book: BookOpen,
  zap: Zap,
  shield: Shield,
  globe: Globe,
  cpu: Cpu,
  flame: Flame,
} as const;

const QUICK_COLORS = [
  '#2563EB',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#0F172A',
  '#FFFFFF',
];

export type OverlayResizeDir = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface SlideOverlayLayerProps {
  overlays: SlideOverlayElement[];
  allOverlays?: SlideOverlayElement[];
  hideInspector?: boolean;
  presentMode?: boolean;
  tpl: SlideTemplateSpec;
  editable: boolean;
  hostRef: RefObject<HTMLDivElement | null>;
  selectedOverlayId: string | null;
  onSelectOverlay: (id: string | null) => void;
  onStartDrag: (
    e: ReactPointerEvent<HTMLDivElement>,
    ov: SlideOverlayElement,
    mode: OverlayResizeDir
  ) => void;
  onUpdateOverlay: (id: string, patch: Partial<SlideOverlayElement>) => void;
  onDeleteOverlay: (id: string) => void;
  onDuplicateOverlay: (ov: SlideOverlayElement) => void;
  onReorderOverlay: (id: string, direction: 'forward' | 'back') => void;
  onPasteOverlay?: (ov: SlideOverlayElement) => void;
  drawMode?: boolean;
  drawColor?: string;
  onCommitFreehandOverlay?: (ov: SlideOverlayElement) => void;
}

/** Shared in-memory overlay clipboard so Ctrl+C / Ctrl+V pastes at the exact same (x, y) across slides. */
let copiedSlideOverlay: SlideOverlayElement | null = null;

function buildSvgPathFromPoints(points: Array<{ x: number; y: number }>): string {
  if (points.length < 2) return '';
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const mx = (prev.x + curr.x) / 2;
    const my = (prev.y + curr.y) / 2;
    d += ` Q ${prev.x.toFixed(1)} ${prev.y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export function SlideOverlayLayer({
  overlays,
  allOverlays,
  hideInspector = false,
  presentMode = false,
  tpl,
  editable,
  hostRef,
  selectedOverlayId,
  onSelectOverlay,
  onStartDrag,
  onUpdateOverlay,
  onDeleteOverlay,
  onDuplicateOverlay,
  onReorderOverlay,
  onPasteOverlay,
  drawMode = false,
  drawColor = '#2563EB',
  onCommitFreehandOverlay,
}: SlideOverlayLayerProps) {
  const [liveStroke, setLiveStroke] = useState<Array<{ x: number; y: number }>>([]);
  const [multiIds, setMultiIds] = useState<string[]>([]);
  const [openSubpanel, setOpenSubpanel] = useState<'style' | '3d' | 'order' | null>(null);
  const [playingVideos, setPlayingVideos] = useState<Record<string, boolean>>({});
  const [mutedVideos, setMutedVideos] = useState<Record<string, boolean>>({});
  const [videoTimes, setVideoTimes] = useState<Record<string, { cur: number; dur: number }>>({});
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const drawingRef = useRef(false);

  // Pause background editor videos immediately when Present Mode opens
  useEffect(() => {
    if (!editable) return;
    const onPauseAll = () => {
      Object.values(videoRefs.current).forEach((v) => {
        if (v && !v.paused) v.pause();
      });
    };
    window.addEventListener('lumina-pause-editor-videos', onPauseAll);
    return () => window.removeEventListener('lumina-pause-editor-videos', onPauseAll);
  }, [editable]);

  // Reset subpanel when selection changes
  useEffect(() => {
    setOpenSubpanel(null);
  }, [selectedOverlayId]);

  // Keep multiIds pruned to existing overlays
  useEffect(() => {
    const idSet = new Set(overlays.map((o) => o.id));
    setMultiIds((prev) => {
      const next = prev.filter((id) => idSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [overlays]);

  // Keyboard shortcuts: Delete/Backspace, Esc, and Ctrl+C / Ctrl+V exact-position copy/paste across slides
  useEffect(() => {
    if (!editable || hideInspector) return;
    const pool = allOverlays ?? overlays;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && pool.length > 0) {
        e.preventDefault();
        setMultiIds(pool.map((o) => o.id));
        onSelectOverlay(pool[0].id);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedOverlayId) {
        const found = pool.find((o) => o.id === selectedOverlayId);
        if (found) {
          e.preventDefault();
          copiedSlideOverlay = { ...found };
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && copiedSlideOverlay && onPasteOverlay) {
        e.preventDefault();
        onPasteOverlay(copiedSlideOverlay);
        return;
      }
      if (!selectedOverlayId && multiIds.length === 0) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (multiIds.length >= 2) {
          for (const id of multiIds) onDeleteOverlay(id);
          setMultiIds([]);
          onSelectOverlay(null);
        } else if (selectedOverlayId) {
          onDeleteOverlay(selectedOverlayId);
        }
      } else if (e.key === 'Escape') {
        setMultiIds([]);
        onSelectOverlay(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editable, hideInspector, allOverlays, overlays, selectedOverlayId, multiIds, onDeleteOverlay, onSelectOverlay, onPasteOverlay]);

  const alignSelected = (mode: 'left' | 'center' | 'right' | 'top' | 'distribute') => {
    const items = overlays.filter((o) => multiIds.includes(o.id));
    if (items.length < 2) return;
    if (mode === 'left') {
      const minX = Math.min(...items.map((o) => o.x));
      items.forEach((o) => onUpdateOverlay(o.id, { x: minX }));
    } else if (mode === 'right') {
      const maxR = Math.max(...items.map((o) => o.x + o.w));
      items.forEach((o) => onUpdateOverlay(o.id, { x: Math.max(0, maxR - o.w) }));
    } else if (mode === 'center') {
      const avgC = items.reduce((s, o) => s + o.x + o.w / 2, 0) / items.length;
      items.forEach((o) => onUpdateOverlay(o.id, { x: Math.max(0, Math.min(100 - o.w, avgC - o.w / 2)) }));
    } else if (mode === 'top') {
      const minY = Math.min(...items.map((o) => o.y));
      items.forEach((o) => onUpdateOverlay(o.id, { y: minY }));
    } else if (mode === 'distribute') {
      const sorted = [...items].sort((a, b) => a.x - b.x);
      const firstX = sorted[0].x;
      const lastX = sorted[sorted.length - 1].x;
      const step = (lastX - firstX) / Math.max(1, sorted.length - 1);
      sorted.forEach((o, i) => onUpdateOverlay(o.id, { x: Math.round((firstX + i * step) * 10) / 10 }));
    }
  };

  const toCanvasPct = (clientX: number, clientY: number) => {
    const rect = hostRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handleDrawPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drawMode || !editable || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanvasPct(e.clientX, e.clientY);
    if (!pt) return;
    drawingRef.current = true;
    setLiveStroke([pt]);
  };

  const handleDrawPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drawingRef.current) return;
    const pt = toCanvasPct(e.clientX, e.clientY);
    if (!pt) return;
    setLiveStroke((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.35) return prev;
      return [...prev, pt];
    });
  };

  const finishFreehandStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    setLiveStroke((pts) => {
      if (pts.length >= 2 && onCommitFreehandOverlay) {
        let minX = 100;
        let maxX = 0;
        let minY = 100;
        let maxY = 0;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        const pad = 1.2;
        const bx = Math.max(0, minX - pad);
        const by = Math.max(0, minY - pad);
        const bw = Math.max(4, Math.min(100 - bx, maxX - minX + pad * 2));
        const bh = Math.max(4, Math.min(100 - by, maxY - minY + pad * 2));
        const normPts = pts.map((p) => ({
          x: Math.round(((p.x - bx) / bw) * 1000) / 10,
          y: Math.round(((p.y - by) / bh) * 1000) / 10,
        }));
        onCommitFreehandOverlay({
          id: makeSlideId('draw'),
          kind: 'freehand',
          x: Math.round(bx * 10) / 10,
          y: Math.round(by * 10) / 10,
          w: Math.round(bw * 10) / 10,
          h: Math.round(bh * 10) / 10,
          color: drawColor,
          borderWidth: 3,
          opacity: 1,
          points: normPts,
        });
      }
      return [];
    });
  };

  const inspectorPool = allOverlays ?? overlays;
  const selectedOverlay =
    !hideInspector && editable && !drawMode && selectedOverlayId && multiIds.length < 2
      ? inspectorPool.find((o) => o.id === selectedOverlayId) ?? null
      : null;

  return (
    <>
      {/* Compact Top-Center Layer Inspector with Clean Subpanels (Color/Style, 3D, Layer Order) */}
      {selectedOverlay && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-2 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-1.5 pointer-events-auto"
        >
          {/* Compact Primary Pill Bar */}
          <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-[#0F172A]/95 text-white shadow-xl border border-white/15 whitespace-nowrap backdrop-blur-md">
            {/* Video / Image Full-Slide toggle */}
            {(selectedOverlay.kind === 'video' || selectedOverlay.kind === 'image') && (
              <button
                type="button"
                title={
                  selectedOverlay.w >= 98 && selectedOverlay.h >= 98
                    ? 'Exit full slide'
                    : 'Fit media to full slide'
                }
                onClick={() => {
                  const isFull = selectedOverlay.w >= 98 && selectedOverlay.h >= 98;
                  onUpdateOverlay(
                    selectedOverlay.id,
                    isFull
                      ? { x: 24, y: 22, w: 52, h: 52 }
                      : { x: 0, y: 0, w: 100, h: 100 }
                  );
                }}
                className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 hover:bg-sky-500/30 text-[10.5px] font-semibold cursor-pointer"
              >
                {selectedOverlay.w >= 98 && selectedOverlay.h >= 98 ? 'Windowed' : 'Full Slide'}
              </button>
            )}

            {/* Direct 1-click Font Size A- / A+ for any text, label, badge, textbox, shape, or 3D text */}
            {(selectedOverlay.kind === 'text' ||
              selectedOverlay.kind === 'textbox' ||
              selectedOverlay.kind === 'label' ||
              selectedOverlay.kind === 'badge' ||
              selectedOverlay.kind === 'shape' ||
              selectedOverlay.kind === '3d-text' ||
              selectedOverlay.kind === 'icon') && (
              <div className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-full bg-white/8">
                <button
                  type="button"
                  title="Decrease font size"
                  onClick={() =>
                    onUpdateOverlay(selectedOverlay.id, {
                      fontSize: Math.max(8, (selectedOverlay.fontSize ?? (selectedOverlay.kind === '3d-text' ? 36 : 14)) - 2),
                    })
                  }
                  className="px-1.5 py-0.5 rounded-full text-[10px] font-bold hover:bg-white/15 cursor-pointer"
                >
                  A-
                </button>
                <span className="text-[10px] tabular-nums text-white/75 min-w-[20px] text-center">
                  {selectedOverlay.fontSize ?? (selectedOverlay.kind === '3d-text' ? 36 : 14)}
                </span>
                <button
                  type="button"
                  title="Increase font size"
                  onClick={() =>
                    onUpdateOverlay(selectedOverlay.id, {
                      fontSize: Math.min(96, (selectedOverlay.fontSize ?? (selectedOverlay.kind === '3d-text' ? 36 : 14)) + 2),
                    })
                  }
                  className="px-1.5 py-0.5 rounded-full text-[10px] font-bold hover:bg-white/15 cursor-pointer"
                >
                  A+
                </button>
              </div>
            )}

            {/* Color / Style subpanel trigger */}
            {selectedOverlay.kind !== '3d-model' && selectedOverlay.kind !== 'video' && selectedOverlay.kind !== 'image' && (
              <button
                type="button"
                title="Color, size & opacity"
                onClick={() => setOpenSubpanel((p) => (p === 'style' ? null : 'style'))}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-medium cursor-pointer transition-colors ${
                  openSubpanel === 'style' ? 'bg-white/20 text-white' : 'hover:bg-white/12 text-white/90'
                }`}
              >
                <span
                  className="w-3 h-3 rounded-full border border-white/40 shrink-0"
                  style={{
                    backgroundColor:
                      selectedOverlay.kind === 'line' ||
                      selectedOverlay.kind === 'arrow' ||
                      selectedOverlay.kind === 'freehand' ||
                      selectedOverlay.kind === 'icon' ||
                      selectedOverlay.kind === '3d-text' ||
                      selectedOverlay.kind === '3d-shape'
                        ? selectedOverlay.color || tpl.accent
                        : selectedOverlay.bgColor || tpl.accent,
                  }}
                />
                <span>Style</span>
              </button>
            )}

            {/* 3D subpanel trigger */}
            {(selectedOverlay.kind === '3d-text' || selectedOverlay.kind === '3d-shape') && (
              <button
                type="button"
                title="3D Finish, Tilt & Depth"
                onClick={() => setOpenSubpanel((p) => (p === '3d' ? null : '3d'))}
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold cursor-pointer transition-colors ${
                  openSubpanel === '3d'
                    ? 'bg-sky-500 text-white'
                    : 'bg-sky-500/20 text-sky-300 hover:bg-sky-500/30'
                }`}
              >
                3D
              </button>
            )}

            {/* Behind / Front + Layer Order subpanel */}
            <button
              type="button"
              title="Layer order & Behind Text"
              onClick={() => setOpenSubpanel((p) => (p === 'order' ? null : 'order'))}
              className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium cursor-pointer transition-colors ${
                openSubpanel === 'order'
                  ? 'bg-white/20 text-white'
                  : selectedOverlay.behindText
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'hover:bg-white/12 text-white/85'
              }`}
            >
              {selectedOverlay.behindText ? 'Behind' : 'Layer'}
            </button>

            <span className="w-px h-3.5 bg-white/15 mx-0.5" />

            <button
              type="button"
              title="Copy (Ctrl+C / Ctrl+V to paste at same position on another slide)"
              onClick={() => {
                copiedSlideOverlay = { ...selectedOverlay };
              }}
              className="px-1.5 py-0.5 rounded-full text-[10.5px] font-medium hover:bg-white/15 text-white/85 cursor-pointer"
            >
              Copy
            </button>

            <button
              type="button"
              title="Duplicate"
              onClick={() => onDuplicateOverlay(selectedOverlay)}
              className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
            </button>

            <button
              type="button"
              title="Delete (Del)"
              onClick={() => onDeleteOverlay(selectedOverlay.id)}
              className="p-1 rounded-full text-rose-400 hover:bg-rose-500/20 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>

            <button
              type="button"
              title="Close (Esc)"
              onClick={() => onSelectOverlay(null)}
              className="p-1 rounded-full text-white/70 hover:text-white hover:bg-white/15 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>

          {/* Subpanel: Style (Transparent + Colors, Border toggle, Size, Opacity) */}
          {openSubpanel === 'style' && selectedOverlay.kind !== '3d-model' && selectedOverlay.kind !== 'video' && (
            <div className="px-3 py-2 rounded-xl bg-[#0F172A]/96 text-white shadow-2xl border border-white/15 backdrop-blur-md flex flex-col gap-2 min-w-[235px]">
              <div className="flex items-center justify-between gap-1.5">
                {/* Transparent (No Fill) swatch for labels, textboxes, shapes */}
                {(selectedOverlay.kind === 'label' ||
                  selectedOverlay.kind === 'badge' ||
                  selectedOverlay.kind === 'textbox' ||
                  selectedOverlay.kind === 'shape') && (
                  <button
                    type="button"
                    title="Transparent background (No fill)"
                    onClick={() =>
                      onUpdateOverlay(selectedOverlay.id, {
                        bgColor: 'transparent',
                        color:
                          selectedOverlay.color === '#FFFFFF' ? tpl.titleColor : selectedOverlay.color,
                      })
                    }
                    className={`w-4 h-4 rounded-full border cursor-pointer transition-transform hover:scale-110 relative overflow-hidden ${
                      selectedOverlay.bgColor === 'transparent'
                        ? 'ring-2 ring-sky-400 border-white'
                        : 'border-white/40'
                    }`}
                    style={{
                      background:
                        'repeating-conic-gradient(#94A3B8 0% 25%, #FFFFFF 0% 50%) 50% / 6px 6px',
                    }}
                  />
                )}
                {QUICK_COLORS.map((hex) => {
                  const targetProp =
                    selectedOverlay.kind === 'line' ||
                    selectedOverlay.kind === 'arrow' ||
                    selectedOverlay.kind === 'freehand' ||
                    selectedOverlay.kind === 'icon' ||
                    selectedOverlay.kind === '3d-text' ||
                    selectedOverlay.kind === '3d-shape'
                      ? 'color'
                      : 'bgColor';
                  const currentVal = targetProp === 'color' ? selectedOverlay.color : selectedOverlay.bgColor;
                  return (
                    <button
                      key={hex}
                      type="button"
                      title={`Set color ${hex}`}
                      onClick={() => onUpdateOverlay(selectedOverlay.id, { [targetProp]: hex })}
                      className={`w-4 h-4 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                        currentVal === hex ? 'ring-2 ring-sky-400 border-white' : 'border-white/30'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>
              <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/10 text-[10px]">
                <button
                  type="button"
                  title="Cycle corner radius (Sharp / Soft / Round / Pill)"
                  onClick={() => {
                    const steps = [0, 8, 16, 999];
                    const cur = selectedOverlay.borderRadius ?? 8;
                    const idx = steps.indexOf(cur);
                    onUpdateOverlay(selectedOverlay.id, { borderRadius: steps[(idx + 1) % steps.length] });
                  }}
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  Radius:{selectedOverlay.borderRadius === 0 ? '0' : selectedOverlay.borderRadius === 999 ? 'Pill' : `${selectedOverlay.borderRadius ?? 8}px`}
                </button>
                <button
                  type="button"
                  title="Cycle shadow (Flat / Soft / Lifted)"
                  onClick={() => {
                    const order = ['none', 'soft', 'lifted'] as const;
                    const cur = selectedOverlay.shadow ?? 'soft';
                    onUpdateOverlay(selectedOverlay.id, { shadow: order[(order.indexOf(cur) + 1) % order.length] });
                  }}
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 capitalize cursor-pointer"
                >
                  {selectedOverlay.shadow ?? 'soft'}
                </button>
                <button
                  type="button"
                  title="Rotate -15° / 0° / +15°"
                  onClick={() => {
                    const cur = selectedOverlay.rotation ?? 0;
                    const next = cur === 0 ? 15 : cur > 0 ? -15 : 0;
                    onUpdateOverlay(selectedOverlay.id, { rotation: next });
                  }}
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 tabular-nums cursor-pointer"
                >
                  {selectedOverlay.rotation ? `${selectedOverlay.rotation}°` : '0°'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 text-[10.5px]">
                <div className="flex items-center gap-1">
                  <span className="text-white/60">Size</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        selectedOverlay.kind === 'line' ||
                        selectedOverlay.kind === 'arrow' ||
                        selectedOverlay.kind === 'freehand'
                      ) {
                        onUpdateOverlay(selectedOverlay.id, {
                          borderWidth: Math.max(1, (selectedOverlay.borderWidth ?? 3) - 1),
                        });
                      } else {
                        onUpdateOverlay(selectedOverlay.id, {
                          fontSize: Math.max(10, (selectedOverlay.fontSize ?? 14) - 2),
                        });
                      }
                    }}
                    className="p-0.5 rounded bg-white/10 hover:bg-white/20 cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="tabular-nums w-6 text-center">
                    {selectedOverlay.kind === 'line' ||
                    selectedOverlay.kind === 'arrow' ||
                    selectedOverlay.kind === 'freehand'
                      ? `${selectedOverlay.borderWidth ?? 3}p`
                      : selectedOverlay.fontSize ?? 14}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        selectedOverlay.kind === 'line' ||
                        selectedOverlay.kind === 'arrow' ||
                        selectedOverlay.kind === 'freehand'
                      ) {
                        onUpdateOverlay(selectedOverlay.id, {
                          borderWidth: Math.min(10, (selectedOverlay.borderWidth ?? 3) + 1),
                        });
                      } else {
                        onUpdateOverlay(selectedOverlay.id, {
                          fontSize: Math.min(64, (selectedOverlay.fontSize ?? 14) + 2),
                        });
                      }
                    }}
                    className="p-0.5 rounded bg-white/10 hover:bg-white/20 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
                <button
                  type="button"
                  title="Toggle border"
                  onClick={() =>
                    onUpdateOverlay(selectedOverlay.id, {
                      borderWidth: (selectedOverlay.borderWidth ?? 1) === 0 ? 1 : 0,
                    })
                  }
                  className={`px-2 py-0.5 rounded cursor-pointer ${
                    (selectedOverlay.borderWidth ?? 1) === 0
                      ? 'bg-sky-500/25 text-sky-300'
                      : 'bg-white/10 hover:bg-white/20'
                  }`}
                >
                  {(selectedOverlay.borderWidth ?? 1) === 0 ? 'No Border' : 'Border'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cur = selectedOverlay.opacity ?? 1;
                    const next = cur > 0.85 ? 0.7 : cur > 0.45 ? 0.35 : 1;
                    onUpdateOverlay(selectedOverlay.id, { opacity: next });
                  }}
                  className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 tabular-nums cursor-pointer"
                >
                  {Math.round((selectedOverlay.opacity ?? 1) * 100)}%
                </button>
              </div>
            </div>
          )}

          {/* Subpanel: 3D Finish, Tilt & Depth */}
          {openSubpanel === '3d' &&
            (selectedOverlay.kind === '3d-text' || selectedOverlay.kind === '3d-shape') && (
              <div className="px-3 py-2 rounded-xl bg-[#0F172A]/96 text-white shadow-2xl border border-white/15 backdrop-blur-md flex flex-col gap-2 min-w-[230px] text-[10.5px]">
                <div className="flex items-center gap-1 flex-wrap">
                  {(['metallic', 'glossy', 'neon', 'glass', 'matte'] as const).map((fin) => (
                    <button
                      key={fin}
                      type="button"
                      onClick={() =>
                        onUpdateOverlay(selectedOverlay.id, {
                          style3d: { ...(selectedOverlay.style3d ?? {}), finish: fin },
                        })
                      }
                      className={`px-2 py-0.5 rounded-md capitalize cursor-pointer transition-colors ${
                        (selectedOverlay.style3d?.finish ?? 'metallic') === fin
                          ? 'bg-sky-500 text-white font-semibold'
                          : 'bg-white/10 text-white/80 hover:bg-white/20'
                      }`}
                    >
                      {fin}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                  <div className="flex items-center gap-1">
                    <span className="text-white/60">Tilt</span>
                    {(
                      [
                        { label: 'L', rx: 12, ry: -14 },
                        { label: '0°', rx: 0, ry: 0 },
                        { label: 'R', rx: 12, ry: 14 },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.label}
                        type="button"
                        onClick={() =>
                          onUpdateOverlay(selectedOverlay.id, {
                            style3d: { ...(selectedOverlay.style3d ?? {}), rotateX: t.rx, rotateY: t.ry },
                          })
                        }
                        className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 cursor-pointer"
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-white/60">Depth</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateOverlay(selectedOverlay.id, {
                          style3d: {
                            ...(selectedOverlay.style3d ?? {}),
                            depth: Math.max(2, (selectedOverlay.style3d?.depth ?? 8) - 2),
                          },
                        })
                      }
                      className="p-0.5 rounded bg-white/10 hover:bg-white/20 cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="tabular-nums w-4 text-center">{selectedOverlay.style3d?.depth ?? 8}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateOverlay(selectedOverlay.id, {
                          style3d: {
                            ...(selectedOverlay.style3d ?? {}),
                            depth: Math.min(20, (selectedOverlay.style3d?.depth ?? 8) + 2),
                          },
                        })
                      }
                      className="p-0.5 rounded bg-white/10 hover:bg-white/20 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            )}

          {/* Subpanel: Layer Z-Order & Behind Text */}
          {openSubpanel === 'order' && (
            <div className="px-2.5 py-1.5 rounded-xl bg-[#0F172A]/96 text-white shadow-2xl border border-white/15 backdrop-blur-md flex items-center gap-1.5 text-[10.5px]">
              <button
                type="button"
                onClick={() =>
                  onUpdateOverlay(selectedOverlay.id, { behindText: !selectedOverlay.behindText })
                }
                className={`px-2 py-0.5 rounded-md font-medium cursor-pointer ${
                  selectedOverlay.behindText
                    ? 'bg-sky-500 text-white'
                    : 'bg-white/10 hover:bg-white/20 text-white/85'
                }`}
              >
                {selectedOverlay.behindText ? 'Bring In Front of Text' : 'Send Behind Text'}
              </button>
              <button
                type="button"
                title="Bring forward"
                onClick={() => onReorderOverlay(selectedOverlay.id, 'forward')}
                className="p-1 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <ArrowUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Send backward"
                onClick={() => onReorderOverlay(selectedOverlay.id, 'back')}
                className="p-1 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <ArrowDown className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Multi-Select Alignment & Batch Delete Bar (Shift+Click 2+ layers) */}
      {editable && multiIds.length >= 2 && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-2 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0F172A]/95 text-white text-[10.5px] font-medium shadow-xl border border-white/15 pointer-events-auto"
        >
          <span className="text-sky-300 font-semibold pr-1.5 border-r border-white/15 tabular-nums">
            {multiIds.length} selected
          </span>
          {(
            [
              { id: 'left', label: 'Left' },
              { id: 'center', label: 'Center' },
              { id: 'right', label: 'Right' },
              { id: 'top', label: 'Top' },
              { id: 'distribute', label: 'Distribute' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => alignSelected(btn.id)}
              className="px-1.5 py-0.5 rounded hover:bg-white/15 cursor-pointer"
            >
              {btn.label}
            </button>
          ))}
          <button
            type="button"
            title="Delete all selected"
            onClick={() => {
              for (const id of multiIds) onDeleteOverlay(id);
              setMultiIds([]);
              onSelectOverlay(null);
            }}
            className="ml-0.5 px-1.5 py-0.5 rounded text-rose-400 hover:bg-rose-500/20 cursor-pointer inline-flex items-center gap-0.5"
          >
            <Trash2 className="w-3 h-3" />
            <span>Delete</span>
          </button>
        </div>
      )}

      {/* Existing Overlay Layers */}
      {overlays.length > 0 && (
        <div
          className="absolute inset-0 z-20 pointer-events-none"
          onClick={() => onSelectOverlay(null)}
        >
          {overlays.map((ov) => {
            const isSelected = editable && !drawMode && selectedOverlayId === ov.id;
            const IconComp =
              ov.kind === 'icon' && ov.iconName && ov.iconName in OVERLAY_ICON_MAP
                ? OVERLAY_ICON_MAP[ov.iconName as keyof typeof OVERLAY_ICON_MAP]
                : Star;

            const fillHex =
              ov.bgColor ||
              (ov.kind === 'badge' || ov.kind === 'label'
                ? tpl.accent
                : ov.kind === 'shape'
                  ? tpl.accent
                  : tpl.surface);
            const inkHex =
              ov.color ||
              (ov.kind === 'badge' || ov.kind === 'label'
                ? tpl.accentText
                : ov.kind === 'line' || ov.kind === 'arrow' || ov.kind === 'freehand' || ov.kind === 'icon'
                  ? tpl.accent
                  : tpl.titleColor);

            const isVectorOnly =
              ov.kind === 'line' ||
              ov.kind === 'arrow' ||
              ov.kind === 'freehand' ||
              ov.kind === 'icon' ||
              ov.kind === '3d-model' ||
              ov.kind === '3d-text' ||
              ov.kind === '3d-shape' ||
              ov.kind === 'video' ||
              ov.kind === 'image' ||
              (ov.kind === 'shape' && (ov.shape === 'triangle' || ov.shape === 'diamond' || ov.shape === 'callout'));

            const radiusClass =
              ov.kind === 'badge' || ov.shape === 'pill'
                ? 'rounded-full'
                : ov.shape === 'circle'
                  ? 'rounded-full'
                  : ov.kind === 'label'
                    ? 'rounded-md'
                    : ov.shape === 'rect' && ov.kind === 'shape'
                      ? 'rounded-[3px]'
                      : 'rounded-xl';

            const showToolbarBelow = ov.y < 14;

            const isThumbnail = !editable && !presentMode;
            return (
              <div
                key={ov.id}
                onPointerDown={(e) => {
                  if (drawMode || isThumbnail) return;
                  if (editable) onStartDrag(e, ov, 'move');
                }}
                onClick={(e) => {
                  if (drawMode || isThumbnail) return;
                  e.stopPropagation();
                  if (!editable) return;
                  if (e.shiftKey) {
                    setMultiIds((prev) => {
                      const base = prev.length > 0 ? prev : selectedOverlayId ? [selectedOverlayId] : [];
                      return base.includes(ov.id)
                        ? base.filter((id) => id !== ov.id)
                        : [...base, ov.id];
                    });
                    onSelectOverlay(ov.id);
                  } else {
                    setMultiIds([]);
                    onSelectOverlay(ov.id);
                  }
                }}
                className={`absolute flex items-center justify-center transition-shadow ${
                  drawMode || isThumbnail ? 'pointer-events-none' : 'pointer-events-auto'
                } ${editable && !drawMode ? 'cursor-move' : ''} ${radiusClass}`}
                style={{
                  left: `${ov.x}%`,
                  top: `${ov.y}%`,
                  width: `${ov.w}%`,
                  height: `${ov.h}%`,
                  opacity: ov.opacity ?? 1,
                  transform: ov.rotation ? `rotate(${ov.rotation}deg)` : undefined,
                  backgroundColor:
                    isVectorOnly || ov.bgColor === 'transparent' ? 'transparent' : fillHex,
                  border: isSelected || multiIds.includes(ov.id)
                    ? '1.5px solid #2563EB'
                    : isVectorOnly || ov.borderWidth === 0
                      ? 'none'
                      : ov.borderWidth && ov.borderColor
                        ? `${ov.borderWidth}px solid ${ov.borderColor}`
                        : ov.kind === 'textbox'
                          ? `1px solid ${ov.borderColor || 'rgba(15,23,42,0.14)'}`
                          : ov.kind === 'label' || ov.kind === 'shape'
                            ? ov.bgColor === 'transparent'
                              ? 'none'
                              : '1px solid rgba(255,255,255,0.18)'
                            : 'none',
                  borderRadius:
                    ov.borderRadius !== undefined ? `${ov.borderRadius}px` : undefined,
                  boxShadow:
                    isVectorOnly || ov.bgColor === 'transparent' || ov.shadow === 'none'
                      ? undefined
                      : ov.shadow === 'lifted'
                        ? '0 14px 32px rgba(15,23,42,0.26), 0 4px 10px rgba(15,23,42,0.12)'
                        : ov.kind === 'shape' || ov.kind === 'label' || ov.kind === 'badge' || ov.kind === 'textbox'
                          ? '0 4px 14px rgba(15,23,42,0.10)'
                          : undefined,
                  color: inkHex,
                }}
              >
                {/* Kind-Specific Visual Body */}
                {ov.kind === 'video' ? (
                  isThumbnail ? (
                    <div
                      className="relative w-full h-full overflow-hidden bg-gradient-to-br from-[#0F172A] to-[#1E293B] border border-white/15 flex flex-col items-center justify-center gap-1"
                      style={{ borderRadius: ov.borderRadius !== undefined ? `${ov.borderRadius}px` : '8px' }}
                    >
                      <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center text-white">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </div>
                      <span className="text-[10px] font-semibold text-white/80 truncate max-w-[85%] px-2">
                        {ov.text || 'Video'}
                      </span>
                    </div>
                  ) : (
                  <div
                    className="relative w-full h-full overflow-hidden bg-[#080B12] border border-white/15 shadow-[0_14px_34px_rgba(0,0,0,0.42)] flex items-center justify-center group/vid"
                    style={{ borderRadius: ov.borderRadius !== undefined ? `${ov.borderRadius}px` : '10px' }}
                  >
                    {ov.imageUrl ? (
                      <>
                        <video
                          ref={(el) => {
                            videoRefs.current[ov.id] = el;
                          }}
                          src={ov.imageUrl}
                          autoPlay={presentMode}
                          controls={presentMode}
                          playsInline
                          loop
                          muted={!editable && !presentMode ? true : Boolean(mutedVideos[ov.id])}
                          preload={presentMode || editable ? 'auto' : 'metadata'}
                          onLoadedMetadata={(e) => {
                            const v = e.currentTarget;
                            setVideoTimes((prev) => ({
                              ...prev,
                              [ov.id]: { cur: v.currentTime || 0, dur: v.duration || 0 },
                            }));
                          }}
                          onTimeUpdate={(e) => {
                            const v = e.currentTarget;
                            setVideoTimes((prev) => ({
                              ...prev,
                              [ov.id]: { cur: v.currentTime || 0, dur: v.duration || 0 },
                            }));
                          }}
                          onPlay={() => setPlayingVideos((p) => ({ ...p, [ov.id]: true }))}
                          onPause={() => setPlayingVideos((p) => ({ ...p, [ov.id]: false }))}
                          onEnded={() => setPlayingVideos((p) => ({ ...p, [ov.id]: false }))}
                          className={`w-full h-full object-cover select-none ${
                            presentMode ? 'pointer-events-auto' : 'pointer-events-none'
                          }`}
                        />
                        {/* Center Play button when paused in editor so 1 click always starts playback */}
                        {editable && !playingVideos[ov.id] && (
                          <button
                            type="button"
                            title="Play video"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              const v = videoRefs.current[ov.id];
                              if (!v) return;
                              if (v.readyState === 0) v.load();
                              v.play().catch(() => {
                                v.muted = true;
                                setMutedVideos((m) => ({ ...m, [ov.id]: true }));
                                void v.play().catch(() => {});
                              });
                            }}
                            className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-black/65 hover:bg-black/80 text-white flex items-center justify-center shadow-xl backdrop-blur-sm border border-white/20 cursor-pointer z-10 transition-transform hover:scale-105"
                          >
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          </button>
                        )}
                        {/* Friendly Interactive Editor Controls: Play/Pause, -5s/+5s Seek, Timeline Scrubber, Mute */}
                        {editable && (
                          <div
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            className={`absolute bottom-2 left-2 right-2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/80 text-white backdrop-blur-md border border-white/15 shadow-lg transition-opacity ${
                              playingVideos[ov.id] && !isSelected
                                ? 'opacity-0 group-hover/vid:opacity-100'
                                : 'opacity-100'
                            }`}
                          >
                            <button
                              type="button"
                              title={playingVideos[ov.id] ? 'Pause' : 'Play'}
                              onClick={() => {
                                const v = videoRefs.current[ov.id];
                                if (!v) return;
                                if (v.paused) {
                                  v.play().catch(() => {
                                    v.muted = true;
                                    setMutedVideos((m) => ({ ...m, [ov.id]: true }));
                                    void v.play().catch(() => {});
                                  });
                                } else {
                                  v.pause();
                                }
                              }}
                              className="p-1 rounded-full hover:bg-white/20 cursor-pointer shrink-0"
                            >
                              {playingVideos[ov.id] ? (
                                <Pause className="w-3.5 h-3.5 fill-current" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current" />
                              )}
                            </button>
                            <button
                              type="button"
                              title="Rewind 5s"
                              onClick={() => {
                                const v = videoRefs.current[ov.id];
                                if (v) v.currentTime = Math.max(0, v.currentTime - 5);
                              }}
                              className="px-1 py-0.5 rounded text-[9.5px] font-semibold hover:bg-white/20 cursor-pointer shrink-0"
                            >
                              -5s
                            </button>
                            <input
                              type="range"
                              min={0}
                              max={Math.max(0.1, videoTimes[ov.id]?.dur || 0)}
                              step={0.1}
                              value={videoTimes[ov.id]?.cur || 0}
                              onChange={(e) => {
                                const v = videoRefs.current[ov.id];
                                const nextT = Number(e.target.value);
                                if (v && Number.isFinite(nextT)) v.currentTime = nextT;
                              }}
                              className="flex-1 min-w-0 h-1 accent-sky-400 cursor-pointer"
                            />
                            <button
                              type="button"
                              title="Fast forward 5s"
                              onClick={() => {
                                const v = videoRefs.current[ov.id];
                                if (v && Number.isFinite(v.duration)) {
                                  v.currentTime = Math.min(v.duration, v.currentTime + 5);
                                }
                              }}
                              className="px-1 py-0.5 rounded text-[9.5px] font-semibold hover:bg-white/20 cursor-pointer shrink-0"
                            >
                              +5s
                            </button>
                            <span className="text-[9.5px] tabular-nums text-white/75 shrink-0">
                              {Math.floor((videoTimes[ov.id]?.cur || 0) / 60)}:
                              {String(Math.floor((videoTimes[ov.id]?.cur || 0) % 60)).padStart(2, '0')}
                            </span>
                            <button
                              type="button"
                              title={mutedVideos[ov.id] ? 'Unmute' : 'Mute'}
                              onClick={() => {
                                const nextMuted = !mutedVideos[ov.id];
                                setMutedVideos((m) => ({ ...m, [ov.id]: nextMuted }));
                                const v = videoRefs.current[ov.id];
                                if (v) v.muted = nextMuted;
                              }}
                              className="p-1 rounded-full hover:bg-white/20 cursor-pointer shrink-0"
                            >
                              {mutedVideos[ov.id] ? (
                                <VolumeX className="w-3.5 h-3.5" />
                              ) : (
                                <Volume2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        )}
                        {editable && !drawMode && (
                          <button
                            type="button"
                            title="Remove video"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteOverlay(ov.id);
                            }}
                            className="absolute top-1.5 right-1.5 z-20 w-6 h-6 rounded-full bg-black/70 hover:bg-rose-500 text-white flex items-center justify-center opacity-0 group-hover/vid:opacity-100 transition-opacity cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="text-xs text-white/70">Video</span>
                    )}
                  </div>
                  )
                ) : ov.kind === 'image' ? (
                  <div className="relative w-full h-full rounded-xl overflow-hidden shadow-md flex items-center justify-center group/img">
                    {ov.imageUrl && (
                      <img
                        src={ov.imageUrl}
                        alt={ov.text || 'Slide image'}
                        draggable={false}
                        className="w-full h-full object-cover select-none"
                      />
                    )}
                    {editable && !drawMode && (
                      <button
                        type="button"
                        title="Remove image"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteOverlay(ov.id);
                        }}
                        className="absolute top-1.5 right-1.5 z-20 w-6 h-6 rounded-full bg-black/70 hover:bg-rose-500 text-white flex items-center justify-center opacity-0 group-hover/img:opacity-100 transition-opacity cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ) : ov.kind === '3d-text' || ov.kind === '3d-shape' ? (
                  <Slide3DOverlayRenderer
                    overlay={ov}
                    fallbackColor={tpl.accent}
                    editable={editable}
                  />
                ) : ov.kind === '3d-model' ? (
                  <div className="relative w-full h-full rounded-xl overflow-hidden bg-black/[0.04] dark:bg-white/[0.04] flex items-center justify-center group/model">
                    {ov.imageUrl ? (
                      <img
                        src={ov.imageUrl}
                        alt={ov.text || '3D Studio Model'}
                        draggable={false}
                        className="w-full h-full object-contain select-none"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-xs opacity-60">
                        <Box className="w-6 h-6" />
                        <span>{ov.text || '3D Model'}</span>
                      </div>
                    )}
                    {editable && (
                      <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9.5px] font-medium opacity-0 group-hover/model:opacity-100 transition-opacity pointer-events-none truncate max-w-[90%]">
                        3D · {ov.text || 'Scene'}
                      </span>
                    )}
                  </div>
                ) : ov.kind === 'freehand' && ov.points && ov.points.length >= 2 ? (
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="w-full h-full overflow-visible pointer-events-none"
                  >
                    <path
                      d={buildSvgPathFromPoints(ov.points)}
                      fill="none"
                      stroke={inkHex}
                      strokeWidth={ov.borderWidth ?? 3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                ) : ov.kind === 'line' ? (
                  <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="w-full h-full overflow-visible">
                    <line
                      x1="2"
                      y1="10"
                      x2="98"
                      y2="10"
                      stroke={inkHex}
                      strokeWidth={ov.borderWidth ?? 3}
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                ) : ov.kind === 'arrow' ? (
                  <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="w-full h-full overflow-visible">
                    <line
                      x1="4"
                      y1="16"
                      x2="86"
                      y2="16"
                      stroke={inkHex}
                      strokeWidth={ov.borderWidth ?? 3}
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                    <polyline
                      points="74,6 92,16 74,26"
                      fill="none"
                      stroke={inkHex}
                      strokeWidth={ov.borderWidth ?? 3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                ) : ov.kind === 'icon' ? (
                  <IconComp className="w-3/4 h-3/4" style={{ color: inkHex }} />
                ) : ov.kind === 'shape' &&
                  (ov.shape === 'triangle' || ov.shape === 'diamond' || ov.shape === 'callout') ? (
                  <div className="relative w-full h-full flex items-center justify-center">
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full"
                    >
                      {ov.shape === 'triangle' && (
                        <polygon
                          points="50,4 96,96 4,96"
                          fill={fillHex}
                          stroke={ov.borderColor || 'none'}
                          strokeWidth={ov.borderWidth ?? 0}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {ov.shape === 'diamond' && (
                        <polygon
                          points="50,4 96,50 50,96 4,50"
                          fill={fillHex}
                          stroke={ov.borderColor || 'none'}
                          strokeWidth={ov.borderWidth ?? 0}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {ov.shape === 'callout' && (
                        <path
                          d="M 10,8 H 90 A 6,6 0 0 1 96,14 V 68 A 6,6 0 0 1 90,74 H 34 L 16,94 L 22,74 H 10 A 6,6 0 0 1 4,68 V 14 A 6,6 0 0 1 10,8 Z"
                          fill={fillHex}
                          stroke={ov.borderColor || 'none'}
                          strokeWidth={ov.borderWidth ?? 0}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                    </svg>
                    {(ov.text !== undefined || isSelected) &&
                      (editable ? (
                        <input
                          type="text"
                          value={ov.text ?? ''}
                          placeholder=""
                          onPointerDown={(e) => e.stopPropagation()}
                          onFocus={() => onSelectOverlay(ov.id)}
                          onChange={(e) => onUpdateOverlay(ov.id, { text: e.target.value })}
                          className="relative z-10 w-4/5 bg-transparent text-center outline-none font-semibold"
                          style={{
                            fontSize: `${ov.fontSize ?? 13}px`,
                            color: ov.color || '#FFFFFF',
                          }}
                        />
                      ) : ov.text ? (
                        <span
                          className="relative z-10 px-2 text-center font-semibold truncate"
                          style={{ fontSize: `${ov.fontSize ?? 13}px`, color: ov.color || '#FFFFFF' }}
                        >
                          {ov.text}
                        </span>
                      ) : null)}
                  </div>
                ) : editable ? (
                  <input
                    type="text"
                    value={ov.text ?? ''}
                    placeholder={ov.kind === 'shape' ? '' : 'Label'}
                    onPointerDown={(e) => e.stopPropagation()}
                    onFocus={() => onSelectOverlay(ov.id)}
                    onChange={(e) => onUpdateOverlay(ov.id, { text: e.target.value })}
                    className={`w-full h-full bg-transparent px-2.5 text-center outline-none ${
                      ov.fontWeight === 'normal'
                        ? 'font-normal'
                        : ov.fontWeight === 'bold'
                          ? 'font-bold'
                          : 'font-semibold'
                    }`}
                    style={{
                      fontSize: `${ov.fontSize ?? (ov.kind === 'badge' || ov.kind === 'label' ? 12 : 14)}px`,
                      color: ov.kind === 'shape' ? ov.color || '#FFFFFF' : inkHex,
                    }}
                  />
                ) : (
                  <span
                    className="px-2.5 text-center font-semibold truncate"
                    style={{
                      fontSize: `${ov.fontSize ?? (ov.kind === 'badge' || ov.kind === 'label' ? 12 : 14)}px`,
                      color: ov.kind === 'shape' ? ov.color || '#FFFFFF' : inkHex,
                    }}
                  >
                    {ov.text}
                  </span>
                )}

                {/* 8-Handle Resize Chrome */}
                {isSelected && (
                  <>
                    {(
                      [
                        { dir: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                        { dir: 'n', cls: '-top-1 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                        { dir: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                        { dir: 'e', cls: 'top-1/2 -right-1 -translate-y-1/2 cursor-ew-resize' },
                        { dir: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                        { dir: 's', cls: '-bottom-1 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                        { dir: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                        { dir: 'w', cls: 'top-1/2 -left-1 -translate-y-1/2 cursor-ew-resize' },
                      ] as const
                    ).map(({ dir, cls }) => (
                      <div
                        key={dir}
                        onPointerDown={(e) => onStartDrag(e, ov, dir)}
                        title="Drag to resize (hold Shift to snap)"
                        className={`absolute z-30 w-2.5 h-2.5 rounded-full bg-white border-2 border-[#2563EB] shadow-sm hover:scale-125 transition-transform ${cls}`}
                      />
                    ))}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Interactive Freehand Drawing Capture Surface */}
      {editable && drawMode && (
        <div
          onPointerDown={handleDrawPointerDown}
          onPointerMove={handleDrawPointerMove}
          onPointerUp={finishFreehandStroke}
          onPointerCancel={finishFreehandStroke}
          className="absolute inset-0 z-30 cursor-crosshair touch-none"
        >
          {liveStroke.length >= 2 && (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full pointer-events-none">
              <path
                d={buildSvgPathFromPoints(liveStroke)}
                fill="none"
                stroke={drawColor}
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          )}
        </div>
      )}
    </>
  );
}
