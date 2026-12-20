/**
 * ResizableSlideBlock
 * Smooth, friendly interactive wrapper for native template text labels and content blocks
 * (Kicker, Title, Subtitle, Bullets, Callout, Metric Labels, Column Headings, Footer).
 *
 * Capabilities:
 * - Click/focus to select just that single label (with soft hover/selection chrome)
 * - Scoped A- / px / A+ font size adjustment affecting ONLY this label
 * - Smooth 60fps pointer-captured resize handles (Right, Bottom, Corner) + drag-to-move grip
 * - Live dimension readout while resizing and 1-click Reset back to template defaults
 * - Zero chrome in thumbnails and Present mode while faithfully applying saved size/offset
 */

import {
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { GripVertical, RotateCcw, Trash2 } from 'lucide-react';
import type { SlideElementStyleOverride } from '../slideTypes';

export interface ResizableSlideBlockProps {
  blockKey: string;
  label: string;
  defaultFontSize: number;
  styleOverride?: SlideElementStyleOverride;
  editable: boolean;
  isSelected: boolean;
  canvasScale: number;
  /** Place floating toolbar below instead of above when near the top of the slide */
  toolbarBelow?: boolean;
  /** Optional className applied to outer wrapper */
  className?: string;
  /** Optional inline style merged onto outer wrapper */
  style?: CSSProperties;
  minWidthPx?: number;
  minHeightPx?: number;
  onSelect: () => void;
  onChangeStyle: (patch: Partial<SlideElementStyleOverride>, pushUndo?: boolean) => void;
  onResetStyle: () => void;
  onDelete?: () => void;
  deleteTitle?: string;
  children: (resolvedFontSize: number) => ReactNode;
}

type BlockDragMode = 'move' | 'e' | 's' | 'se';

export function ResizableSlideBlock({
  label,
  defaultFontSize,
  styleOverride,
  editable,
  isSelected,
  canvasScale,
  toolbarBelow = false,
  className = '',
  style,
  minWidthPx = 64,
  minHeightPx = 24,
  onSelect,
  onChangeStyle,
  onResetStyle,
  onDelete,
  deleteTitle = 'Remove',
  children,
}: ResizableSlideBlockProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [resizeHud, setResizeHud] = useState<{ w: number; h: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const resolvedFontSize = styleOverride?.fontSize ?? defaultFontSize;
  const hasCustomOverride = Boolean(
    styleOverride &&
      (styleOverride.fontSize !== undefined ||
        styleOverride.widthPx !== undefined ||
        styleOverride.heightPx !== undefined ||
        styleOverride.offsetX !== undefined ||
        styleOverride.offsetY !== undefined)
  );

  const safeScale = canvasScale > 0.05 ? canvasScale : 1;

  const startInteraction = (
    e: ReactPointerEvent<HTMLElement>,
    mode: BlockDragMode
  ) => {
    if (!editable) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect();

    const box = boxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = styleOverride?.widthPx ?? Math.round(rect.width / safeScale);
    const startH = styleOverride?.heightPx ?? Math.round(rect.height / safeScale);
    const startOffX = styleOverride?.offsetX ?? 0;
    const startOffY = styleOverride?.offsetY ?? 0;

    setIsDragging(true);
    let rafId = 0;
    let pendingPatch: Partial<SlideElementStyleOverride> | null = null;
    let latestPatch: Partial<SlideElementStyleOverride> | null = null;
    let moved = false;

    const flush = () => {
      rafId = 0;
      if (pendingPatch) {
        onChangeStyle(pendingPatch, false);
        pendingPatch = null;
      }
    };

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / safeScale;
      const dy = (ev.clientY - startY) / safeScale;
      if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) moved = true;

      if (mode === 'move') {
        const nextX = Math.max(-420, Math.min(420, Math.round(startOffX + dx)));
        const nextY = Math.max(-240, Math.min(240, Math.round(startOffY + dy)));
        latestPatch = { offsetX: nextX, offsetY: nextY };
        pendingPatch = latestPatch;
      } else {
        const nextW =
          mode === 'e' || mode === 'se'
            ? Math.max(minWidthPx, Math.min(860, Math.round(startW + dx)))
            : startW;
        const nextH =
          mode === 's' || mode === 'se'
            ? Math.max(minHeightPx, Math.min(440, Math.round(startH + dy)))
            : startH;
        const patch: Partial<SlideElementStyleOverride> = {};
        if (mode === 'e' || mode === 'se') patch.widthPx = nextW;
        if (mode === 's' || mode === 'se') patch.heightPx = nextH;
        latestPatch = patch;
        pendingPatch = patch;
        setResizeHud({ w: nextW, h: nextH });
      }

      if (!rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const onUp = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      setIsDragging(false);
      setResizeHud(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved && latestPatch) {
        onChangeStyle(latestPatch, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const transformVal =
    styleOverride?.offsetX || styleOverride?.offsetY
      ? `translate3d(${styleOverride.offsetX ?? 0}px, ${styleOverride.offsetY ?? 0}px, 0)`
      : undefined;

  const wrapperStyle: CSSProperties = {
    ...style,
    ...(styleOverride?.widthPx ? { width: `${styleOverride.widthPx}px`, maxWidth: '100%' } : {}),
    ...(styleOverride?.heightPx ? { minHeight: `${styleOverride.heightPx}px` } : {}),
    ...(transformVal ? { transform: transformVal } : {}),
  };

  if (!editable) {
    return (
      <div className={className} style={wrapperStyle}>
        {children(resolvedFontSize)}
      </div>
    );
  }

  return (
    <div
      ref={boxRef}
      onPointerDown={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onFocusCapture={() => onSelect()}
      className={`relative pointer-events-auto rounded-lg ${
        isDragging ? '' : 'transition-[box-shadow,background-color] duration-150'
      } ${
        isSelected
          ? 'ring-[1.5px] ring-[#2563EB] bg-[#2563EB]/[0.03] z-20'
          : 'hover:ring-1 hover:ring-[#2563EB]/40'
      } ${className}`}
      style={wrapperStyle}
    >
      {children(resolvedFontSize)}

      {/* Friendly Contextual Micro-Toolbar for this single label */}
      {isSelected && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
          className={`absolute left-0 z-40 inline-flex items-center gap-1 px-1.5 py-1 rounded-full bg-[#0F172A]/95 text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md whitespace-nowrap select-none ${
            toolbarBelow ? '-bottom-9' : '-top-9'
          }`}
        >
          <button
            type="button"
            title={`Drag to move ${label}`}
            onPointerDown={(e) => startInteraction(e, 'move')}
            className="p-1 rounded-full text-white/75 hover:text-white hover:bg-white/15 cursor-grab active:cursor-grabbing"
          >
            <GripVertical className="w-3 h-3" />
          </button>

          <span className="text-[10px] font-medium text-white/75 pr-1 border-r border-white/15 max-w-[84px] truncate">
            {label}
          </span>

          <div className="inline-flex items-center gap-0.5">
            <button
              type="button"
              title={`Decrease ${label} font size`}
              onClick={() =>
                onChangeStyle({ fontSize: Math.max(8, resolvedFontSize - 2) }, true)
              }
              className="px-1.5 py-0.5 rounded-full text-[10px] font-bold hover:bg-white/15 transition-colors cursor-pointer"
            >
              A-
            </button>
            <span className="text-[10px] tabular-nums text-white/85 min-w-[26px] text-center">
              {resolvedFontSize}px
            </span>
            <button
              type="button"
              title={`Increase ${label} font size`}
              onClick={() =>
                onChangeStyle({ fontSize: Math.min(96, resolvedFontSize + 2) }, true)
              }
              className="px-1.5 py-0.5 rounded-full text-[10px] font-bold hover:bg-white/15 transition-colors cursor-pointer"
            >
              A+
            </button>
          </div>

          {hasCustomOverride && (
            <button
              type="button"
              title={`Reset ${label} size & position`}
              onClick={onResetStyle}
              className="p-1 rounded-full text-sky-300 hover:bg-white/15 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              title={deleteTitle}
              onClick={onDelete}
              className="p-1 rounded-full text-rose-300 hover:bg-rose-500/25 hover:text-rose-200 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* Smooth Resize Handles (Right edge pill, Bottom edge pill, Corner dot) */}
      {isSelected && (
        <>
          <div
            onPointerDown={(e) => startInteraction(e, 'e')}
            title="Drag to resize width"
            className="absolute top-1/2 -right-1.5 -translate-y-1/2 z-30 w-2 h-5 rounded-full bg-white border-[1.5px] border-[#2563EB] shadow-sm hover:scale-110 transition-transform cursor-ew-resize after:content-[''] after:absolute after:-inset-2"
          />
          <div
            onPointerDown={(e) => startInteraction(e, 's')}
            title="Drag to resize height"
            className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 z-30 w-5 h-2 rounded-full bg-white border-[1.5px] border-[#2563EB] shadow-sm hover:scale-110 transition-transform cursor-ns-resize after:content-[''] after:absolute after:-inset-2"
          />
          <div
            onPointerDown={(e) => startInteraction(e, 'se')}
            title="Drag corner to resize"
            className="absolute -bottom-1.5 -right-1.5 z-30 w-3 h-3 rounded-full bg-white border-2 border-[#2563EB] shadow-sm hover:scale-125 transition-transform cursor-nwse-resize after:content-[''] after:absolute after:-inset-2"
          />
        </>
      )}

      {/* Live Dimension Readout Badge while resizing */}
      {resizeHud && (
        <div className="absolute -bottom-7 right-0 z-50 px-1.5 py-0.5 rounded bg-[#0F172A]/90 text-white text-[9.5px] font-mono tabular-nums pointer-events-none shadow-sm">
          {resizeHud.w} × {resizeHud.h}
        </div>
      )}
    </div>
  );
}
