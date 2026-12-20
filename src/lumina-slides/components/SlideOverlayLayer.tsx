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
  Plus,
  Shield,
  Star,
  Target,
  Trash2,
  TrendingUp,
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
  drawMode?: boolean;
  drawColor?: string;
  onCommitFreehandOverlay?: (ov: SlideOverlayElement) => void;
}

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
  drawMode = false,
  drawColor = '#2563EB',
  onCommitFreehandOverlay,
}: SlideOverlayLayerProps) {
  const [liveStroke, setLiveStroke] = useState<Array<{ x: number; y: number }>>([]);
  const drawingRef = useRef(false);

  // Allow Delete/Backspace key to remove the selected overlay when not typing in an input
  useEffect(() => {
    if (!editable || !selectedOverlayId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        onDeleteOverlay(selectedOverlayId);
      } else if (e.key === 'Escape') {
        onSelectOverlay(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editable, selectedOverlayId, onDeleteOverlay, onSelectOverlay]);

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

  return (
    <>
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

            return (
              <div
                key={ov.id}
                onPointerDown={(e) => {
                  if (drawMode) return;
                  onStartDrag(e, ov, 'move');
                }}
                onClick={(e) => {
                  if (drawMode) return;
                  e.stopPropagation();
                  if (editable) onSelectOverlay(ov.id);
                }}
                className={`absolute flex items-center justify-center transition-shadow ${
                  drawMode ? 'pointer-events-none' : 'pointer-events-auto'
                } ${editable && !drawMode ? 'cursor-move' : ''} ${radiusClass}`}
                style={{
                  left: `${ov.x}%`,
                  top: `${ov.y}%`,
                  width: `${ov.w}%`,
                  height: `${ov.h}%`,
                  opacity: ov.opacity ?? 1,
                  transform: ov.rotation ? `rotate(${ov.rotation}deg)` : undefined,
                  backgroundColor: isVectorOnly ? 'transparent' : fillHex,
                  border: isSelected
                    ? '2px solid #2563EB'
                    : isVectorOnly
                      ? 'none'
                      : ov.borderWidth && ov.borderColor
                        ? `${ov.borderWidth}px solid ${ov.borderColor}`
                        : ov.kind === 'textbox'
                          ? `1.5px solid ${ov.borderColor || tpl.accent}`
                          : ov.kind === 'label'
                            ? `1px solid ${ov.borderColor || 'rgba(255,255,255,0.22)'}`
                            : 'none',
                  color: inkHex,
                }}
              >
                {/* Kind-Specific Visual Body */}
                {ov.kind === '3d-text' || ov.kind === '3d-shape' ? (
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

                {/* Floating Contextual Layer Toolbar & 8-Handle Resize Chrome */}
                {isSelected && (
                  <>
                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      className={`absolute left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0F172A]/95 text-white shadow-xl border border-white/15 whitespace-nowrap ${
                        showToolbarBelow ? 'top-full mt-2' : 'bottom-full mb-2'
                      }`}
                    >
                      {/* Quick Swatch Color Picker (fill for shapes/labels/boxes, stroke for lines/arrows/draw) */}
                      {ov.kind !== '3d-model' && (
                        <div className="flex items-center gap-1 pr-1.5 border-r border-white/15">
                          {QUICK_COLORS.map((hex) => {
                            const targetProp =
                              ov.kind === 'line' ||
                              ov.kind === 'arrow' ||
                              ov.kind === 'freehand' ||
                              ov.kind === 'icon' ||
                              ov.kind === '3d-text' ||
                              ov.kind === '3d-shape'
                                ? 'color'
                                : 'bgColor';
                            const currentVal = targetProp === 'color' ? ov.color : ov.bgColor;
                            return (
                              <button
                                key={hex}
                                type="button"
                                title={`Set color ${hex}`}
                                onClick={() => onUpdateOverlay(ov.id, { [targetProp]: hex })}
                                className={`w-3.5 h-3.5 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                                  currentVal === hex ? 'ring-2 ring-sky-400 border-white' : 'border-white/30'
                                }`}
                                style={{ backgroundColor: hex }}
                              />
                            );
                          })}
                        </div>
                      )}

                      {/* Font Size / Stroke Size Controls */}
                      {ov.kind !== '3d-model' && (
                        <div className="flex items-center gap-0.5 pr-1 border-r border-white/15">
                          <button
                            type="button"
                            title="Decrease size"
                            onClick={() => {
                              if (ov.kind === 'line' || ov.kind === 'arrow' || ov.kind === 'freehand') {
                                onUpdateOverlay(ov.id, { borderWidth: Math.max(1, (ov.borderWidth ?? 3) - 1) });
                              } else {
                                onUpdateOverlay(ov.id, { fontSize: Math.max(10, (ov.fontSize ?? 14) - 2) });
                              }
                            }}
                            className="p-1 rounded hover:bg-white/15 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="text-[10px] tabular-nums w-5 text-center text-white/80">
                            {ov.kind === 'line' || ov.kind === 'arrow' || ov.kind === 'freehand'
                              ? `${ov.borderWidth ?? 3}p`
                              : ov.fontSize ?? 14}
                          </span>
                          <button
                            type="button"
                            title="Increase size"
                            onClick={() => {
                              if (ov.kind === 'line' || ov.kind === 'arrow' || ov.kind === 'freehand') {
                                onUpdateOverlay(ov.id, { borderWidth: Math.min(10, (ov.borderWidth ?? 3) + 1) });
                              } else {
                                onUpdateOverlay(ov.id, { fontSize: Math.min(64, (ov.fontSize ?? 14) + 2) });
                              }
                            }}
                            className="p-1 rounded hover:bg-white/15 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      )}

                      {/* Opacity cycle */}
                      <button
                        type="button"
                        title="Cycle opacity"
                        onClick={() => {
                          const cur = ov.opacity ?? 1;
                          const next = cur > 0.85 ? 0.7 : cur > 0.45 ? 0.35 : 1;
                          onUpdateOverlay(ov.id, { opacity: next });
                        }}
                        className="px-1.5 py-0.5 rounded text-[10px] font-medium tabular-nums hover:bg-white/15 cursor-pointer"
                      >
                        {Math.round((ov.opacity ?? 1) * 100)}%
                      </button>

                      {/* Layer Order, Duplicate & Delete */}
                      <button
                        type="button"
                        title="Bring forward"
                        onClick={() => onReorderOverlay(ov.id, 'forward')}
                        className="p-1 rounded hover:bg-white/15 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="Send back"
                        onClick={() => onReorderOverlay(ov.id, 'back')}
                        className="p-1 rounded hover:bg-white/15 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="Duplicate layer"
                        onClick={() => onDuplicateOverlay(ov)}
                        className="p-1 rounded hover:bg-white/15 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="Delete layer"
                        onClick={() => onDeleteOverlay(ov.id)}
                        className="p-1 rounded text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>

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
