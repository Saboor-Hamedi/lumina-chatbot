/**
 * SlideOverlayLayer
 * Freeform visual editor layer rendered on top of the 16:9 SlideCanvas.
 * Supports draggable/resizable Labels, multi-line Text Boxes, Shapes, Lines, Arrows,
 * Icons, Freehand Pen Strokes, Videos, Images, and 3D Studio Models.
 * Floating inspector and pen toolbars live in `SlideOverlayInspector.tsx`.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import {
  Award,
  BookOpen,
  Box,
  CheckCircle2,
  Cpu,
  Flame,
  Globe,
  Lightbulb,
  Pause,
  Play,
  Shield,
  Star,
  Target,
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
import { SlideMermaidRenderer } from './SlideMermaidRenderer';
import { SlideDrawToolbar, SlideOverlayInspector } from './SlideOverlayInspector';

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

export type OverlayResizeDir = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface SlideOverlayLayerProps {
  overlays: SlideOverlayElement[];
  allOverlays?: SlideOverlayElement[];
  hideInspector?: boolean;
  presentMode?: boolean;
  tpl: SlideTemplateSpec;
  editable: boolean;
  hostRef: RefObject<HTMLDivElement | null>;
  canvasScale?: number;
  resizeHud?: { id: string; w: number; h: number } | null;
  selectedOverlayId: string | null;
  onSelectOverlay: (id: string | null) => void;
  onStartDrag: (
    e: ReactPointerEvent<HTMLDivElement>,
    ov: SlideOverlayElement,
    mode: OverlayResizeDir
  ) => void;
  onUpdateOverlay: (id: string, patch: Partial<SlideOverlayElement>, pushUndo?: boolean) => void;
  onDeleteOverlay: (id: string) => void;
  onDuplicateOverlay: (ov: SlideOverlayElement) => void;
  onReorderOverlay: (id: string, direction: 'forward' | 'back') => void;
  onPasteOverlay?: (ov: SlideOverlayElement) => void;
  drawMode?: boolean;
  drawColor?: string;
  drawStrokeWidth?: number;
  onChangeDrawColor?: (color: string) => void;
  onChangeDrawStrokeWidth?: (width: number) => void;
  onExitDrawMode?: () => void;
  onUndoLastStroke?: () => void;
  onOpen3DScene?: (vaultPath: string) => void;
  onOpenCanvasScene?: (vaultPath: string) => void;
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
  canvasScale = 1,
  resizeHud = null,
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
  drawStrokeWidth = 3,
  onChangeDrawColor,
  onChangeDrawStrokeWidth,
  onExitDrawMode,
  onUndoLastStroke,
  onOpen3DScene,
  onOpenCanvasScene,
  onCommitFreehandOverlay,
}: SlideOverlayLayerProps) {
  const [liveStroke, setLiveStroke] = useState<Array<{ x: number; y: number }>>([]);
  const [multiIds, setMultiIds] = useState<string[]>([]);
  const [editingOverlayId, setEditingOverlayId] = useState<string | null>(null);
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

  useEffect(() => {
    setOpenSubpanel(null);
    if (editingOverlayId && editingOverlayId !== selectedOverlayId) {
      setEditingOverlayId(null);
    }
  }, [selectedOverlayId, editingOverlayId]);

  useEffect(() => {
    const idSet = new Set(overlays.map((o) => o.id));
    setMultiIds((prev) => {
      const next = prev.filter((id) => idSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [overlays]);

  // Keyboard shortcuts: Esc (exit Draw Mode or clear selection), Delete/Backspace, Ctrl+A/C/V
  useEffect(() => {
    if (!editable || hideInspector) return;
    const pool = allOverlays ?? overlays;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'Escape' && drawMode && onExitDrawMode) {
        e.preventDefault();
        onExitDrawMode();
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
      if (e.key === 'Enter' && selectedOverlayId && multiIds.length < 2) {
        const current = pool.find((o) => o.id === selectedOverlayId);
        if (
          current &&
          (current.kind === 'label' ||
            current.kind === 'badge' ||
            current.kind === 'text' ||
            current.kind === 'textbox' ||
            current.kind === 'shape')
        ) {
          e.preventDefault();
          setEditingOverlayId(current.id);
        }
        return;
      }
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
        setEditingOverlayId(null);
        setMultiIds([]);
        onSelectOverlay(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    editable,
    hideInspector,
    drawMode,
    onExitDrawMode,
    allOverlays,
    overlays,
    selectedOverlayId,
    multiIds,
    onDeleteOverlay,
    onSelectOverlay,
    onPasteOverlay,
  ]);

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
          borderWidth: drawStrokeWidth,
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
  const hasFreehandStrokes = inspectorPool.some((o) => o.kind === 'freehand');

  return (
    <>
      {/* Floating Pen Toolbar during Draw Mode */}
      {!hideInspector && editable && drawMode && (
        <SlideDrawToolbar
          drawColor={drawColor}
          drawStrokeWidth={drawStrokeWidth}
          canUndoStroke={hasFreehandStrokes}
          onChangeDrawColor={onChangeDrawColor}
          onChangeDrawStrokeWidth={onChangeDrawStrokeWidth}
          onUndoLastStroke={onUndoLastStroke}
          onExitDrawMode={onExitDrawMode}
        />
      )}

      {/* Floating Single-Layer & Multi-Select Inspector */}
      {!hideInspector && (
        <SlideOverlayInspector
          selectedOverlay={selectedOverlay}
          multiIds={multiIds}
          editable={editable}
          tpl={tpl}
          openSubpanel={openSubpanel}
          onToggleSubpanel={(panel) => setOpenSubpanel((p) => (p === panel ? null : panel))}
          onUpdateOverlay={onUpdateOverlay}
          onDeleteOverlay={onDeleteOverlay}
          onDuplicateOverlay={onDuplicateOverlay}
          onReorderOverlay={onReorderOverlay}
          onCopyOverlay={(ov) => {
            copiedSlideOverlay = { ...ov };
          }}
          onSelectOverlay={onSelectOverlay}
          onAlignSelected={alignSelected}
          onDeleteMulti={() => {
            for (const id of multiIds) onDeleteOverlay(id);
            setMultiIds([]);
            onSelectOverlay(null);
          }}
          onOpen3DScene={onOpen3DScene}
          onOpenCanvasScene={onOpenCanvasScene}
        />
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
              (ov.kind === 'shape' &&
                (ov.shape === 'triangle' || ov.shape === 'diamond' || ov.shape === 'callout'));

            const radiusClass =
              ov.kind === 'badge' || ov.shape === 'pill' || ov.shape === 'circle'
                ? 'rounded-full'
                : ov.kind === 'label'
                  ? 'rounded-md'
                  : ov.shape === 'rect' && ov.kind === 'shape'
                    ? 'rounded-[3px]'
                    : 'rounded-xl';

            const isThumbnail = !editable && !presentMode;
            const isEditingThis = editable && !drawMode && editingOverlayId === ov.id;
            const isTextEditableKind =
              ov.kind === 'label' ||
              ov.kind === 'badge' ||
              ov.kind === 'text' ||
              ov.kind === 'textbox' ||
              ov.kind === 'shape';
            const scaledFontPx = (logicalPx: number) =>
              `${Math.max(6, Math.round(logicalPx * canvasScale * 10) / 10)}px`;

            return (
              <div
                key={ov.id}
                onPointerDown={(e) => {
                  if (drawMode || isThumbnail || isEditingThis) return;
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
                onDoubleClick={(e) => {
                  if (!editable || drawMode || isThumbnail || !isTextEditableKind) return;
                  e.stopPropagation();
                  onSelectOverlay(ov.id);
                  setEditingOverlayId(ov.id);
                }}
                className={`absolute flex items-center justify-center transition-[box-shadow,opacity] duration-150 ${
                  drawMode || isThumbnail ? 'pointer-events-none' : 'pointer-events-auto'
                } ${
                  editable && !drawMode
                    ? isEditingThis
                      ? 'cursor-text'
                      : 'cursor-move hover:ring-1 hover:ring-[#2563EB]/45'
                    : ''
                } ${radiusClass}`}
                style={{
                  left: `${ov.x}%`,
                  top: `${ov.y}%`,
                  width: `${ov.w}%`,
                  height: `${ov.h}%`,
                  opacity: ov.opacity ?? 1,
                  transform: ov.rotation ? `rotate(${ov.rotation}deg)` : undefined,
                  backgroundColor:
                    isVectorOnly || ov.bgColor === 'transparent' ? 'transparent' : fillHex,
                  border:
                    isSelected || multiIds.includes(ov.id)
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
                  borderRadius: ov.borderRadius !== undefined ? `${ov.borderRadius}px` : undefined,
                  boxShadow:
                    isVectorOnly || ov.bgColor === 'transparent' || ov.shadow === 'none'
                      ? undefined
                      : ov.shadow === 'lifted'
                        ? '0 14px 32px rgba(15,23,42,0.26), 0 4px 10px rgba(15,23,42,0.12)'
                        : ov.kind === 'shape' ||
                            ov.kind === 'label' ||
                            ov.kind === 'badge' ||
                            ov.kind === 'textbox'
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
                      style={{
                        borderRadius: ov.borderRadius !== undefined ? `${ov.borderRadius}px` : '8px',
                      }}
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
                      style={{
                        borderRadius: ov.borderRadius !== undefined ? `${ov.borderRadius}px` : '10px',
                      }}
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
                  (() => {
                    const isCanvasDiagram =
                      Boolean(ov.mermaid) ||
                      Boolean(ov.vaultPath?.endsWith('.lumina.json')) ||
                      Boolean(ov.imageUrl?.startsWith('data:image/svg+xml'));
                    return (
                      <div
                        className={
                          isCanvasDiagram
                            ? 'relative w-full h-full rounded-xl overflow-hidden flex items-center justify-center p-1.5 group/img'
                            : 'relative w-full h-full rounded-xl overflow-hidden shadow-md flex items-center justify-center group/img'
                        }
                      >
                        {ov.mermaid ? (
                          <SlideMermaidRenderer
                            code={ov.mermaid}
                            tpl={tpl}
                            fallbackUrl={ov.imageUrl}
                            alt={ov.text || 'Mermaid diagram'}
                          />
                        ) : (
                          ov.imageUrl && (
                            <img
                              src={ov.imageUrl}
                              alt={ov.text || (isCanvasDiagram ? 'Lumina Canvas diagram' : 'Slide image')}
                              draggable={false}
                              className={`w-full h-full ${isCanvasDiagram ? 'object-contain' : 'object-cover'} select-none`}
                            />
                          )
                        )}
                        {editable && !drawMode && (
                          <button
                            type="button"
                            title={isCanvasDiagram ? 'Remove diagram' : 'Remove image'}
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
                    );
                  })()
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
                      (isEditingThis ? (
                        <div className="relative z-10 w-full h-full flex items-center justify-center px-3 py-1">
                          <textarea
                            autoFocus
                            value={ov.text ?? ''}
                            placeholder="Type…"
                            rows={1}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            onBlur={() => setEditingOverlayId(null)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.stopPropagation();
                                setEditingOverlayId(null);
                              }
                            }}
                            onChange={(e) => onUpdateOverlay(ov.id, { text: e.target.value })}
                            className="w-full bg-transparent text-center outline-none resize-none font-semibold leading-snug ring-1 ring-white/40 rounded px-1"
                            style={{
                              fontSize: scaledFontPx(ov.fontSize ?? 13),
                              color: ov.color || '#FFFFFF',
                            }}
                          />
                        </div>
                      ) : ov.text ? (
                        <span
                          className="relative z-10 w-full px-3 py-1 text-center font-semibold leading-snug whitespace-pre-wrap break-words select-none pointer-events-none max-w-full overflow-hidden"
                          style={{
                            fontSize: scaledFontPx(ov.fontSize ?? 13),
                            color: ov.color || '#FFFFFF',
                          }}
                        >
                          {ov.text}
                        </span>
                      ) : null)}
                  </div>
                ) : ov.kind === 'textbox' ? (
                  isEditingThis ? (
                    <textarea
                      autoFocus
                      value={ov.text ?? ''}
                      placeholder="Type note…"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      onBlur={() => setEditingOverlayId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setEditingOverlayId(null);
                        }
                      }}
                      onChange={(e) => onUpdateOverlay(ov.id, { text: e.target.value })}
                      className={`w-full h-full bg-transparent px-3 py-2 text-left outline-none resize-none leading-snug whitespace-pre-wrap break-words ring-2 ring-inset ring-[#2563EB]/35 ${radiusClass} ${
                        ov.fontWeight === 'normal'
                          ? 'font-normal'
                          : ov.fontWeight === 'bold'
                            ? 'font-bold'
                            : 'font-medium'
                      }`}
                      style={{
                        fontSize: scaledFontPx(ov.fontSize ?? 14),
                        color: inkHex,
                        fontFamily: 'inherit',
                        letterSpacing: 'normal',
                      }}
                    />
                  ) : (
                    <div
                      className={`w-full h-full px-3 py-2 text-left leading-snug whitespace-pre-wrap break-words overflow-hidden select-none pointer-events-none ${
                        ov.fontWeight === 'normal'
                          ? 'font-normal'
                          : ov.fontWeight === 'bold'
                            ? 'font-bold'
                            : 'font-medium'
                      }`}
                      style={{
                        fontSize: scaledFontPx(ov.fontSize ?? 14),
                        color: inkHex,
                        fontFamily: 'inherit',
                        letterSpacing: 'normal',
                      }}
                    >
                      {ov.text || (editable ? 'Double-click to edit' : '')}
                    </div>
                  )
                ) : isEditingThis ? (
                  <div className="w-full h-full px-2.5 py-1 flex items-center justify-center">
                    <textarea
                      autoFocus
                      rows={1}
                      value={ov.text ?? ''}
                      placeholder={ov.kind === 'shape' ? '' : 'Label'}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      onBlur={() => setEditingOverlayId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setEditingOverlayId(null);
                        } else if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          setEditingOverlayId(null);
                        }
                      }}
                      onChange={(e) => onUpdateOverlay(ov.id, { text: e.target.value })}
                      className={`w-full bg-transparent text-center outline-none resize-none leading-snug whitespace-pre-wrap break-words ring-1 ring-current/35 rounded ${
                        ov.fontWeight === 'normal'
                          ? 'font-normal'
                          : ov.fontWeight === 'bold'
                            ? 'font-bold'
                            : 'font-semibold'
                      }`}
                      style={{
                        fontSize: scaledFontPx(ov.fontSize ?? (ov.kind === 'badge' || ov.kind === 'label' ? 12 : 14)),
                        color: ov.kind === 'shape' ? ov.color || '#FFFFFF' : inkHex,
                        fontFamily: 'inherit',
                        letterSpacing: '0.01em',
                      }}
                    />
                  </div>
                ) : (
                  <div
                    className={`w-full h-full px-2.5 py-1 flex items-center justify-center text-center leading-snug whitespace-pre-wrap break-words overflow-hidden select-none pointer-events-none ${
                      ov.fontWeight === 'normal'
                        ? 'font-normal'
                        : ov.fontWeight === 'bold'
                          ? 'font-bold'
                          : 'font-semibold'
                    }`}
                    style={{
                      fontSize: scaledFontPx(ov.fontSize ?? (ov.kind === 'badge' || ov.kind === 'label' ? 12 : 14)),
                      color: ov.kind === 'shape' ? ov.color || '#FFFFFF' : inkHex,
                      fontFamily: 'inherit',
                      letterSpacing: '0.01em',
                    }}
                  >
                    {ov.text || (editable && ov.kind !== 'shape' ? 'Label' : '')}
                  </div>
                )}

                {/* 8-Way Ergonomic Resize Chrome (4 corner circles + 4 side pills with generous hit areas) */}
                {isSelected && !isEditingThis && (
                  <>
                    {(
                      [
                        { dir: 'nw', cls: '-top-1.5 -left-1.5 w-3 h-3 cursor-nwse-resize' },
                        { dir: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 w-5 h-2 cursor-ns-resize' },
                        { dir: 'ne', cls: '-top-1.5 -right-1.5 w-3 h-3 cursor-nesw-resize' },
                        { dir: 'e', cls: 'top-1/2 -right-1.5 -translate-y-1/2 w-2 h-5 cursor-ew-resize' },
                        { dir: 'se', cls: '-bottom-1.5 -right-1.5 w-3 h-3 cursor-nwse-resize' },
                        { dir: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 w-5 h-2 cursor-ns-resize' },
                        { dir: 'sw', cls: '-bottom-1.5 -left-1.5 w-3 h-3 cursor-nesw-resize' },
                        { dir: 'w', cls: 'top-1/2 -left-1.5 -translate-y-1/2 w-2 h-5 cursor-ew-resize' },
                      ] as const
                    ).map(({ dir, cls }) => (
                      <div
                        key={dir}
                        onPointerDown={(e) => onStartDrag(e, ov, dir)}
                        title="Drag to resize (hold Shift to snap)"
                        className={`absolute z-30 rounded-full bg-white border-2 border-[#2563EB] shadow-sm hover:scale-120 transition-transform after:content-[''] after:absolute after:-inset-2 ${cls}`}
                      />
                    ))}

                    {resizeHud && resizeHud.id === ov.id && (
                      <div className="absolute -bottom-7 right-0 z-50 px-1.5 py-0.5 rounded bg-[#0F172A]/90 text-white text-[9.5px] font-mono tabular-nums pointer-events-none shadow-sm">
                        {resizeHud.w} × {resizeHud.h}
                      </div>
                    )}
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
                strokeWidth={drawStrokeWidth}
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
