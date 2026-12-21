import { useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ImagePlus,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { resolveSlideTemplate } from '../data/slideTemplates';
import { OoxmlSlideRenderer } from './OoxmlSlideRenderer';
import { computeSlideSnap, type SnapGuideLine } from '../utils/slideSnapGuides';
import { isVideoMediaUrl } from '../utils/slideWorkspaceMedia';
import {
  makeSlideId,
  type ActiveSlideSelection,
  type SlideBrandKit,
  type SlideElementStyleOverride,
  type SlideImagePosition,
  type SlideImageRadius,
  type SlideItem,
  type SlideMasterTheme,
  type SlideOverlayElement,
  type SlideTemplateId,
  type SlideTemplateSpec,
} from '../slideTypes';
import { buildEditorialSlideVisualUrl } from '../utils/slideVisualArt';
import { SlideChartView } from './SlideChartView';
import { KatexMathBlock } from './KatexMathBlock';
import { SlideOverlayLayer } from './SlideOverlayLayer';
import { ResizableSlideBlock } from './ResizableSlideBlock';
import { uploadSlideMediaFile } from '../utils/slideMediaUpload';

function imageRadiusClass(radius?: SlideImageRadius): string {
  switch (radius) {
    case 'none':
      return 'rounded-none';
    case 'md':
      return 'rounded-md';
    case 'full':
      return 'rounded-full';
    default:
      return 'rounded-xl';
  }
}

interface SlideCanvasProps {
  slide: SlideItem;
  deckTitle: string;
  deckAuthor?: string;
  deckUpdatedAt?: string;
  templateId: SlideTemplateId;
  brand?: SlideBrandKit;
  master?: SlideMasterTheme;
  direction?: 'ltr' | 'rtl';
  presentMode?: boolean;
  slideIndex: number;
  totalSlides: number;
  editable?: boolean;
  onChangeSlide?: (patch: Partial<SlideItem>, pushUndo?: boolean) => void;
  onRequestAiImage?: () => void;
  onUploadImageFile?: (file: File) => void;
  isGeneratingImage?: boolean;
  drawMode?: boolean;
  drawColor?: string;
  drawStrokeWidth?: number;
  onChangeDrawColor?: (color: string) => void;
  onChangeDrawStrokeWidth?: (width: number) => void;
  onExitDrawMode?: () => void;
  onUndoLastStroke?: () => void;
  onOpen3DScene?: (vaultPath: string) => void;
  onOpenCanvasScene?: (vaultPath: string) => void;
  activeSelection?: ActiveSlideSelection;
  onSelectionChange?: (selection: ActiveSlideSelection) => void;
  className?: string;
}

const LOGICAL_W = 960;
const LOGICAL_H = 540;
const POSITION_CYCLE: SlideImagePosition[] = ['right', 'left', 'top', 'background'];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(59,130,246,${alpha})`;
  return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${alpha})`;
}

function SlideMotifOverlay({ tpl }: { tpl: SlideTemplateSpec }) {
  switch (tpl.motif) {
    case 'architectural-grid':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 960 540" aria-hidden="true">
          {Array.from({ length: 15 }, (_, i) => (
            <line
              key={`vx-${i}`}
              x1={(i + 1) * 60}
              y1="0"
              x2={(i + 1) * 60}
              y2="540"
              stroke={hexToRgba(tpl.accent, tpl.isDark ? 0.08 : 0.06)}
              strokeWidth="1"
            />
          ))}
          {Array.from({ length: 8 }, (_, i) => (
            <line
              key={`hy-${i}`}
              x1="0"
              y1={(i + 1) * 60}
              x2="960"
              y2={(i + 1) * 60}
              stroke={hexToRgba(tpl.accent, tpl.isDark ? 0.08 : 0.06)}
              strokeWidth="1"
            />
          ))}
          <rect x="0" y="0" width="960" height="4" fill={tpl.accent} />
        </svg>
      );
    case 'split-rail':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 960 540" aria-hidden="true">
          <rect x="0" y="0" width="13" height="540" fill={hexToRgba(tpl.accent, tpl.isDark ? 0.16 : 0.1)} />
          <rect x="0" y="0" width="4" height="540" fill={tpl.accent} />
        </svg>
      );
    case 'editorial-rule':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 960 540" aria-hidden="true">
          <line x1="48" y1="34" x2="912" y2="34" stroke={hexToRgba(tpl.titleColor, 0.16)} strokeWidth="1" />
          <line x1="48" y1="497" x2="912" y2="497" stroke={hexToRgba(tpl.titleColor, 0.16)} strokeWidth="1" />
          <rect x="48" y="33" width="56" height="3" fill={tpl.accent} />
        </svg>
      );
    case 'swiss-blocks':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 960 540" aria-hidden="true">
          <defs>
            <linearGradient id={`sw-band-${tpl.id}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={tpl.accentSecondary} stopOpacity="0" />
              <stop offset="100%" stopColor={tpl.accentSecondary} stopOpacity="0.06" />
            </linearGradient>
          </defs>
          <rect x="56" y="0" width="44" height="3.5" rx="1.75" fill={tpl.accent} />
          <rect x="820" y="0" width="140" height="540" fill={`url(#sw-band-${tpl.id})`} />
        </svg>
      );
    case 'corner-frame':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 960 540" aria-hidden="true">
          <rect
            x="24"
            y="24"
            width="912"
            height="492"
            fill="none"
            stroke={hexToRgba(tpl.accent, 0.36)}
            strokeWidth="1"
          />
          <rect x="24" y="24" width="36" height="2.5" fill={tpl.accent} />
          <rect x="24" y="24" width="2.5" height="36" fill={tpl.accent} />
          <rect x="900" y="513.5" width="36" height="2.5" fill={tpl.accent} />
          <rect x="933.5" y="480" width="2.5" height="36" fill={tpl.accent} />
        </svg>
      );
    case 'subtle-orb':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 960 540" aria-hidden="true">
          <defs>
            <radialGradient id={`orbA-${tpl.id}`} cx="85%" cy="16%" r="48%">
              <stop offset="0%" stopColor={tpl.accent} stopOpacity="0.24" />
              <stop offset="100%" stopColor={tpl.accent} stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`orbB-${tpl.id}`} cx="14%" cy="88%" r="42%">
              <stop offset="0%" stopColor={tpl.accentSecondary} stopOpacity="0.16" />
              <stop offset="100%" stopColor={tpl.accentSecondary} stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="960" height="540" fill={`url(#orbA-${tpl.id})`} />
          <rect width="960" height="540" fill={`url(#orbB-${tpl.id})`} />
        </svg>
      );
    case 'diagonal-band':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 960 540" aria-hidden="true">
          <defs>
            <linearGradient id={`diag-${tpl.id}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={tpl.accent} stopOpacity={tpl.isDark ? '0.10' : '0.07'} />
              <stop offset="100%" stopColor={tpl.accentSecondary} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <polygon points="790,0 960,0 960,540 875,540" fill={`url(#diag-${tpl.id})`} />
          <line x1="790" y1="0" x2="875" y2="540" stroke={hexToRgba(tpl.accent, 0.14)} strokeWidth="1" />
        </svg>
      );
    case 'dot-matrix':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 960 540" aria-hidden="true">
          <defs>
            <pattern id={`dots-${tpl.id}`} width="32" height="32" patternUnits="userSpaceOnUse">
              <circle cx="16" cy="16" r="1" fill={hexToRgba(tpl.accent, 0.22)} />
            </pattern>
          </defs>
          <rect width="960" height="540" fill={`url(#dots-${tpl.id})`} />
        </svg>
      );
    case 'monolith-bar':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 960 540" aria-hidden="true">
          <rect x="56" y="34" width="38" height="3.5" rx="1.75" fill={tpl.accent} />
          <line x1="56" y1="494" x2="904" y2="494" stroke={hexToRgba(tpl.accent, 0.14)} strokeWidth="1" />
        </svg>
      );
    case 'blueprint':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 960 540" aria-hidden="true">
          <defs>
            <pattern id={`bp-${tpl.id}`} width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke={hexToRgba(tpl.accent, 0.15)} strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="960" height="540" fill={`url(#bp-${tpl.id})`} />
          <rect x="28" y="28" width="904" height="484" fill="none" stroke={hexToRgba(tpl.accent, 0.35)} strokeWidth="1" />
        </svg>
      );
  }
}

interface SlideImageFrameProps {
  url: string;
  fallbackUrl: string;
  alt: string;
  caption?: string;
  fit: 'cover' | 'contain';
  position: SlideImagePosition;
  focalX?: number;
  focalY?: number;
  radius?: SlideImageRadius;
  tpl: SlideTemplateSpec;
  editable: boolean;
  isGeneratingImage: boolean;
  onCyclePosition: () => void;
  onToggleFit: () => void;
  onRequestAiImage?: () => void;
  onTriggerUpload: () => void;
  onRemoveImage: () => void;
  onChangeCaption?: (caption: string) => void;
}

function SlideImageFrame({
  url,
  fallbackUrl,
  alt,
  caption,
  fit,
  position,
  focalX,
  focalY,
  radius,
  tpl,
  editable,
  isGeneratingImage,
  onCyclePosition,
  onToggleFit,
  onRequestAiImage,
  onTriggerUpload,
  onRemoveImage,
  onChangeCaption,
}: SlideImageFrameProps) {
  const [srcFailed, setSrcFailed] = useState(false);

  useEffect(() => {
    setSrcFailed(false);
  }, [url]);

  const effectiveUrl = srcFailed ? fallbackUrl : url;

  return (
    <div className="group/img relative w-full h-full flex flex-col min-h-0">
      <div
        className={`relative flex-1 min-h-0 ${imageRadiusClass(radius)} overflow-hidden`}
        style={{
          backgroundColor: tpl.surface,
          border: `1px solid ${tpl.surfaceBorder}`,
        }}
      >
        {isVideoMediaUrl(effectiveUrl) ? (
          <video
            src={effectiveUrl}
            controls
            playsInline
            loop
            className={`w-full h-full bg-black ${fit === 'contain' ? 'object-contain' : 'object-cover'}`}
          />
        ) : (
          <img
            src={effectiveUrl}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setSrcFailed(true)}
            className={`w-full h-full ${fit === 'contain' ? 'object-contain p-2' : 'object-cover'}`}
            style={{
              objectPosition: `${focalX ?? 50}% ${focalY ?? 50}%`,
            }}
          />
        )}

        {isGeneratingImage && (
          <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px] flex items-center justify-center">
            <span className="px-3 py-1.5 rounded-lg bg-black/75 text-white text-[12px] font-medium">
              Creating visual…
            </span>
          </div>
        )}

        {editable && !isGeneratingImage && (
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1 opacity-0 group-hover/img:opacity-100 focus-within:opacity-100 transition-opacity bg-[#0F131B]/82 backdrop-blur-md text-white p-1 rounded-[8px] border border-white/15">
            <button
              type="button"
              onClick={onCyclePosition}
              title={`Image position: ${position} (click to switch)`}
              className="w-7 h-7 rounded-[6px] flex items-center justify-center hover:bg-white/15 transition-colors cursor-pointer"
            >
              <MoveHorizontal className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleFit}
              title={fit === 'cover' ? 'Switch to Fit (contain)' : 'Switch to Fill (cover)'}
              className="w-7 h-7 rounded-[6px] flex items-center justify-center hover:bg-white/15 transition-colors cursor-pointer"
            >
              {fit === 'cover' ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onTriggerUpload}
              title="Replace with local image"
              className="w-7 h-7 rounded-[6px] flex items-center justify-center hover:bg-white/15 transition-colors cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
            </button>
            {onRequestAiImage && (
              <button
                type="button"
                onClick={onRequestAiImage}
                title="Generate AI visual for this slide"
                className="w-7 h-7 rounded-[6px] flex items-center justify-center hover:bg-white/15 text-[#93C5FD] transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onRemoveImage}
              title="Remove image"
              className="w-7 h-7 rounded-[6px] flex items-center justify-center hover:bg-rose-500/30 text-rose-300 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {(caption || editable) && (
        <div className="mt-1.5">
          {editable ? (
            <input
              type="text"
              value={caption ?? ''}
              placeholder="Optional caption"
              onChange={(e) => onChangeCaption?.(e.target.value)}
              className="w-full bg-transparent text-[10.5px] border border-transparent hover:border-current/20 focus:border-current/40 focus:outline-none rounded px-1 -mx-1"
              style={{ color: tpl.mutedColor }}
            />
          ) : (
            caption && (
              <div className="text-[10.5px] truncate" style={{ color: tpl.mutedColor }}>
                {caption}
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Exact 16:9 responsive presentation slide canvas scaled smoothly via ResizeObserver
 * from a fixed 960x540 logical frame so thumbnails, main stage, fullscreen present,
 * and HiDPI PDF exports share identical visual geometry and crisp image framing.
 */
export function SlideCanvas({
  slide,
  deckTitle,
  deckAuthor,
  deckUpdatedAt,
  templateId,
  brand,
  master,
  direction = 'ltr',
  presentMode = false,
  slideIndex,
  totalSlides,
  editable = false,
  onChangeSlide,
  onRequestAiImage,
  onUploadImageFile,
  isGeneratingImage = false,
  drawMode = false,
  drawColor = '#2563EB',
  drawStrokeWidth = 3,
  onChangeDrawColor,
  onChangeDrawStrokeWidth,
  onExitDrawMode,
  onUndoLastStroke,
  onOpen3DScene,
  onOpenCanvasScene,
  activeSelection,
  onSelectionChange,
  className = '',
}: SlideCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [scale, setScale] = useState(1);
  const [dragOver, setDragOver] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);
  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null);
  const [quizRevealed, setQuizRevealed] = useState(false);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [selectedNativeKey, setSelectedNativeKey] = useState<string | null>(null);
  const [selectedOoxmlIdx, setSelectedOoxmlIdx] = useState<number | null>(null);
  const [overlayResizeHud, setOverlayResizeHud] = useState<{ id: string; w: number; h: number } | null>(null);
  const [isDraggingOverlay, setIsDraggingOverlay] = useState(false);
  const [activeSnapGuides, setActiveSnapGuides] = useState<SnapGuideLine[]>([]);
  const tpl = resolveSlideTemplate(templateId, brand, master);

  const snap5 = (v: number) => Math.round(v / 5) * 5;

  const overlayKindLabel = (ov?: SlideOverlayElement): string => {
    if (!ov) return 'Label';
    switch (ov.kind) {
      case 'label':
      case 'badge':
        return 'Label';
      case 'text':
      case 'textbox':
        return 'Text Box';
      case '3d-text':
        return '3D Text';
      case 'shape':
        return 'Shape';
      case 'image':
        return 'Image';
      case 'video':
        return 'Video';
      case '3d-shape':
      case '3d-model':
        return '3D Model';
      default:
        return 'Element';
    }
  };

  const defaultOverlayFontSize = (ov?: SlideOverlayElement): number => {
    if (!ov) return 14;
    if (ov.kind === '3d-text') return 36;
    if (ov.kind === 'label' || ov.kind === 'badge') return 12;
    return 14;
  };

  const selectOverlay = (id: string | null) => {
    setSelectedOverlayId(id);
    setSelectedNativeKey(null);
    setSelectedOoxmlIdx(null);
    if (!id) {
      onSelectionChange?.(null);
      return;
    }
    const ov = (slide.overlays ?? []).find((o) => o.id === id);
    onSelectionChange?.({
      kind: 'overlay',
      id,
      label: overlayKindLabel(ov),
      fontSize: ov?.fontSize ?? defaultOverlayFontSize(ov),
    });
  };

  const selectOoxml = (index: number | null) => {
    setSelectedOoxmlIdx(index);
    setSelectedOverlayId(null);
    setSelectedNativeKey(null);
    if (index === null) {
      onSelectionChange?.(null);
      return;
    }
    const el = slide.ooxmlScene?.elements[index];
    const firstPt =
      el?.kind === 'shape'
        ? el.paragraphs?.flatMap((p) => p.runs).find((r) => typeof r.fontSizePt === 'number')?.fontSizePt ?? 16
        : undefined;
    onSelectionChange?.({
      kind: 'ooxml',
      index,
      label: el?.kind === 'shape' ? 'Label' : el?.kind === 'table' ? 'Table' : 'Element',
      fontSize: firstPt,
    });
  };

  const selectNative = (blockKey: string, label: string, defaultFontSize: number) => {
    setSelectedNativeKey(blockKey);
    setSelectedOverlayId(null);
    setSelectedOoxmlIdx(null);
    onSelectionChange?.({
      kind: 'native',
      blockKey,
      label,
      defaultFontSize,
      fontSize: slide.elementStyles?.[blockKey]?.fontSize ?? defaultFontSize,
    });
  };

  const clearAllSelection = () => {
    if (selectedOverlayId || selectedNativeKey || selectedOoxmlIdx !== null) {
      setSelectedOverlayId(null);
      setSelectedNativeKey(null);
      setSelectedOoxmlIdx(null);
      onSelectionChange?.(null);
    }
  };

  useEffect(() => {
    if (activeSelection === null) {
      setSelectedOverlayId(null);
      setSelectedNativeKey(null);
      setSelectedOoxmlIdx(null);
    } else if (activeSelection && activeSelection.kind === 'overlay') {
      setSelectedOverlayId(activeSelection.id);
      setSelectedNativeKey(null);
      setSelectedOoxmlIdx(null);
    }
  }, [activeSelection]);

  const updateNativeElementStyle = (
    blockKey: string,
    patch: Partial<SlideElementStyleOverride>,
    pushUndo = false
  ) => {
    const prevAll = slide.elementStyles ?? {};
    const prevEntry = prevAll[blockKey] ?? {};
    const nextEntry: SlideElementStyleOverride = { ...prevEntry, ...patch };
    onChangeSlide?.(
      {
        elementStyles: {
          ...prevAll,
          [blockKey]: nextEntry,
        },
      },
      pushUndo
    );
  };

  const resetNativeElementStyle = (blockKey: string) => {
    const prevAll = { ...(slide.elementStyles ?? {}) };
    delete prevAll[blockKey];
    onChangeSlide?.(
      {
        elementStyles: Object.keys(prevAll).length > 0 ? prevAll : undefined,
      },
      true
    );
  };

  const updateOverlay = (ovId: string, patch: Partial<SlideOverlayElement>, pushUndo = false) => {
    const next = (slide.overlays ?? []).map((o) => (o.id === ovId ? { ...o, ...patch } : o));
    onChangeSlide?.({ overlays: next }, pushUndo);
  };

  const deleteOverlay = (ovId: string) => {
    onChangeSlide?.({ overlays: (slide.overlays ?? []).filter((o) => o.id !== ovId) }, true);
    if (selectedOverlayId === ovId) selectOverlay(null);
  };

  const duplicateOverlay = (ov: SlideOverlayElement) => {
    const copy: SlideOverlayElement = {
      ...ov,
      id: makeSlideId('ov'),
      x: Math.min(88, ov.x + 3),
      y: Math.min(84, ov.y + 3),
    };
    onChangeSlide?.({ overlays: [...(slide.overlays ?? []), copy] }, true);
    selectOverlay(copy.id);
  };

  const reorderOverlay = (ovId: string, direction: 'forward' | 'back') => {
    const list = [...(slide.overlays ?? [])];
    const idx = list.findIndex((o) => o.id === ovId);
    if (idx === -1) return;
    const target = direction === 'forward' ? Math.min(list.length - 1, idx + 1) : Math.max(0, idx - 1);
    if (target === idx) return;
    const [item] = list.splice(idx, 1);
    list.splice(target, 0, item);
    onChangeSlide?.({ overlays: list }, true);
  };

  const commitFreehandOverlay = (ov: SlideOverlayElement) => {
    onChangeSlide?.({ overlays: [...(slide.overlays ?? []), ov] }, true);
  };

  type ResizeDir = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

  const startOverlayDrag = (
    e: ReactPointerEvent<HTMLDivElement>,
    ov: SlideOverlayElement,
    mode: ResizeDir
  ) => {
    if (!editable) return;
    e.preventDefault();
    e.stopPropagation();
    selectOverlay(ov.id);
    const hostRect = hostRef.current?.getBoundingClientRect();
    if (!hostRect || hostRect.width === 0 || hostRect.height === 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = ov.x;
    const origY = ov.y;
    const origW = ov.w;
    const origH = ov.h;
    const minW = 3;
    const minH = 2.5;
    const siblingOverlays = (slide.overlays ?? [])
      .filter((o) => o.id !== ov.id)
      .map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h }));
    setIsDraggingOverlay(true);

    let rafId = 0;
    let pendingPatch: Partial<SlideOverlayElement> | null = null;
    let latestPatch: Partial<SlideOverlayElement> | null = null;
    let pendingGuides: SnapGuideLine[] | null = null;
    let moved = false;

    const flush = () => {
      rafId = 0;
      if (pendingGuides !== null) {
        setActiveSnapGuides(pendingGuides);
        pendingGuides = null;
      }
      if (pendingPatch) {
        updateOverlay(ov.id, pendingPatch, false);
        pendingPatch = null;
      }
    };

    const onMove = (ev: PointerEvent) => {
      const snap = ev.shiftKey ? snap5 : (v: number) => Math.round(v * 10) / 10;
      const dx = ((ev.clientX - startX) / hostRect.width) * 100;
      const dy = ((ev.clientY - startY) / hostRect.height) * 100;
      if (Math.abs(dx) > 0.15 || Math.abs(dy) > 0.15) moved = true;

      if (mode === 'move') {
        const rawX = Math.max(0, Math.min(100 - origW, origX + dx));
        const rawY = Math.max(0, Math.min(100 - origH, origY + dy));
        if (ev.shiftKey) {
          pendingGuides = [];
          latestPatch = { x: snap5(rawX), y: snap5(rawY) };
          pendingPatch = latestPatch;
        } else {
          const snapped = computeSlideSnap(
            { x: rawX, y: rawY, w: origW, h: origH },
            siblingOverlays,
            { threshold: 1.25, disabled: ev.altKey }
          );
          pendingGuides = snapped.guides;
          latestPatch = {
            x: Math.max(0, Math.min(100 - origW, snapped.x)),
            y: Math.max(0, Math.min(100 - origH, snapped.y)),
          };
          pendingPatch = latestPatch;
        }
      } else {
        pendingGuides = [];
        let x = origX;
        let y = origY;
        let w = origW;
        let h = origH;

        if (mode.includes('e')) {
          w = Math.max(minW, Math.min(100 - origX, snap(origW + dx)));
        }
        if (mode.includes('s')) {
          h = Math.max(minH, Math.min(100 - origY, snap(origH + dy)));
        }
        if (mode.includes('w')) {
          const nextX = Math.max(0, Math.min(origX + origW - minW, snap(origX + dx)));
          w = origW + (origX - nextX);
          x = nextX;
        }
        if (mode.includes('n')) {
          const nextY = Math.max(0, Math.min(origY + origH - minH, snap(origY + dy)));
          h = origH + (origY - nextY);
          y = nextY;
        }

        latestPatch = { x, y, w, h };
        pendingPatch = latestPatch;
        setOverlayResizeHud({
          id: ov.id,
          w: Math.round((w / 100) * LOGICAL_W),
          h: Math.round((h / 100) * LOGICAL_H),
        });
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
      setIsDraggingOverlay(false);
      setActiveSnapGuides([]);
      setOverlayResizeHud(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved && latestPatch) {
        updateOverlay(ov.id, latestPatch, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  useEffect(() => {
    setBgFailed(false);
  }, [slide.image?.url]);

  useEffect(() => {
    setSelectedQuizIdx(null);
    setQuizRevealed(false);
    setSelectedOverlayId(null);
    setSelectedNativeKey(null);
    setSelectedOoxmlIdx(null);
    setOverlayResizeHud(null);
  }, [slide.id]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setScale(rect.width / LOGICAL_W);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fallbackArtUrl = useMemo(
    () => buildEditorialSlideVisualUrl(slide.image?.prompt || slide.title || deckTitle, templateId),
    [slide.image?.prompt, slide.title, deckTitle, templateId]
  );

  const effectiveImage = useMemo(() => {
    if (slide.image?.url) return slide.image;
    if (slide.layout === 'visual') {
      return {
        url: fallbackArtUrl,
        alt: slide.title,
        position: 'right' as SlideImagePosition,
        fit: 'cover' as const,
      };
    }
    return null;
  }, [slide.image, slide.layout, slide.title, fallbackArtUrl]);

  const hasBgImage = effectiveImage?.position === 'background';
  const hasSplitImage =
    Boolean(effectiveImage) &&
    (effectiveImage!.position === 'right' || effectiveImage!.position === 'left') &&
    (slide.layout === 'title' ||
      slide.layout === 'visual' ||
      slide.layout === 'bullets' ||
      slide.layout === 'closing');
  const hasTopImage =
    Boolean(effectiveImage) &&
    effectiveImage!.position === 'top' &&
    (slide.layout === 'visual' || slide.layout === 'bullets' || slide.layout === 'closing');

  const inputBase =
    'bg-transparent border border-transparent hover:border-current/20 focus:border-current/45 focus:outline-none rounded px-1 -mx-1 transition-colors w-full resize-none';

  const dateLabel = deckUpdatedAt
    ? new Date(deckUpdatedAt).toLocaleDateString()
    : new Date().toLocaleDateString();

  const handleCyclePosition = () => {
    if (!effectiveImage) return;
    const nextIdx = (POSITION_CYCLE.indexOf(effectiveImage.position) + 1) % POSITION_CYCLE.length;
    onChangeSlide?.({
      image: {
        ...effectiveImage,
        position: POSITION_CYCLE[nextIdx],
      },
    });
  };

  const handleToggleFit = () => {
    if (!effectiveImage) return;
    onChangeSlide?.({
      image: {
        ...effectiveImage,
        fit: effectiveImage.fit === 'contain' ? 'cover' : 'contain',
      },
    });
  };

  const handleRemoveImage = () => {
    onChangeSlide?.({
      image: undefined,
      layout: slide.layout === 'visual' ? 'bullets' : slide.layout,
    });
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!editable) return;
    const types = Array.from(e.dataTransfer.types ?? []);
    const isSupported =
      types.includes('application/x-lumina-slide-overlay') ||
      types.includes('Files');
    if (!isSupported) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDragOver(true);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!editable) return;
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);

    // Drag-and-drop shape/3D/label directly from the Shapes Collection onto exact drop point
    const rawOverlay = e.dataTransfer.getData('application/x-lumina-slide-overlay');
    if (rawOverlay) {
      try {
        const parsed = JSON.parse(rawOverlay) as SlideOverlayElement;
        const rect = hostRef.current?.getBoundingClientRect();
        let dropX = parsed.x ?? 40;
        let dropY = parsed.y ?? 35;
        if (rect && rect.width > 0 && rect.height > 0) {
          const pctX = ((e.clientX - rect.left) / rect.width) * 100;
          const pctY = ((e.clientY - rect.top) / rect.height) * 100;
          dropX = Math.max(2, Math.min(98 - parsed.w, Math.round((pctX - parsed.w / 2) * 10) / 10));
          dropY = Math.max(2, Math.min(98 - parsed.h, Math.round((pctY - parsed.h / 2) * 10) / 10));
        }
        const inserted: SlideOverlayElement = {
          ...parsed,
          id: makeSlideId('ov'),
          x: dropX,
          y: dropY,
        };
        onChangeSlide?.({ overlays: [...(slide.overlays ?? []), inserted] }, true);
        selectOverlay(inserted.id);
        return;
      } catch {
        // Fall through to file drop
      }
    }

    const file =
      e.dataTransfer.files?.[0] ??
      Array.from(e.dataTransfer.items ?? [])
        .find((it) => it.kind === 'file')
        ?.getAsFile() ??
      null;
    if (file) {
      const isVideo =
        file.type.startsWith('video/') || /\.(mp4|webm|mov|ogg|m4v|mkv)$/i.test(file.name);
      if (isVideo) {
        const blobUrl = URL.createObjectURL(file);
        const rect = hostRef.current?.getBoundingClientRect();
        const w = 52;
        const h = 52;
        let x = 24;
        let y = 24;
        if (rect && rect.width > 0 && rect.height > 0) {
          const pctX = ((e.clientX - rect.left) / rect.width) * 100;
          const pctY = ((e.clientY - rect.top) / rect.height) * 100;
          x = Math.max(2, Math.min(98 - w, Math.round((pctX - w / 2) * 10) / 10));
          y = Math.max(2, Math.min(98 - h, Math.round((pctY - h / 2) * 10) / 10));
        }
        const videoId = makeSlideId('vid');
        const videoOv: SlideOverlayElement = {
          id: videoId,
          kind: 'video',
          x,
          y,
          w,
          h,
          text: file.name.replace(/\.[^.]+$/, ''),
          imageUrl: blobUrl,
          opacity: 1,
        };
        const withBlob = [...(slide.overlays ?? []), videoOv];
        onChangeSlide?.({ overlays: withBlob }, true);
        selectOverlay(videoId);
        // Upload to local HTTP 206 media server so video seeks smoothly & persists across reloads
        void uploadSlideMediaFile(file).then((persistedUrl) => {
          if (!persistedUrl) return;
          onChangeSlide?.({
            overlays: withBlob.map((o) => (o.id === videoId ? { ...o, imageUrl: persistedUrl } : o)),
          });
        });
        return;
      }
      if (file.type.startsWith('image/')) {
        // On blank slides or slides that already have a hero image, drop as a freeform draggable/resizable image overlay!
        if (slide.layout === 'blank' || Boolean(slide.image?.url) || !onUploadImageFile) {
          const blobUrl = URL.createObjectURL(file);
          const rect = hostRef.current?.getBoundingClientRect();
          const w = 44;
          const h = 48;
          let x = 28;
          let y = 24;
          if (rect && rect.width > 0 && rect.height > 0) {
            const pctX = ((e.clientX - rect.left) / rect.width) * 100;
            const pctY = ((e.clientY - rect.top) / rect.height) * 100;
            x = Math.max(2, Math.min(98 - w, Math.round((pctX - w / 2) * 10) / 10));
            y = Math.max(2, Math.min(98 - h, Math.round((pctY - h / 2) * 10) / 10));
          }
          const imgId = makeSlideId('img');
          const imgOv: SlideOverlayElement = {
            id: imgId,
            kind: 'image',
            x,
            y,
            w,
            h,
            text: file.name.replace(/\.[^.]+$/, ''),
            imageUrl: blobUrl,
            opacity: 1,
          };
          const withImgBlob = [...(slide.overlays ?? []), imgOv];
          onChangeSlide?.({ overlays: withImgBlob }, true);
          selectOverlay(imgId);
          void uploadSlideMediaFile(file).then((persistedUrl) => {
            if (!persistedUrl) return;
            onChangeSlide?.({
              overlays: withImgBlob.map((o) => (o.id === imgId ? { ...o, imageUrl: persistedUrl } : o)),
            });
          });
          return;
        }
        onUploadImageFile(file);
      }
    }
  };

  const renderImageFrame = () => {
    if (!effectiveImage) return null;
    return (
      <SlideImageFrame
        url={effectiveImage.url}
        fallbackUrl={fallbackArtUrl}
        alt={effectiveImage.alt || slide.title}
        caption={effectiveImage.caption}
        fit={effectiveImage.fit ?? 'cover'}
        position={effectiveImage.position}
        focalX={effectiveImage.focalX}
        focalY={effectiveImage.focalY}
        radius={effectiveImage.radius}
        tpl={tpl}
        editable={editable}
        isGeneratingImage={isGeneratingImage}
        onCyclePosition={handleCyclePosition}
        onToggleFit={handleToggleFit}
        onRequestAiImage={onRequestAiImage}
        onTriggerUpload={() => uploadInputRef.current?.click()}
        onRemoveImage={handleRemoveImage}
        onChangeCaption={(caption) =>
          onChangeSlide?.({
            image: { ...effectiveImage, caption },
          })
        }
      />
    );
  };

  const renderBulletsColumn = (compact = false) => {
    const bullets = slide.bullets ?? [];
    const totalChars = bullets.reduce((acc, b) => acc + b.length, 0);
    const isDense = compact || bullets.length >= 6 || totalChars > 340;
    const isUltraDense = bullets.length >= 9 || totalChars > 560;
    const listSpace = isUltraDense
      ? 'space-y-1'
      : isDense
        ? 'space-y-1.5'
        : compact
          ? 'space-y-2.5'
          : 'space-y-3';
    const bulletDefaultFs = isUltraDense ? 11 : isDense ? 12.5 : compact ? 14 : 15.5;
    const lineHeightCls = isUltraDense
      ? 'leading-[1.25]'
      : isDense
        ? 'leading-[1.3]'
        : 'leading-snug';
    return (
      <div className="flex flex-col justify-between h-full py-0.5 min-h-0">
        <ul
          className={`${listSpace} flex-1 min-h-0 ${
            editable
              ? isUltraDense
                ? 'overflow-y-auto pr-1'
                : 'overflow-visible pr-1'
              : 'overflow-hidden'
          }`}
        >
          {bullets.map((item, idx) => {
            const blockKey = `bullet:${idx}`;
            return (
              <li key={idx} className="flex items-start gap-3">
                <span
                  className="text-[11.5px] font-bold tabular-nums pt-[3px] shrink-0 w-5"
                  style={{ color: tpl.accent }}
                >
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <ResizableSlideBlock
                  blockKey={blockKey}
                  label={`Bullet ${idx + 1}`}
                  defaultFontSize={bulletDefaultFs}
                  styleOverride={slide.elementStyles?.[blockKey]}
                  editable={editable}
                  isSelected={selectedNativeKey === blockKey}
                  canvasScale={scale}
                  toolbarBelow={idx === 0}
                  className="flex-1 min-w-0"
                  onSelect={() => selectNative(blockKey, `Bullet ${idx + 1}`, bulletDefaultFs)}
                  onChangeStyle={(patch, pushUndo) => updateNativeElementStyle(blockKey, patch, pushUndo)}
                  onResetStyle={() => resetNativeElementStyle(blockKey)}
                  onDelete={
                    bullets.length > 1
                      ? () => {
                          const next = bullets.filter((_, bi) => bi !== idx);
                          onChangeSlide?.({ bullets: next }, true);
                          clearAllSelection();
                        }
                      : undefined
                  }
                  deleteTitle="Remove bullet"
                >
                  {(fs) =>
                    editable ? (
                      <textarea
                        rows={1}
                        value={item}
                        onChange={(e) => {
                          const next = bullets.map((b, bi) => (bi === idx ? e.target.value : b));
                          onChangeSlide?.({ bullets: next });
                        }}
                        className={`${inputBase} ${lineHeightCls} resize-none overflow-hidden`}
                        style={
                          {
                            color: tpl.textColor,
                            fontSize: `${fs}px`,
                            fieldSizing: 'content',
                          } as React.CSSProperties
                        }
                      />
                    ) : (
                      <span className={lineHeightCls} style={{ fontSize: `${fs}px` }}>
                        {item}
                      </span>
                    )
                  }
                </ResizableSlideBlock>
              </li>
            );
          })}
        </ul>

        {slide.callout?.trim() && (
          <ResizableSlideBlock
            blockKey="callout"
            label="Callout"
            defaultFontSize={12.5}
            styleOverride={slide.elementStyles?.callout}
            editable={editable}
            isSelected={selectedNativeKey === 'callout'}
            canvasScale={scale}
            className="mt-4"
            onSelect={() => selectNative('callout', 'Callout', 12.5)}
            onChangeStyle={(patch, pushUndo) => updateNativeElementStyle('callout', patch, pushUndo)}
            onResetStyle={() => resetNativeElementStyle('callout')}
            onDelete={() => {
              onChangeSlide?.({ callout: undefined }, true);
              clearAllSelection();
            }}
            deleteTitle="Remove callout"
          >
            {(fs) => (
              <div
                className="rounded-xl px-4 py-3 relative group/co w-full h-full"
                style={{
                  backgroundColor: hexToRgba(tpl.accent, tpl.isDark ? 0.14 : 0.08),
                  border: `1px solid ${hexToRgba(tpl.accent, 0.3)}`,
                }}
              >
                {editable ? (
                  <input
                    type="text"
                    value={slide.callout ?? ''}
                    placeholder="Optional takeaway"
                    onChange={(e) => onChangeSlide?.({ callout: e.target.value })}
                    className={`${inputBase} font-semibold flex-1`}
                    style={{ color: tpl.titleColor, fontSize: `${fs}px` }}
                  />
                ) : (
                  <div className="font-semibold" style={{ color: tpl.titleColor, fontSize: `${fs}px` }}>
                    {slide.callout}
                  </div>
                )}
              </div>
            )}
          </ResizableSlideBlock>
        )}
      </div>
    );
  };

  return (
    <div
      ref={hostRef}
      onDragOver={handleDragOver}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      onPointerDown={() => {
        clearAllSelection();
      }}
      className={`relative w-full aspect-video overflow-hidden select-none ${className}`}
      style={{
        background: `linear-gradient(135deg, ${tpl.bg} 0%, ${tpl.bgSecondary} 100%)`,
      }}
    >
      {editable && onUploadImageFile && (
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onUploadImageFile(file);
          }}
        />
      )}

      {slide.ooxmlScene && (
        <div className="absolute inset-0 z-10">
          <OoxmlSlideRenderer
            scene={slide.ooxmlScene}
            editable={editable && !drawMode}
            selectedIndex={selectedOoxmlIdx}
            onSelectIndex={selectOoxml}
            onChangeScene={(nextScene, pushUndo) => onChangeSlide?.({ ooxmlScene: nextScene }, pushUndo)}
          />
        </div>
      )}

      {/* Front Overlays (above slide text) + Inspector Dock — always mounted when editable so Ctrl+V works on EVERY slide */}
      {(editable || (slide.overlays && slide.overlays.length > 0)) && (
        <div className="absolute inset-0 z-25 pointer-events-none">
          <SlideOverlayLayer
            overlays={(slide.overlays ?? []).filter((o) => !o.behindText)}
            allOverlays={slide.overlays ?? []}
            presentMode={presentMode}
            tpl={tpl}
            editable={editable}
            hostRef={hostRef}
            canvasScale={scale}
            resizeHud={overlayResizeHud}
            selectedOverlayId={selectedOverlayId}
            onSelectOverlay={selectOverlay}
            onStartDrag={startOverlayDrag}
            onUpdateOverlay={updateOverlay}
            onDeleteOverlay={deleteOverlay}
            onDuplicateOverlay={duplicateOverlay}
            onReorderOverlay={reorderOverlay}
            onPasteOverlay={(pasted) => {
              const copy: SlideOverlayElement = { ...pasted, id: makeSlideId('ov') };
              onChangeSlide?.({ overlays: [...(slide.overlays ?? []), copy] }, true);
              selectOverlay(copy.id);
            }}
            drawMode={drawMode}
            drawColor={drawColor}
            drawStrokeWidth={drawStrokeWidth}
            onChangeDrawColor={onChangeDrawColor}
            onChangeDrawStrokeWidth={onChangeDrawStrokeWidth}
            onExitDrawMode={onExitDrawMode}
            onUndoLastStroke={onUndoLastStroke}
            onOpen3DScene={onOpen3DScene}
            onOpenCanvasScene={onOpenCanvasScene}
            onCommitFreehandOverlay={commitFreehandOverlay}
          />
        </div>
      )}

      {dragOver && (
        <div className="absolute inset-0 z-30 bg-[#2563EB]/20 backdrop-blur-[2px] border-2 border-dashed border-[#2563EB] flex items-center justify-center pointer-events-none">
          <div className="px-4 py-2 rounded-[10px] bg-[#0F131B]/85 text-white text-[13px] font-medium">
            Drop image, video, or shape onto Slide {slideIndex + 1}
          </div>
        </div>
      )}

      <div
        dir={direction}
        className="absolute top-0 left-0 origin-top-left"
        style={{
          width: LOGICAL_W,
          height: LOGICAL_H,
          transform: `scale(${scale})`,
          fontFamily: tpl.bodyFont,
          color: tpl.textColor,
        }}
      >
        {/* Optional Full-Bleed Background Image + Measured Contrast Scrim */}
        {hasBgImage && effectiveImage && (
          <>
            <img
              src={bgFailed ? fallbackArtUrl : effectiveImage.url}
              alt={effectiveImage.alt || slide.title}
              referrerPolicy="no-referrer"
              onError={() => setBgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background: `linear-gradient(110deg, ${hexToRgba(tpl.bg, 0.92)} 0%, ${hexToRgba(
                  tpl.bg,
                  0.76
                )} 56%, ${hexToRgba(tpl.bgSecondary, 0.56)} 100%)`,
              }}
            />
          </>
        )}

        {!slide.hideMotif && <SlideMotifOverlay tpl={tpl} />}

        {/* Behind-Text Overlays (rendered strictly underneath slide text at z-5, still clickable & draggable) */}
        {slide.overlays?.some((o) => o.behindText) && (
          <div className="absolute inset-0 z-[5] pointer-events-none">
            <SlideOverlayLayer
              overlays={(slide.overlays ?? []).filter((o) => o.behindText)}
              allOverlays={slide.overlays ?? []}
              hideInspector
              presentMode={presentMode}
              tpl={tpl}
              editable={editable}
              hostRef={hostRef}
              canvasScale={scale}
              resizeHud={overlayResizeHud}
              selectedOverlayId={selectedOverlayId}
              onSelectOverlay={selectOverlay}
              onStartDrag={startOverlayDrag}
              onUpdateOverlay={updateOverlay}
              onDeleteOverlay={deleteOverlay}
              onDuplicateOverlay={duplicateOverlay}
              onReorderOverlay={reorderOverlay}
            />
          </div>
        )}

        {/* Optional Slide Master Texture Overlay */}
        {master?.texture === 'dots' && (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 960 540" aria-hidden="true">
            <defs>
              <pattern id={`master-dots-${slide.id}`} width="24" height="24" patternUnits="userSpaceOnUse">
                <circle cx="12" cy="12" r="1" fill={hexToRgba(tpl.accent, 0.2)} />
              </pattern>
            </defs>
            <rect width="960" height="540" fill={`url(#master-dots-${slide.id})`} />
          </svg>
        )}
        {master?.texture === 'grid' && (
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 960 540" aria-hidden="true">
            <defs>
              <pattern id={`master-grid-${slide.id}`} width="32" height="32" patternUnits="userSpaceOnUse">
                <path d="M 32 0 L 0 0 0 32" fill="none" stroke={hexToRgba(tpl.accent, 0.12)} strokeWidth="0.7" />
              </pattern>
            </defs>
            <rect width="960" height="540" fill={`url(#master-grid-${slide.id})`} />
          </svg>
        )}
        {master?.texture === 'mesh' && (
          <div
            className="absolute -inset-6 pointer-events-none lumina-slide-mesh-alive"
            style={{
              background: `radial-gradient(circle at 18% 22%, ${hexToRgba(tpl.accent, 0.2)} 0%, transparent 46%), radial-gradient(circle at 84% 78%, ${hexToRgba(tpl.accentSecondary, 0.18)} 0%, transparent 46%), radial-gradient(circle at 52% 45%, ${hexToRgba(tpl.accent, 0.08)} 0%, transparent 55%)`,
            }}
          />
        )}

        {/* Snap Grid Guide + Magnetic Alignment Hairlines while dragging an overlay layer */}
        {isDraggingOverlay && (
          <svg className="absolute inset-0 w-full h-full pointer-events-none z-20" viewBox="0 0 960 540" aria-hidden="true">
            {Array.from({ length: 19 }, (_, i) => (
              <line
                key={`sgx-${i}`}
                x1={(i + 1) * 48}
                y1="0"
                x2={(i + 1) * 48}
                y2="540"
                stroke={hexToRgba(tpl.accent, 0.16)}
                strokeDasharray="3 3"
                strokeWidth="0.7"
              />
            ))}
            {Array.from({ length: 19 }, (_, i) => (
              <line
                key={`sgy-${i}`}
                x1="0"
                y1={(i + 1) * 27}
                x2="960"
                y2={(i + 1) * 27}
                stroke={hexToRgba(tpl.accent, 0.16)}
                strokeDasharray="3 3"
                strokeWidth="0.7"
              />
            ))}
            {activeSnapGuides.map((g, idx) =>
              g.axis === 'x' ? (
                <line
                  key={`msx-${idx}`}
                  x1={(g.pos / 100) * 960}
                  y1="0"
                  x2={(g.pos / 100) * 960}
                  y2="540"
                  stroke={g.kind === 'sibling' ? '#06B6D4' : '#EC4899'}
                  strokeWidth="1.4"
                />
              ) : (
                <line
                  key={`msy-${idx}`}
                  x1="0"
                  y1={(g.pos / 100) * 540}
                  x2="960"
                  y2={(g.pos / 100) * 540}
                  stroke={g.kind === 'sibling' ? '#06B6D4' : '#EC4899'}
                  strokeWidth="1.4"
                />
              )
            )}
          </svg>
        )}

        {/* Optional Slide Master Running Header (shows on ALL slides including Cover) */}
        {master?.headerText?.trim() && (
          <div
            className="absolute top-3 left-14 z-20 text-[10.5px] font-semibold uppercase tracking-wider opacity-80 pointer-events-none"
            style={{ color: tpl.mutedColor }}
          >
            {master.headerText.trim()}
          </div>
        )}

        {/* Optional Brand Kit Logo Watermark (top-right, restrained size) */}
        {brand?.logoUrl && (
          <img
            src={brand.logoUrl}
            alt={brand.companyName || 'Brand logo'}
            referrerPolicy="no-referrer"
            className="absolute top-6 right-12 z-20 max-h-8 max-w-[116px] object-contain opacity-90 pointer-events-none"
          />
        )}

        {/* Subtle background image quick controls when editing */}
        {editable && hasBgImage && (
          <div className="absolute top-4 right-5 z-20 flex items-center gap-1 bg-[#0F131B]/78 backdrop-blur-md text-white p-1 rounded-[8px] border border-white/15">
            <button
              type="button"
              onClick={handleCyclePosition}
              title="Switch image position (Split / Top / Backdrop)"
              className="px-2 h-6 rounded-[6px] text-[10.5px] font-medium hover:bg-white/15 inline-flex items-center gap-1 cursor-pointer"
            >
              <MoveHorizontal className="w-3 h-3" />
              <span>Split</span>
            </button>
            <button
              type="button"
              onClick={handleRemoveImage}
              title="Remove background image"
              className="w-6 h-6 rounded-[6px] flex items-center justify-center hover:bg-rose-500/30 text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Native 3D Perspective Stage Backdrop (visible on canvas AND thumbnails) */}
        {slide.is3D && (
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none z-0"
            viewBox="0 0 960 540"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={`s3d-floor-${slide.id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={tpl.accent} stopOpacity="0" />
                <stop offset="100%" stopColor={tpl.accent} stopOpacity={tpl.isDark ? '0.22' : '0.12'} />
              </linearGradient>
              <radialGradient id={`s3d-glow-${slide.id}`} cx="80%" cy="20%" r="55%">
                <stop offset="0%" stopColor={tpl.accent} stopOpacity={tpl.isDark ? '0.28' : '0.16'} />
                <stop offset="100%" stopColor={tpl.accent} stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="960" height="540" fill={`url(#s3d-glow-${slide.id})`} />
            <polygon points="0,390 960,390 1120,540 -160,540" fill={`url(#s3d-floor-${slide.id})`} />
            {[420, 455, 495].map((yPos) => (
              <line
                key={yPos}
                x1="0"
                y1={yPos}
                x2="960"
                y2={yPos}
                stroke={hexToRgba(tpl.accent, tpl.isDark ? 0.24 : 0.16)}
                strokeWidth="1"
              />
            ))}
            {[160, 320, 480, 640, 800].map((xPos) => (
              <line
                key={xPos}
                x1={xPos}
                y1="390"
                x2={480 + (xPos - 480) * 1.45}
                y2="540"
                stroke={hexToRgba(tpl.accent, tpl.isDark ? 0.22 : 0.14)}
                strokeWidth="1"
              />
            ))}
          </svg>
        )}

        <div
          key={presentMode ? `present-${slide.id}` : undefined}
          className={`relative z-10 w-full h-full flex flex-col px-14 pt-11 pb-7 pointer-events-none [&_input]:pointer-events-auto [&_textarea]:pointer-events-auto [&_button]:pointer-events-auto [&_select]:pointer-events-auto [&_a]:pointer-events-auto [&_video]:pointer-events-auto ${presentMode ? 'lumina-slide-present-enter' : ''}`}
          style={
            slide.fontScale && slide.fontScale !== 1
              ? ({ zoom: slide.fontScale } as React.CSSProperties)
              : undefined
          }
        >
          {slide.layout === 'blank' ? (
            <div className="flex-1 min-h-0" />
          ) : slide.layout === 'title' ? (
            <div
              className={`flex-1 min-h-0 flex items-center gap-10 ${
                hasSplitImage && effectiveImage?.position === 'left' ? 'flex-row-reverse' : 'flex-row'
              }`}
            >
              <div className={`flex flex-col justify-center ${hasSplitImage ? 'w-[54%]' : 'max-w-[820px]'}`}>
                {slide.kicker && (
                  <ResizableSlideBlock
                    blockKey="kicker"
                    label="Tag"
                    defaultFontSize={13}
                    styleOverride={slide.elementStyles?.kicker}
                    editable={editable}
                    isSelected={selectedNativeKey === 'kicker'}
                    canvasScale={scale}
                    toolbarBelow
                    className="mb-3"
                    onSelect={() => selectNative('kicker', 'Tag', 13)}
                    onChangeStyle={(patch, pushUndo) => updateNativeElementStyle('kicker', patch, pushUndo)}
                    onResetStyle={() => resetNativeElementStyle('kicker')}
                    onDelete={() => {
                      onChangeSlide?.({ kicker: undefined }, true);
                      clearAllSelection();
                    }}
                    deleteTitle="Remove tag"
                  >
                    {(fs) =>
                      editable ? (
                        <input
                          type="text"
                          value={slide.kicker}
                          onChange={(e) => onChangeSlide?.({ kicker: e.target.value })}
                          className={`${inputBase} font-semibold tracking-wide`}
                          style={{ color: tpl.accent, fontSize: `${fs}px` }}
                        />
                      ) : (
                        <div className="font-semibold tracking-wide" style={{ color: tpl.accent, fontSize: `${fs}px` }}>
                          {slide.kicker}
                        </div>
                      )
                    }
                  </ResizableSlideBlock>
                )}

                {!slide.hideTitle && !slide.overlays?.some((o) => o.kind === '3d-text' && o.y < 42) && (
                  <ResizableSlideBlock
                    blockKey="title"
                    label="Title"
                    defaultFontSize={hasSplitImage ? 38 : 44}
                    styleOverride={slide.elementStyles?.title}
                    editable={editable}
                    isSelected={selectedNativeKey === 'title'}
                    canvasScale={scale}
                    toolbarBelow={!slide.kicker}
                    onSelect={() => selectNative('title', 'Title', hasSplitImage ? 38 : 44)}
                    onChangeStyle={(patch, pushUndo) => updateNativeElementStyle('title', patch, pushUndo)}
                    onResetStyle={() => resetNativeElementStyle('title')}
                    onDelete={() => {
                      onChangeSlide?.({ title: '', hideTitle: true }, true);
                      clearAllSelection();
                    }}
                    deleteTitle="Delete title"
                  >
                    {(fs) =>
                      editable ? (
                        <textarea
                          rows={1}
                          value={slide.title}
                          placeholder="Click to add title"
                          onChange={(e) => onChangeSlide?.({ title: e.target.value })}
                          className={`${inputBase} leading-[1.15] font-bold tracking-tight resize-none overflow-hidden`}
                          style={
                            {
                              color: tpl.titleColor,
                              fontFamily: tpl.displayFont,
                              fontSize: `${fs}px`,
                              fieldSizing: 'content',
                              ...(slide.is3D || slide.title3D
                                ? {
                                    transform: 'perspective(680px) rotateX(8deg) rotateY(-5deg)',
                                    textShadow: `1px 1px 0 ${hexToRgba(tpl.accent, 0.72)}, 2px 2px 0 ${hexToRgba(tpl.accent, 0.62)}, 3px 3px 0 ${hexToRgba(tpl.accent, 0.52)}, 4px 4px 0 ${hexToRgba(tpl.accent, 0.42)}, 5px 5px 0 ${hexToRgba(tpl.accent, 0.32)}, 8px 10px 18px rgba(15,23,42,0.34)`,
                                  }
                                : {}),
                            } as React.CSSProperties
                          }
                        />
                      ) : (
                        <h1
                          className="leading-[1.15] font-bold tracking-tight"
                          style={{
                            color: tpl.titleColor,
                            fontFamily: tpl.displayFont,
                            fontSize: `${fs}px`,
                            textWrap: 'balance',
                            ...(slide.is3D || slide.title3D
                              ? {
                                  transform: 'perspective(680px) rotateX(8deg) rotateY(-5deg)',
                                  textShadow: `1px 1px 0 ${hexToRgba(tpl.accent, 0.72)}, 2px 2px 0 ${hexToRgba(tpl.accent, 0.62)}, 3px 3px 0 ${hexToRgba(tpl.accent, 0.52)}, 4px 4px 0 ${hexToRgba(tpl.accent, 0.42)}, 5px 5px 0 ${hexToRgba(tpl.accent, 0.32)}, 8px 10px 18px rgba(15,23,42,0.34)`,
                                }
                              : {}),
                          }}
                        >
                          {slide.title}
                        </h1>
                      )
                    }
                  </ResizableSlideBlock>
                )}

                {!slide.hideTitle && !slide.hideSubtitle && (
                  <div className="w-14 h-[3px] my-5" style={{ backgroundColor: tpl.accent }} />
                )}

                {!slide.hideSubtitle && (slide.subtitle || editable) && (
                  <ResizableSlideBlock
                    blockKey="subtitle"
                    label="Subtitle"
                    defaultFontSize={17}
                    styleOverride={slide.elementStyles?.subtitle}
                    editable={editable}
                    isSelected={selectedNativeKey === 'subtitle'}
                    canvasScale={scale}
                    className="max-w-[680px]"
                    onSelect={() => selectNative('subtitle', 'Subtitle', 17)}
                    onChangeStyle={(patch, pushUndo) => updateNativeElementStyle('subtitle', patch, pushUndo)}
                    onResetStyle={() => resetNativeElementStyle('subtitle')}
                    onDelete={() => {
                      onChangeSlide?.({ subtitle: '', hideSubtitle: true }, true);
                      clearAllSelection();
                    }}
                    deleteTitle="Delete subtitle"
                  >
                    {(fs) =>
                      editable ? (
                        <textarea
                          rows={2}
                          value={slide.subtitle ?? ''}
                          placeholder="Click to add subtitle"
                          onChange={(e) => onChangeSlide?.({ subtitle: e.target.value })}
                          className={`${inputBase} leading-relaxed resize-none overflow-hidden`}
                          style={
                            {
                              color: tpl.textColor,
                              fontSize: `${fs}px`,
                              fieldSizing: 'content',
                            } as React.CSSProperties
                          }
                        />
                      ) : (
                        <p className="leading-relaxed" style={{ color: tpl.textColor, fontSize: `${fs}px` }}>
                          {slide.subtitle}
                        </p>
                      )
                    }
                  </ResizableSlideBlock>
                )}
              </div>

              {hasSplitImage && <div className="w-[46%] h-[340px] shrink-0">{renderImageFrame()}</div>}
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0">
              {/* Slide Header — resizable & individually font-scalable Title and Subtitle */}
              {!slide.hideTitle && !slide.overlays?.some((o) => o.kind === '3d-text' && o.y < 36) && (
                <div className={`${slide.subtitle ? 'mb-3.5' : 'mb-3'} group/hdr`}>
                  <ResizableSlideBlock
                    blockKey="title"
                    label="Title"
                    defaultFontSize={27}
                    styleOverride={slide.elementStyles?.title}
                    editable={editable}
                    isSelected={selectedNativeKey === 'title'}
                    canvasScale={scale}
                    toolbarBelow
                    onSelect={() => selectNative('title', 'Title', 27)}
                    onChangeStyle={(patch, pushUndo) => updateNativeElementStyle('title', patch, pushUndo)}
                    onResetStyle={() => resetNativeElementStyle('title')}
                    onDelete={() => {
                      onChangeSlide?.({ title: '', hideTitle: true }, true);
                      clearAllSelection();
                    }}
                    deleteTitle="Delete slide title"
                  >
                    {(fs) =>
                      editable ? (
                        <input
                          type="text"
                          value={slide.title}
                          onChange={(e) => onChangeSlide?.({ title: e.target.value })}
                          className={`${inputBase} leading-tight font-bold tracking-tight flex-1`}
                          style={{
                            color: tpl.titleColor,
                            fontFamily: tpl.displayFont,
                            fontSize: `${fs}px`,
                            ...(slide.is3D || slide.title3D
                              ? {
                                  transform: 'perspective(680px) rotateX(6deg) rotateY(-4deg)',
                                  transformOrigin: 'left center',
                                  textShadow: `1px 1px 0 ${hexToRgba(tpl.accent, 0.65)}, 2px 2px 0 ${hexToRgba(tpl.accent, 0.5)}, 3px 3px 0 ${hexToRgba(tpl.accent, 0.35)}, 5px 7px 14px rgba(15,23,42,0.28)`,
                                }
                              : {}),
                          }}
                        />
                      ) : (
                        <h2
                          className="leading-tight font-bold tracking-tight"
                          style={{
                            color: tpl.titleColor,
                            fontFamily: tpl.displayFont,
                            fontSize: `${fs}px`,
                            textWrap: 'balance',
                            ...(slide.is3D || slide.title3D
                              ? {
                                  transform: 'perspective(680px) rotateX(6deg) rotateY(-4deg)',
                                  transformOrigin: 'left center',
                                  textShadow: `1px 1px 0 ${hexToRgba(tpl.accent, 0.65)}, 2px 2px 0 ${hexToRgba(tpl.accent, 0.5)}, 3px 3px 0 ${hexToRgba(tpl.accent, 0.35)}, 5px 7px 14px rgba(15,23,42,0.28)`,
                                }
                              : {}),
                          }}
                        >
                          {slide.title}
                        </h2>
                      )
                    }
                  </ResizableSlideBlock>

                  {slide.subtitle && (
                    <ResizableSlideBlock
                      blockKey="subtitle"
                      label="Subtitle"
                      defaultFontSize={13}
                      styleOverride={slide.elementStyles?.subtitle}
                      editable={editable}
                      isSelected={selectedNativeKey === 'subtitle'}
                      canvasScale={scale}
                      toolbarBelow
                      className="mt-0.5"
                      onSelect={() => selectNative('subtitle', 'Subtitle', 13)}
                      onChangeStyle={(patch, pushUndo) => updateNativeElementStyle('subtitle', patch, pushUndo)}
                      onResetStyle={() => resetNativeElementStyle('subtitle')}
                      onDelete={() => {
                        onChangeSlide?.({ subtitle: undefined }, true);
                        clearAllSelection();
                      }}
                      deleteTitle="Delete subtitle"
                    >
                      {(fs) =>
                        editable ? (
                          <input
                            type="text"
                            value={slide.subtitle}
                            onChange={(e) => onChangeSlide?.({ subtitle: e.target.value })}
                            className={inputBase}
                            style={{ color: tpl.mutedColor, fontSize: `${fs}px` }}
                          />
                        ) : (
                          <p className="line-clamp-2" style={{ color: tpl.mutedColor, fontSize: `${fs}px` }}>
                            {slide.subtitle}
                          </p>
                        )
                      }
                    </ResizableSlideBlock>
                  )}
                </div>
              )}

              {/* Layout Body (elevated 3D glass/bevel stage when slide.is3D is active) */}
              <div
                className={`flex-1 min-h-0 flex flex-col justify-center ${
                  slide.is3D ? 'rounded-2xl p-4' : ''
                }`}
                style={
                  slide.is3D
                    ? {
                        backgroundColor: tpl.isDark ? 'rgba(15,23,42,0.52)' : 'rgba(255,255,255,0.72)',
                        border: `1.5px solid ${hexToRgba(tpl.accent, 0.28)}`,
                        boxShadow: `0 16px 32px rgba(15,23,42,${tpl.isDark ? '0.46' : '0.14'}), 0 5px 0 ${hexToRgba(tpl.accent, 0.26)}`,
                        transform: 'perspective(1100px) rotateX(2.5deg)',
                      }
                    : undefined
                }
              >
                {slide.layout === 'metrics' && slide.metrics && slide.metrics.length > 0 ? (
                  <div className="space-y-4">
                    <div
                      className="grid gap-4"
                      style={{
                        gridTemplateColumns: `repeat(${Math.min(4, slide.metrics.length)}, minmax(0, 1fr))`,
                      }}
                    >
                      {slide.metrics.map((m, i) => {
                        const valKey = `metric:${i}:value`;
                        const lblKey = `metric:${i}:label`;
                        const detKey = `metric:${i}:detail`;
                        return (
                          <div
                            key={i}
                            className="rounded-xl p-5 flex flex-col justify-between min-h-[172px]"
                            style={{
                              backgroundColor: tpl.surface,
                              border: `1px solid ${tpl.surfaceBorder}`,
                            }}
                          >
                            <div>
                              <div className="w-7 h-[3px] mb-3.5" style={{ backgroundColor: tpl.accent }} />
                              <ResizableSlideBlock
                                blockKey={valKey}
                                label={`Metric ${i + 1}`}
                                defaultFontSize={36}
                                styleOverride={slide.elementStyles?.[valKey]}
                                editable={editable}
                                isSelected={selectedNativeKey === valKey}
                                canvasScale={scale}
                                toolbarBelow
                                onSelect={() => selectNative(valKey, `Metric ${i + 1}`, 36)}
                                onChangeStyle={(patch, pushUndo) => updateNativeElementStyle(valKey, patch, pushUndo)}
                                onResetStyle={() => resetNativeElementStyle(valKey)}
                              >
                                {(fs) =>
                                  editable ? (
                                    <input
                                      type="text"
                                      value={m.value}
                                      onChange={(e) => {
                                        const next = slide.metrics!.map((item, idx) =>
                                          idx === i ? { ...item, value: e.target.value } : item
                                        );
                                        onChangeSlide?.({ metrics: next });
                                      }}
                                      className={`${inputBase} font-bold leading-none tabular-nums`}
                                      style={{ color: tpl.titleColor, fontFamily: tpl.displayFont, fontSize: `${fs}px` }}
                                    />
                                  ) : (
                                    <div
                                      className="font-bold leading-none tabular-nums"
                                      style={{ color: tpl.titleColor, fontFamily: tpl.displayFont, fontSize: `${fs}px` }}
                                    >
                                      {m.value}
                                    </div>
                                  )
                                }
                              </ResizableSlideBlock>
                            </div>
                            <div className="mt-4">
                              <ResizableSlideBlock
                                blockKey={lblKey}
                                label={`Label ${i + 1}`}
                                defaultFontSize={13.5}
                                styleOverride={slide.elementStyles?.[lblKey]}
                                editable={editable}
                                isSelected={selectedNativeKey === lblKey}
                                canvasScale={scale}
                                onSelect={() => selectNative(lblKey, `Label ${i + 1}`, 13.5)}
                                onChangeStyle={(patch, pushUndo) => updateNativeElementStyle(lblKey, patch, pushUndo)}
                                onResetStyle={() => resetNativeElementStyle(lblKey)}
                              >
                                {(fs) =>
                                  editable ? (
                                    <input
                                      type="text"
                                      value={m.label}
                                      onChange={(e) => {
                                        const next = slide.metrics!.map((item, idx) =>
                                          idx === i ? { ...item, label: e.target.value } : item
                                        );
                                        onChangeSlide?.({ metrics: next });
                                      }}
                                      className={`${inputBase} font-semibold`}
                                      style={{ color: tpl.textColor, fontSize: `${fs}px` }}
                                    />
                                  ) : (
                                    <div className="font-semibold" style={{ color: tpl.textColor, fontSize: `${fs}px` }}>
                                      {m.label}
                                    </div>
                                  )
                                }
                              </ResizableSlideBlock>
                              {(m.detail || editable) && (
                                <ResizableSlideBlock
                                  blockKey={detKey}
                                  label={`Detail ${i + 1}`}
                                  defaultFontSize={11.5}
                                  styleOverride={slide.elementStyles?.[detKey]}
                                  editable={editable}
                                  isSelected={selectedNativeKey === detKey}
                                  canvasScale={scale}
                                  className="mt-1"
                                  onSelect={() => selectNative(detKey, `Detail ${i + 1}`, 11.5)}
                                  onChangeStyle={(patch, pushUndo) => updateNativeElementStyle(detKey, patch, pushUndo)}
                                  onResetStyle={() => resetNativeElementStyle(detKey)}
                                >
                                  {(fs) =>
                                    editable ? (
                                      <input
                                        type="text"
                                        value={m.detail ?? ''}
                                        placeholder="Context"
                                        onChange={(e) => {
                                          const next = slide.metrics!.map((item, idx) =>
                                            idx === i ? { ...item, detail: e.target.value } : item
                                          );
                                          onChangeSlide?.({ metrics: next });
                                        }}
                                        className={inputBase}
                                        style={{ color: tpl.mutedColor, fontSize: `${fs}px` }}
                                      />
                                    ) : (
                                      <div style={{ color: tpl.mutedColor, fontSize: `${fs}px` }}>
                                        {m.detail}
                                      </div>
                                    )
                                  }
                                </ResizableSlideBlock>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {slide.callout && (
                      <div className="text-[12.5px] font-medium" style={{ color: tpl.mutedColor }}>
                        {slide.callout}
                      </div>
                    )}
                  </div>
                ) : slide.layout === 'two-column' && slide.columns ? (
                  <div className="grid grid-cols-2 gap-5 h-full max-h-[296px]">
                    {slide.columns.map((col, ci) => {
                      const headingKey = `col:${ci}:heading`;
                      return (
                        <div
                          key={ci}
                          className="rounded-xl p-5 flex flex-col"
                          style={{
                            backgroundColor: tpl.surface,
                            border: `1px solid ${tpl.surfaceBorder}`,
                          }}
                        >
                          <ResizableSlideBlock
                            blockKey={headingKey}
                            label={`Column ${ci + 1}`}
                            defaultFontSize={15}
                            styleOverride={slide.elementStyles?.[headingKey]}
                            editable={editable}
                            isSelected={selectedNativeKey === headingKey}
                            canvasScale={scale}
                            toolbarBelow
                            className="pb-2.5 mb-3"
                            style={{ borderBottom: `1px solid ${tpl.surfaceBorder}` }}
                            onSelect={() => selectNative(headingKey, `Column ${ci + 1}`, 15)}
                            onChangeStyle={(patch, pushUndo) => updateNativeElementStyle(headingKey, patch, pushUndo)}
                            onResetStyle={() => resetNativeElementStyle(headingKey)}
                          >
                            {(fs) =>
                              editable ? (
                                <input
                                  type="text"
                                  value={col.heading}
                                  onChange={(e) => {
                                    const next: [typeof col, typeof col] = [
                                      ci === 0 ? { ...col, heading: e.target.value } : slide.columns![0],
                                      ci === 1 ? { ...col, heading: e.target.value } : slide.columns![1],
                                    ];
                                    onChangeSlide?.({ columns: next });
                                  }}
                                  className={`${inputBase} font-bold`}
                                  style={{
                                    color: ci === 0 ? tpl.mutedColor : tpl.accent,
                                    fontFamily: tpl.displayFont,
                                    fontSize: `${fs}px`,
                                  }}
                                />
                              ) : (
                                <div
                                  className="font-bold"
                                  style={{
                                    color: ci === 0 ? tpl.mutedColor : tpl.accent,
                                    fontFamily: tpl.displayFont,
                                    fontSize: `${fs}px`,
                                  }}
                                >
                                  {col.heading}
                                </div>
                              )
                            }
                          </ResizableSlideBlock>
                          <ul className="space-y-2.5 flex-1">
                            {col.points.map((pt, pi) => {
                              const ptKey = `col:${ci}:point:${pi}`;
                              return (
                                <li key={pi} className="flex items-start gap-2.5 leading-snug">
                                  <span
                                    className="w-1.5 h-1.5 rounded-full mt-[6px] shrink-0"
                                    style={{ backgroundColor: ci === 0 ? tpl.mutedColor : tpl.accent }}
                                  />
                                  <ResizableSlideBlock
                                    blockKey={ptKey}
                                    label={`Point ${pi + 1}`}
                                    defaultFontSize={13}
                                    styleOverride={slide.elementStyles?.[ptKey]}
                                    editable={editable}
                                    isSelected={selectedNativeKey === ptKey}
                                    canvasScale={scale}
                                    className="flex-1 min-w-0"
                                    onSelect={() => selectNative(ptKey, `Point ${pi + 1}`, 13)}
                                    onChangeStyle={(patch, pushUndo) => updateNativeElementStyle(ptKey, patch, pushUndo)}
                                    onResetStyle={() => resetNativeElementStyle(ptKey)}
                                  >
                                    {(fs) =>
                                      editable ? (
                                        <input
                                          type="text"
                                          value={pt}
                                          onChange={(e) => {
                                            const pts = col.points.map((x, idx) => (idx === pi ? e.target.value : x));
                                            const next: [typeof col, typeof col] = [
                                              ci === 0 ? { ...col, points: pts } : slide.columns![0],
                                              ci === 1 ? { ...col, points: pts } : slide.columns![1],
                                            ];
                                            onChangeSlide?.({ columns: next });
                                          }}
                                          className={inputBase}
                                          style={{ color: tpl.textColor, fontSize: `${fs}px` }}
                                        />
                                      ) : (
                                        <span style={{ fontSize: `${fs}px` }}>{pt}</span>
                                      )
                                    }
                                  </ResizableSlideBlock>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                ) : slide.layout === 'timeline' && slide.timeline && slide.timeline.length > 0 ? (
                  <div className="relative pt-1">
                    <div
                      className="absolute left-3 right-3 top-[31px] h-[2px]"
                      style={{ backgroundColor: hexToRgba(tpl.accent, 0.32) }}
                    />
                    <div
                      className="grid gap-3.5 relative z-10"
                      style={{
                        gridTemplateColumns: `repeat(${Math.min(5, slide.timeline.length)}, minmax(0, 1fr))`,
                      }}
                    >
                      {slide.timeline.map((step, i) => {
                        const tKey = `timeline:${i}:title`;
                        const dKey = `timeline:${i}:detail`;
                        return (
                          <div key={i} className="flex flex-col">
                            <div className="text-[11.5px] font-bold mb-2 tabular-nums" style={{ color: tpl.accent }}>
                              {step.phase}
                            </div>
                            <div
                              className="w-3.5 h-3.5 rounded-full mb-4"
                              style={{ backgroundColor: tpl.accent }}
                            />
                            <div
                              className="rounded-xl p-4 flex-1 min-h-[168px]"
                              style={{
                                backgroundColor: tpl.surface,
                                border: `1px solid ${tpl.surfaceBorder}`,
                              }}
                            >
                              <ResizableSlideBlock
                                blockKey={tKey}
                                label={`Step ${i + 1}`}
                                defaultFontSize={13.5}
                                styleOverride={slide.elementStyles?.[tKey]}
                                editable={editable}
                                isSelected={selectedNativeKey === tKey}
                                canvasScale={scale}
                                toolbarBelow
                                className="mb-1.5"
                                onSelect={() => selectNative(tKey, `Step ${i + 1}`, 13.5)}
                                onChangeStyle={(patch, pushUndo) => updateNativeElementStyle(tKey, patch, pushUndo)}
                                onResetStyle={() => resetNativeElementStyle(tKey)}
                              >
                                {(fs) =>
                                  editable ? (
                                    <input
                                      type="text"
                                      value={step.title}
                                      onChange={(e) => {
                                        const next = slide.timeline!.map((s, idx) =>
                                          idx === i ? { ...s, title: e.target.value } : s
                                        );
                                        onChangeSlide?.({ timeline: next });
                                      }}
                                      className={`${inputBase} font-bold`}
                                      style={{ color: tpl.titleColor, fontFamily: tpl.displayFont, fontSize: `${fs}px` }}
                                    />
                                  ) : (
                                    <div
                                      className="font-bold"
                                      style={{ color: tpl.titleColor, fontFamily: tpl.displayFont, fontSize: `${fs}px` }}
                                    >
                                      {step.title}
                                    </div>
                                  )
                                }
                              </ResizableSlideBlock>
                              <ResizableSlideBlock
                                blockKey={dKey}
                                label={`Detail ${i + 1}`}
                                defaultFontSize={12}
                                styleOverride={slide.elementStyles?.[dKey]}
                                editable={editable}
                                isSelected={selectedNativeKey === dKey}
                                canvasScale={scale}
                                onSelect={() => selectNative(dKey, `Detail ${i + 1}`, 12)}
                                onChangeStyle={(patch, pushUndo) => updateNativeElementStyle(dKey, patch, pushUndo)}
                                onResetStyle={() => resetNativeElementStyle(dKey)}
                              >
                                {(fs) =>
                                  editable ? (
                                    <textarea
                                      rows={4}
                                      value={step.detail}
                                      onChange={(e) => {
                                        const next = slide.timeline!.map((s, idx) =>
                                          idx === i ? { ...s, detail: e.target.value } : s
                                        );
                                        onChangeSlide?.({ timeline: next });
                                      }}
                                      className={`${inputBase} leading-snug`}
                                      style={{ color: tpl.textColor, fontSize: `${fs}px` }}
                                    />
                                  ) : (
                                    <p className="leading-snug" style={{ color: tpl.textColor, fontSize: `${fs}px` }}>
                                      {step.detail}
                                    </p>
                                  )
                                }
                              </ResizableSlideBlock>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : slide.layout === 'comparison' && slide.comparison ? (
                  <div
                    className="rounded-xl overflow-hidden"
                    style={{
                      backgroundColor: tpl.surface,
                      border: `1px solid ${tpl.surfaceBorder}`,
                    }}
                  >
                    <div
                      className="grid grid-cols-[26%_37%_37%] px-5 py-3 text-[12.5px] font-bold"
                      style={{ backgroundColor: hexToRgba(tpl.accent, tpl.isDark ? 0.14 : 0.08) }}
                    >
                      <span style={{ color: tpl.mutedColor }}>Dimension</span>
                      <span style={{ color: tpl.titleColor }}>{slide.comparison.leftHeader}</span>
                      <span style={{ color: tpl.accent }}>{slide.comparison.rightHeader}</span>
                    </div>
                    <div>
                      {slide.comparison.rows.map((row, ri) => (
                        <div
                          key={ri}
                          className="grid grid-cols-[26%_37%_37%] px-5 py-3 text-[12.5px] items-center"
                          style={{
                            borderTop: `1px solid ${tpl.surfaceBorder}`,
                          }}
                        >
                          <span className="font-semibold pr-3" style={{ color: tpl.titleColor }}>
                            {row.label}
                          </span>
                          <span className="pr-3" style={{ color: tpl.mutedColor }}>
                            {row.left}
                          </span>
                          <span className="font-medium" style={{ color: tpl.textColor }}>
                            {row.right}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : slide.layout === 'quote' && slide.quote ? (
                  <div
                    className="rounded-2xl px-10 py-8 flex flex-col justify-center"
                    style={{
                      backgroundColor: tpl.surface,
                      border: `1px solid ${tpl.surfaceBorder}`,
                    }}
                  >
                    <div
                      className="text-[48px] leading-none font-bold mb-2"
                      style={{ color: tpl.accent, fontFamily: tpl.displayFont }}
                    >
                      “
                    </div>
                    <ResizableSlideBlock
                      blockKey="quote"
                      label="Quote"
                      defaultFontSize={21}
                      styleOverride={slide.elementStyles?.quote}
                      editable={editable}
                      isSelected={selectedNativeKey === 'quote'}
                      canvasScale={scale}
                      onSelect={() => selectNative('quote', 'Quote', 21)}
                      onChangeStyle={(patch, pushUndo) => updateNativeElementStyle('quote', patch, pushUndo)}
                      onResetStyle={() => resetNativeElementStyle('quote')}
                    >
                      {(fs) =>
                        editable ? (
                          <textarea
                            rows={3}
                            value={slide.quote!.text}
                            onChange={(e) =>
                              onChangeSlide?.({ quote: { ...slide.quote!, text: e.target.value } })
                            }
                            className={`${inputBase} leading-snug font-medium`}
                            style={{ color: tpl.titleColor, fontFamily: tpl.displayFont, fontSize: `${fs}px` }}
                          />
                        ) : (
                          <blockquote
                            className="leading-snug font-medium"
                            style={{ color: tpl.titleColor, fontFamily: tpl.displayFont, fontSize: `${fs}px` }}
                          >
                            {slide.quote!.text}
                          </blockquote>
                        )
                      }
                    </ResizableSlideBlock>
                    <div className="mt-5">
                      <div className="text-[13px] font-bold" style={{ color: tpl.accent }}>
                        {slide.quote.author}
                      </div>
                      {slide.quote.role && (
                        <div className="text-[11.5px]" style={{ color: tpl.mutedColor }}>
                          {slide.quote.role}
                        </div>
                      )}
                    </div>
                  </div>
                ) : slide.layout === 'quiz' && slide.quiz ? (
                  <div className="flex flex-col gap-3 h-full max-h-[322px]">
                    <div
                      className="rounded-xl px-5 py-3.5"
                      style={{
                        backgroundColor: tpl.surface,
                        border: `1px solid ${tpl.surfaceBorder}`,
                      }}
                    >
                      {editable ? (
                        <input
                          type="text"
                          value={slide.quiz.question}
                          onChange={(e) =>
                            onChangeSlide?.({ quiz: { ...slide.quiz!, question: e.target.value } })
                          }
                          className={`${inputBase} text-[16px] font-semibold`}
                          style={{ color: tpl.titleColor, fontFamily: tpl.displayFont }}
                        />
                      ) : (
                        <div
                          className="text-[16px] font-semibold leading-snug"
                          style={{ color: tpl.titleColor, fontFamily: tpl.displayFont }}
                        >
                          {slide.quiz.question}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      {slide.quiz.options.map((opt, oi) => {
                        const letter = String.fromCharCode(65 + oi);
                        const isCorrect = oi === slide.quiz!.correctIndex;
                        const isPicked = selectedQuizIdx === oi;
                        const showCorrect = (!presentMode && isCorrect) || (presentMode && quizRevealed && isCorrect);
                        const showWrong = presentMode && quizRevealed && isPicked && !isCorrect;
                        return (
                          <div
                            key={oi}
                            onClick={() => {
                              if (presentMode) {
                                setSelectedQuizIdx(oi);
                                setQuizRevealed(true);
                              }
                            }}
                            className={`rounded-xl px-4 py-3 flex items-center gap-3 transition-colors ${
                              presentMode ? 'cursor-pointer' : ''
                            }`}
                            style={{
                              backgroundColor: showCorrect
                                ? hexToRgba('#16A34A', tpl.isDark ? 0.24 : 0.12)
                                : showWrong
                                  ? hexToRgba('#DC2626', tpl.isDark ? 0.24 : 0.1)
                                  : isPicked
                                    ? hexToRgba(tpl.accent, tpl.isDark ? 0.2 : 0.1)
                                    : tpl.surface,
                              border: `1px solid ${
                                showCorrect
                                  ? '#16A34A'
                                  : showWrong
                                    ? '#DC2626'
                                    : isPicked
                                      ? tpl.accent
                                      : tpl.surfaceBorder
                              }`,
                            }}
                          >
                            <button
                              type="button"
                              disabled={!editable}
                              onClick={(e) => {
                                if (!editable) return;
                                e.stopPropagation();
                                onChangeSlide?.({ quiz: { ...slide.quiz!, correctIndex: oi } });
                              }}
                              title={editable ? 'Mark as correct answer' : undefined}
                              className={`w-7 h-7 rounded-lg flex items-center justify-center text-[12px] font-bold shrink-0 tabular-nums ${
                                editable ? 'cursor-pointer' : 'pointer-events-none'
                              }`}
                              style={{
                                backgroundColor: showCorrect ? '#16A34A' : hexToRgba(tpl.accent, 0.14),
                                color: showCorrect ? '#FFFFFF' : tpl.accent,
                              }}
                            >
                              {letter}
                            </button>
                            {editable ? (
                              <input
                                type="text"
                                value={opt}
                                onChange={(e) => {
                                  const nextOpts = slide.quiz!.options.map((o, idx) =>
                                    idx === oi ? e.target.value : o
                                  );
                                  onChangeSlide?.({ quiz: { ...slide.quiz!, options: nextOpts } });
                                }}
                                className={`${inputBase} text-[13px]`}
                                style={{ color: tpl.textColor }}
                              />
                            ) : (
                              <span className="text-[13px] font-medium leading-snug" style={{ color: tpl.textColor }}>
                                {opt}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-auto flex items-center justify-between gap-3">
                      {presentMode && !quizRevealed ? (
                        <button
                          type="button"
                          onClick={() => setQuizRevealed(true)}
                          className="px-3.5 py-1.5 rounded-lg text-[12px] font-semibold cursor-pointer"
                          style={{ backgroundColor: tpl.accent, color: tpl.accentText }}
                        >
                          Reveal Answer
                        </button>
                      ) : (
                        <div className="flex-1 min-w-0">
                          {editable ? (
                            <input
                              type="text"
                              value={slide.quiz.explanation ?? ''}
                              placeholder="Explanation shown after answering…"
                              onChange={(e) =>
                                onChangeSlide?.({ quiz: { ...slide.quiz!, explanation: e.target.value } })
                              }
                              className={`${inputBase} text-[12px] font-medium`}
                              style={{ color: tpl.mutedColor }}
                            />
                          ) : (
                            slide.quiz.explanation && (
                              <div className="text-[12.5px] font-medium leading-snug" style={{ color: tpl.textColor }}>
                                <span className="font-bold mr-1.5" style={{ color: '#16A34A' }}>
                                  Answer ({String.fromCharCode(65 + slide.quiz.correctIndex)}):
                                </span>
                                {slide.quiz.explanation}
                              </div>
                            )
                          )}
                        </div>
                      )}
                      {presentMode && quizRevealed && (
                        <button
                          type="button"
                          onClick={() => {
                            setQuizRevealed(false);
                            setSelectedQuizIdx(null);
                          }}
                          className="text-[11.5px] font-medium underline shrink-0 cursor-pointer"
                          style={{ color: tpl.mutedColor }}
                        >
                          Hide
                        </button>
                      )}
                    </div>
                  </div>
                ) : slide.layout === 'dialogue' && slide.dialogue ? (
                  (() => {
                    const turns = slide.dialogue.turns;
                    const turnCount = turns.length;
                    const totalChars = turns.reduce((acc, t) => acc + (t.text?.length ?? 0), 0);
                    const isCompact = turnCount >= 5 || totalChars > 340;
                    const isDense = turnCount >= 7 || totalChars > 560;
                    const isUltraDense = turnCount >= 9 || totalChars > 760;
                    const rowPad = isUltraDense
                      ? 'px-2.5 py-0.5'
                      : isDense
                        ? 'px-3 py-1'
                        : isCompact
                          ? 'px-3 py-1.5'
                          : 'px-3.5 py-2';
                    const textSize = isUltraDense
                      ? 'text-[9.5px] leading-[1.22]'
                      : isDense
                        ? 'text-[10.5px] leading-[1.28]'
                        : isCompact
                          ? 'text-[11.5px] leading-[1.32]'
                          : 'text-[13px] leading-snug';
                    const nameSize = isUltraDense
                      ? 'text-[9.5px]'
                      : isDense
                        ? 'text-[10.5px]'
                        : isCompact
                          ? 'text-[11.5px]'
                          : 'text-[12px]';
                    const rowGap = isUltraDense ? 'gap-0.5' : isDense ? 'gap-1' : isCompact ? 'gap-1.5' : 'gap-2';
                    return (
                      <div className="flex flex-col gap-1.5 h-full min-h-0">
                        {slide.dialogue.context && (
                          <div className="text-[11px] truncate shrink-0" style={{ color: tpl.mutedColor }}>
                            {slide.dialogue.context}
                          </div>
                        )}
                        <div
                          className={`flex-1 min-h-0 flex flex-col ${isCompact ? 'justify-start' : 'justify-center'} ${rowGap} ${
                            editable ? 'overflow-y-auto pr-1' : 'overflow-hidden'
                          }`}
                        >
                          {turns.map((turn, ti) => {
                            const isA = turn.speaker === 'A';
                            const name = isA ? slide.dialogue!.speakerA : slide.dialogue!.speakerB;
                            return (
                              <div
                                key={ti}
                                className={`flex items-baseline gap-2 rounded-lg shrink-0 ${rowPad}`}
                                style={{
                                  backgroundColor: isA
                                    ? hexToRgba(tpl.accent, tpl.isDark ? 0.14 : 0.08)
                                    : tpl.surface,
                                  border: `1px solid ${
                                    isA ? hexToRgba(tpl.accent, 0.28) : tpl.surfaceBorder
                                  }`,
                                }}
                              >
                                <span
                                  className={`${nameSize} font-bold whitespace-nowrap shrink-0`}
                                  style={{ color: isA ? tpl.accent : tpl.titleColor }}
                                >
                                  {name}:
                                </span>
                                <div className="min-w-0 flex-1">
                                  {editable ? (
                                    <textarea
                                      rows={1}
                                      value={turn.text}
                                      onChange={(e) => {
                                        const nextTurns = slide.dialogue!.turns.map((t, idx) =>
                                          idx === ti ? { ...t, text: e.target.value } : t
                                        );
                                        onChangeSlide?.({ dialogue: { ...slide.dialogue!, turns: nextTurns } });
                                      }}
                                      className={`${inputBase} ${textSize} resize-none overflow-hidden`}
                                      style={{ color: tpl.textColor, fieldSizing: 'content' } as React.CSSProperties}
                                    />
                                  ) : (
                                    <div className={`${textSize} break-words`} style={{ color: tpl.textColor }}>
                                      {turn.text}
                                    </div>
                                  )}
                                  {turn.translation && (
                                    <div className="text-[10px] mt-0.5 leading-tight" style={{ color: tpl.mutedColor }}>
                                      {turn.translation}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        {slide.callout && (
                          <div className="text-[11px] font-medium shrink-0" style={{ color: tpl.mutedColor }}>
                            {slide.callout}
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : slide.layout === 'code' && slide.code ? (
                  <div className="flex flex-col gap-3 h-full max-h-[322px]">
                    <div
                      className="flex-1 min-h-0 rounded-xl overflow-hidden flex flex-col"
                      style={{
                        backgroundColor: tpl.isDark ? '#0B0F17' : '#111827',
                        border: `1px solid ${tpl.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.18)'}`,
                      }}
                    >
                      <div className="px-4 py-2 flex items-center justify-between border-b border-white/10 text-[11px] font-mono text-slate-400">
                        <span>{slide.code.language || 'code'}</span>
                        <span className="tabular-nums">
                          {slide.code.code.split('\n').length} lines
                        </span>
                      </div>
                      {editable ? (
                        <textarea
                          value={slide.code.code}
                          onChange={(e) =>
                            onChangeSlide?.({ code: { ...slide.code!, code: e.target.value } })
                          }
                          spellCheck={false}
                          dir="ltr"
                          className="flex-1 w-full p-4 bg-transparent font-mono text-[13px] leading-relaxed text-slate-100 focus:outline-none resize-none"
                        />
                      ) : (
                        <pre
                          dir="ltr"
                          className="flex-1 p-4 font-mono text-[13px] leading-relaxed text-slate-100 overflow-hidden whitespace-pre-wrap"
                        >
                          <code>{slide.code.code}</code>
                        </pre>
                      )}
                    </div>
                    {(slide.code.caption || slide.callout) && (
                      <div className="text-[12px] font-medium" style={{ color: tpl.mutedColor }}>
                        {slide.code.caption || slide.callout}
                      </div>
                    )}
                  </div>
                ) : slide.layout === 'diagram' && slide.diagram && slide.diagram.nodes.length > 0 ? (
                  <div className="flex flex-col gap-3 h-full max-h-[322px] justify-center">
                    <div className="flex items-center justify-between text-[12px]" style={{ color: tpl.mutedColor }}>
                      <span className="font-semibold" style={{ color: tpl.titleColor }}>
                        {slide.diagram.title || 'Concept Map'}
                      </span>
                      {editable && (
                        <div className="inline-flex items-center gap-1">
                          {(['flow', 'cycle', 'hierarchy'] as const).map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => onChangeSlide?.({ diagram: { ...slide.diagram!, kind: k } })}
                              className="px-2 py-0.5 rounded text-[10.5px] font-medium capitalize cursor-pointer"
                              style={{
                                backgroundColor:
                                  slide.diagram!.kind === k ? tpl.accent : hexToRgba(tpl.textColor, 0.08),
                                color: slide.diagram!.kind === k ? tpl.accentText : tpl.mutedColor,
                              }}
                            >
                              {k}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {slide.diagram.kind === 'hierarchy' ? (
                      <div className="flex flex-col items-center gap-4 py-1">
                        {/* Root node */}
                        <div
                          className="w-[320px] rounded-xl px-5 py-3.5 text-center"
                          style={{
                            backgroundColor: hexToRgba(tpl.accent, tpl.isDark ? 0.2 : 0.11),
                            border: `1.5px solid ${tpl.accent}`,
                          }}
                        >
                          <div className="text-[14px] font-bold" style={{ color: tpl.titleColor, fontFamily: tpl.displayFont }}>
                            {slide.diagram.nodes[0].label}
                          </div>
                          {slide.diagram.nodes[0].detail && (
                            <div className="text-[11.5px] mt-0.5" style={{ color: tpl.textColor }}>
                              {slide.diagram.nodes[0].detail}
                            </div>
                          )}
                        </div>
                        {/* Connector lines */}
                        <svg width="680" height="26" viewBox="0 0 680 26" aria-hidden="true" className="shrink-0">
                          <line x1="340" y1="0" x2="340" y2="13" stroke={tpl.accent} strokeWidth="1.75" />
                          <line x1="90" y1="13" x2="590" y2="13" stroke={tpl.accent} strokeWidth="1.75" />
                          {slide.diagram.nodes.slice(1).map((_, idx, arr) => {
                            const x = arr.length === 1 ? 340 : 90 + (500 * idx) / (arr.length - 1);
                            return <line key={idx} x1={x} y1="13" x2={x} y2="26" stroke={tpl.accent} strokeWidth="1.75" />;
                          })}
                        </svg>
                        {/* Child nodes */}
                        <div
                          className="grid gap-3 w-full"
                          style={{
                            gridTemplateColumns: `repeat(${Math.max(1, slide.diagram.nodes.slice(1).length)}, minmax(0, 1fr))`,
                          }}
                        >
                          {slide.diagram.nodes.slice(1).map((node, ni) => (
                            <div
                              key={node.id || ni}
                              className="rounded-xl p-3.5 text-center"
                              style={{
                                backgroundColor: tpl.surface,
                                border: `1px solid ${tpl.surfaceBorder}`,
                              }}
                            >
                              <div className="text-[13px] font-bold" style={{ color: tpl.titleColor, fontFamily: tpl.displayFont }}>
                                {node.label}
                              </div>
                              {node.detail && (
                                <div className="text-[11.5px] mt-1 leading-snug" style={{ color: tpl.mutedColor }}>
                                  {node.detail}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3">
                        <div className="flex items-stretch gap-2">
                          {slide.diagram.nodes.map((node, ni) => (
                            <div key={node.id || ni} className="flex items-center flex-1 min-w-0 gap-2">
                              <div
                                className="flex-1 min-w-0 h-full rounded-xl p-4 flex flex-col justify-between"
                                style={{
                                  backgroundColor:
                                    ni === 0
                                      ? hexToRgba(tpl.accent, tpl.isDark ? 0.18 : 0.1)
                                      : tpl.surface,
                                  border: `1px solid ${
                                    ni === 0 ? hexToRgba(tpl.accent, 0.5) : tpl.surfaceBorder
                                  }`,
                                }}
                              >
                                <div
                                  className="text-[11px] font-mono font-bold tabular-nums mb-1.5"
                                  style={{ color: tpl.accent }}
                                >
                                  {String(ni + 1).padStart(2, '0')}
                                </div>
                                {editable ? (
                                  <input
                                    type="text"
                                    value={node.label}
                                    onChange={(e) => {
                                      const nextNodes = slide.diagram!.nodes.map((n, idx) =>
                                        idx === ni ? { ...n, label: e.target.value } : n
                                      );
                                      onChangeSlide?.({ diagram: { ...slide.diagram!, nodes: nextNodes } });
                                    }}
                                    className={`${inputBase} text-[13.5px] font-bold mb-1`}
                                    style={{ color: tpl.titleColor, fontFamily: tpl.displayFont }}
                                  />
                                ) : (
                                  <div
                                    className="text-[13.5px] font-bold mb-1 leading-snug"
                                    style={{ color: tpl.titleColor, fontFamily: tpl.displayFont }}
                                  >
                                    {node.label}
                                  </div>
                                )}
                                {editable ? (
                                  <textarea
                                    rows={3}
                                    value={node.detail ?? ''}
                                    onChange={(e) => {
                                      const nextNodes = slide.diagram!.nodes.map((n, idx) =>
                                        idx === ni ? { ...n, detail: e.target.value } : n
                                      );
                                      onChangeSlide?.({ diagram: { ...slide.diagram!, nodes: nextNodes } });
                                    }}
                                    className={`${inputBase} text-[11.5px] leading-snug`}
                                    style={{ color: tpl.textColor }}
                                  />
                                ) : (
                                  node.detail && (
                                    <p className="text-[11.5px] leading-snug" style={{ color: tpl.textColor }}>
                                      {node.detail}
                                    </p>
                                  )
                                )}
                              </div>
                              {ni < slide.diagram!.nodes.length - 1 && (
                                <svg width="20" height="20" viewBox="0 0 20 20" className="shrink-0" aria-hidden="true">
                                  <path
                                    d={direction === 'rtl' ? 'M16 10H4M4 10L9 5M4 10L9 15' : 'M4 10H16M16 10L11 5M16 10L11 15'}
                                    fill="none"
                                    stroke={tpl.accent}
                                    strokeWidth="1.8"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                              )}
                            </div>
                          ))}
                        </div>
                        {slide.diagram.kind === 'cycle' && (
                          <div className="flex items-center justify-center gap-2 text-[11px] font-medium" style={{ color: tpl.accent }}>
                            <span>↺ Continuous feedback loop back to {slide.diagram.nodes[0].label}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : slide.layout === 'chart' ? (
                  <div className="flex flex-col gap-3 h-full max-h-[322px]">
                    <div className="flex-1 min-h-0">
                      <SlideChartView
                        chart={
                          slide.chart ?? {
                            type: 'bar',
                            title: 'Performance Trend',
                            unit: '%',
                            data: [
                              { label: 'Q1', value: 28 },
                              { label: 'Q2', value: 44 },
                              { label: 'Q3', value: 63 },
                              { label: 'Q4', value: 86 },
                            ],
                          }
                        }
                        tpl={tpl}
                        editable={editable}
                        onChangeChart={(chart) => onChangeSlide?.({ chart })}
                      />
                    </div>
                    {(slide.callout || editable) && (
                      <div>
                        {editable ? (
                          <input
                            type="text"
                            value={slide.callout ?? ''}
                            placeholder="Optional chart takeaway"
                            onChange={(e) => onChangeSlide?.({ callout: e.target.value })}
                            className={`${inputBase} text-[12px] font-medium`}
                            style={{ color: tpl.mutedColor }}
                          />
                        ) : (
                          slide.callout && (
                            <div className="text-[12px] font-medium" style={{ color: tpl.mutedColor }}>
                              {slide.callout}
                            </div>
                          )
                        )}
                      </div>
                    )}
                  </div>
                ) : slide.layout === 'table' && slide.table && slide.table.headers.length > 0 ? (
                  <div className="flex flex-col gap-2.5 h-full max-h-[322px]">
                    <div
                      className="rounded-xl overflow-hidden flex-1 min-h-0 flex flex-col"
                      style={{
                        backgroundColor: tpl.surface,
                        border: `1px solid ${tpl.surfaceBorder}`,
                      }}
                    >
                      <div
                        className="grid text-[12px] font-bold shrink-0 divide-x divide-white/20"
                        style={{
                          gridTemplateColumns: `repeat(${slide.table.headers.length}, minmax(0, 1fr))`,
                          backgroundColor: tpl.accent,
                          color: tpl.accentText || '#FFFFFF',
                        }}
                      >
                        {slide.table.headers.map((h, hi) =>
                          editable ? (
                            <input
                              key={hi}
                              type="text"
                              value={h}
                              onChange={(e) => {
                                const nextH = slide.table!.headers.map((x, idx) =>
                                  idx === hi ? e.target.value : x
                                );
                                onChangeSlide?.({ table: { ...slide.table!, headers: nextH } });
                              }}
                              className="bg-transparent font-bold outline-none px-3 py-2.5 focus:bg-black/15 min-w-0"
                              style={{ color: tpl.accentText || '#FFFFFF' }}
                            />
                          ) : (
                            <span key={hi} className="truncate px-3 py-2.5">
                              {h}
                            </span>
                          )
                        )}
                      </div>
                      <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: tpl.surfaceBorder }}>
                        {slide.table.rows.slice(0, 10).map((row, ri) => (
                          <div
                            key={ri}
                            className="grid text-[12px] items-stretch divide-x"
                            style={{
                              gridTemplateColumns: `repeat(${slide.table!.headers.length}, minmax(0, 1fr))`,
                              borderColor: tpl.surfaceBorder,
                              backgroundColor:
                                ri % 2 === 1
                                  ? hexToRgba(tpl.accent, tpl.isDark ? 0.09 : 0.045)
                                  : 'transparent',
                            }}
                          >
                            {slide.table!.headers.map((_, ci) =>
                              editable ? (
                                <input
                                  key={ci}
                                  type="text"
                                  value={row[ci] ?? ''}
                                  onChange={(e) => {
                                    const nextRows = slide.table!.rows.map((r, rIdx) =>
                                      rIdx === ri
                                        ? r.map((c, cIdx) => (cIdx === ci ? e.target.value : c))
                                        : r
                                    );
                                    onChangeSlide?.({ table: { ...slide.table!, rows: nextRows } });
                                  }}
                                  className={`${inputBase} text-[12px]`}
                                  style={{ color: ci === 0 ? tpl.titleColor : tpl.textColor }}
                                />
                              ) : (
                                <span
                                  key={ci}
                                  className={`truncate pr-2 ${ci === 0 ? 'font-semibold' : ''}`}
                                  style={{ color: ci === 0 ? tpl.titleColor : tpl.textColor }}
                                >
                                  {row[ci] ?? ''}
                                </span>
                              )
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                    {(slide.table.caption || slide.callout) && (
                      <div className="text-[11.5px] font-medium" style={{ color: tpl.mutedColor }}>
                        {slide.table.caption || slide.callout}
                      </div>
                    )}
                  </div>
                ) : slide.layout === 'math' && slide.math ? (
                  <div className="flex flex-col gap-3.5 h-full max-h-[322px] justify-center">
                    <div
                      className="rounded-xl px-6 py-5 flex flex-col items-center justify-center gap-2"
                      style={{
                        backgroundColor: tpl.surface,
                        border: `1.5px solid ${hexToRgba(tpl.accent, 0.45)}`,
                      }}
                    >
                      <KatexMathBlock
                        expression={slide.math.expression}
                        color={tpl.titleColor}
                        className="text-[22px]"
                      />
                      {editable && (
                        <input
                          type="text"
                          value={slide.math.expression}
                          onChange={(e) =>
                            onChangeSlide?.({ math: { ...slide.math!, expression: e.target.value } })
                          }
                          dir="ltr"
                          placeholder="Enter LaTeX equation, e.g. E = mc^2"
                          className="w-full max-w-[640px] text-center font-mono text-[11px] px-2.5 py-1 rounded bg-black/5 dark:bg-white/5 outline-none border border-transparent focus:border-current/40"
                          style={{ color: tpl.mutedColor }}
                        />
                      )}
                    </div>

                    {(slide.math.explanation || editable) &&
                      (editable ? (
                        <input
                          type="text"
                          value={slide.math.explanation ?? ''}
                          placeholder="Add formula explanation…"
                          onChange={(e) =>
                            onChangeSlide?.({ math: { ...slide.math!, explanation: e.target.value } })
                          }
                          className={`${inputBase} text-[13.5px] font-medium`}
                          style={{ color: tpl.textColor }}
                        />
                      ) : (
                        <p className="text-[13.5px] font-medium" style={{ color: tpl.textColor }}>
                          {slide.math.explanation}
                        </p>
                      ))}

                    {slide.math.steps && slide.math.steps.length > 0 && (
                      <div
                        className="rounded-xl px-5 py-3.5 space-y-1.5"
                        style={{
                          backgroundColor: tpl.surface,
                          border: `1px solid ${tpl.surfaceBorder}`,
                        }}
                      >
                        {slide.math.steps.slice(0, 4).map((st, si) => (
                          <div key={si} className="flex items-start gap-2.5 text-[12.5px]">
                            <span className="font-bold tabular-nums shrink-0" style={{ color: tpl.accent }}>
                              {si + 1}.
                            </span>
                            {editable ? (
                              <input
                                type="text"
                                value={st}
                                onChange={(e) => {
                                  const nextSteps = slide.math!.steps!.map((x, idx) =>
                                    idx === si ? e.target.value : x
                                  );
                                  onChangeSlide?.({ math: { ...slide.math!, steps: nextSteps } });
                                }}
                                className={`${inputBase} text-[12.5px]`}
                                style={{ color: tpl.textColor }}
                              />
                            ) : (
                              <span style={{ color: tpl.textColor }}>{st}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : hasSplitImage ? (
                  <div
                    className={`flex items-stretch gap-7 h-full max-h-[316px] ${
                      effectiveImage?.position === 'left' ? 'flex-row-reverse' : 'flex-row'
                    }`}
                  >
                    <div className="w-[54%] min-w-0 flex flex-col justify-center">
                      {renderBulletsColumn(true)}
                    </div>
                    <div className="w-[46%] shrink-0 min-h-0">{renderImageFrame()}</div>
                  </div>
                ) : hasTopImage ? (
                  <div className="flex flex-col gap-3.5 h-full max-h-[320px]">
                    <div className="h-[154px] shrink-0">{renderImageFrame()}</div>
                    <div className="flex-1 min-h-0 overflow-hidden">{renderBulletsColumn(true)}</div>
                  </div>
                ) : (
                  renderBulletsColumn(false)
                )}
              </div>
            </div>
          )}

          {/* Subtle Footer — hidden on blank layout or when hideFooter is true */}
          {slide.layout !== 'blank' && !slide.hideFooter && (
            <div
              className="pt-2.5 mt-auto flex items-center justify-between text-[10.5px] font-medium group/ftr"
              style={{ color: tpl.mutedColor }}
            >
              <ResizableSlideBlock
                blockKey="footer"
                label="Footer"
                defaultFontSize={10.5}
                styleOverride={slide.elementStyles?.footer}
                editable={editable}
                isSelected={selectedNativeKey === 'footer'}
                canvasScale={scale}
                className="max-w-[700px]"
                onSelect={() => selectNative('footer', 'Footer', 10.5)}
                onChangeStyle={(patch, pushUndo) => updateNativeElementStyle('footer', patch, pushUndo)}
                onResetStyle={() => resetNativeElementStyle('footer')}
                onDelete={() => {
                  onChangeSlide?.({ hideFooter: true }, true);
                  clearAllSelection();
                }}
                deleteTitle="Delete footer"
              >
                {(fs) => (
                  <div
                    tabIndex={editable ? 0 : undefined}
                    onKeyDown={(e) => {
                      if (!editable) return;
                      if (e.key === 'Delete' || e.key === 'Backspace') {
                        e.preventDefault();
                        onChangeSlide?.({ hideFooter: true }, true);
                        clearAllSelection();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 max-w-full rounded px-1 -ml-1 py-0.5 focus:outline-none"
                  >
                    <span
                      className={`truncate max-w-[640px] ${slide.footer3D ? 'font-bold tracking-wide' : ''}`}
                      style={{
                        fontSize: `${fs}px`,
                        ...(slide.footer3D
                          ? {
                              color: tpl.titleColor,
                              transform: 'perspective(500px) rotateX(6deg) rotateY(-3deg)',
                              textShadow: `1px 1px 0 ${hexToRgba(tpl.accent, 0.65)}, 2px 2px 0 ${hexToRgba(tpl.accent, 0.4)}, 3px 4px 8px rgba(15,23,42,0.28)`,
                            }
                          : {}),
                      }}
                    >
                      {slide.citation || brand?.footerText || brand?.companyName || deckTitle}
                    </span>
                    {editable && (
                      <button
                        type="button"
                        title="Detach footer to freeform layer"
                        onClick={(e) => {
                          e.stopPropagation();
                          const text = slide.citation || brand?.footerText || brand?.companyName || deckTitle;
                          const newOv: SlideOverlayElement = {
                            id: makeSlideId('lbl'),
                            kind: 'text',
                            x: 5,
                            y: 90,
                            w: 50,
                            h: 7,
                            text,
                            color: tpl.mutedColor,
                            fontSize: Math.round(fs),
                            fontWeight: 'normal',
                            opacity: 1,
                          };
                          onChangeSlide?.(
                            {
                              hideFooter: true,
                              overlays: [...(slide.overlays ?? []), newOv],
                            },
                            true
                          );
                          selectOverlay(newOv.id);
                        }}
                        className="p-0.5 rounded opacity-0 group-hover/ftr:opacity-100 bg-black/10 hover:bg-[#2563EB] hover:text-white cursor-pointer shrink-0 transition-opacity"
                      >
                        <MoveHorizontal className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                )}
              </ResizableSlideBlock>
              {(master?.slideNumberStyle ?? 'fraction') !== 'hidden' && (
                <span className="tabular-nums shrink-0">
                  {master?.slideNumberStyle === 'number'
                    ? String(slideIndex + 1)
                    : `${String(slideIndex + 1).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`}
                </span>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
