import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eraser,
  FileDown,
  Grid,
  Highlighter,
  LayoutGrid,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pause,
  PenTool,
  Play,
  Repeat,
  Search,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import type { VaultScenePreview } from '../../types/vault';

export interface PresentationSlideMeta {
  id: string;
  title: string;
  preview?: VaultScenePreview;
  elementCount?: number;
}

interface DrawPresentationHudProps {
  projectTitle?: string;
  slides: PresentationSlideMeta[];
  slideIndex: number;
  containerWidth?: number;
  overviewMode: boolean;
  autoPlay: boolean;
  autoPlayIntervalSec: number;
  loop: boolean;
  showGrid: boolean;
  isFullscreen: boolean;
  laserActive: boolean;
  annotateActive?: boolean;
  inkColor?: string;
  hasAnnotations?: boolean;
  exportingPdf?: boolean;
  filmstripOpen?: boolean;
  onToggleFilmstrip?: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSelectSlide: (index: number) => void;
  onToggleOverview?: () => void;
  onToggleAutoPlay: () => void;
  onChangeAutoPlayInterval: (seconds: number) => void;
  onToggleLoop: () => void;
  onToggleGrid: () => void;
  onToggleFullscreen: () => void;
  onToggleLaser: () => void;
  onToggleAnnotate?: () => void;
  onChangeInkColor?: (hex: string) => void;
  onClearAnnotations?: () => void;
  onExportPdfDeck?: () => void;
  onEditCurrentSlide?: () => void;
  onExit: () => void;
}

const SPEED_OPTIONS = [3, 5, 8, 12];
const PRESENTER_INK_COLORS = [
  { hex: '#ef4444', label: 'Red ink' },
  { hex: '#3b82f6', label: 'Blue ink' },
  { hex: '#eab308', label: 'Amber ink' },
];

function MiniSlidePreview({ preview }: { preview?: VaultScenePreview }) {
  if (!preview || !preview.items || preview.items.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-[#94A3B8]/60">
        Canvas
      </div>
    );
  }
  const pad = Math.max(24, Math.max(preview.width, preview.height) * 0.08);
  const vx = preview.minX - pad;
  const vy = preview.minY - pad;
  const vw = Math.max(120, preview.width + pad * 2);
  const vh = Math.max(80, preview.height + pad * 2);
  const sw = Math.max(1.5, Math.min(vw, vh) * 0.012);
  return (
    <svg
      viewBox={`${vx} ${vy} ${vw} ${vh}`}
      preserveAspectRatio="xMidYMid meet"
      className="w-full h-full"
    >
      {preview.items.map((item, idx) => {
        const stroke = item.stroke || '#334155';
        const fill = item.bg && item.bg !== 'transparent' ? item.bg : 'none';
        if (item.type === 'ellipse') {
          return (
            <ellipse
              key={idx}
              cx={item.x + item.w / 2}
              cy={item.y + item.h / 2}
              rx={Math.max(1, item.w / 2)}
              ry={Math.max(1, item.h / 2)}
              fill={fill}
              stroke={stroke}
              strokeWidth={sw}
            />
          );
        }
        if (item.type === 'diamond') {
          const cx = item.x + item.w / 2;
          const cy = item.y + item.h / 2;
          const pts = `${cx},${item.y} ${item.x + item.w},${cy} ${cx},${item.y + item.h} ${item.x},${cy}`;
          return (
            <polygon
              key={idx}
              points={pts}
              fill={fill}
              stroke={stroke}
              strokeWidth={sw}
            />
          );
        }
        if (item.type === 'line') {
          if (item.pts && item.pts.length >= 2) {
            return (
              <polyline
                key={idx}
                points={item.pts.map(([px, py]) => `${px},${py}`).join(' ')}
                fill="none"
                stroke={stroke}
                strokeWidth={sw}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          }
          return (
            <line
              key={idx}
              x1={item.x}
              y1={item.y}
              x2={item.x + item.w}
              y2={item.y + item.h}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinecap="round"
            />
          );
        }
        if (item.type === 'text') {
          return (
            <line
              key={idx}
              x1={item.x}
              y1={item.y + item.h / 2}
              x2={item.x + Math.max(20, item.w)}
              y2={item.y + item.h / 2}
              stroke={stroke}
              strokeWidth={Math.max(sw * 1.4, item.h * 0.25)}
              strokeLinecap="round"
              opacity={0.5}
            />
          );
        }
        return (
          <rect
            key={idx}
            x={item.x}
            y={item.y}
            width={Math.max(4, item.w)}
            height={Math.max(4, item.h)}
            rx={sw * 2}
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
          />
        );
      })}
    </svg>
  );
}

export const DrawPresentationHud = memo(function DrawPresentationHud({
  projectTitle,
  slides,
  slideIndex,
  containerWidth = 960,
  overviewMode,
  autoPlay,
  autoPlayIntervalSec,
  loop,
  showGrid,
  isFullscreen,
  laserActive,
  annotateActive = false,
  inkColor = '#ef4444',
  hasAnnotations = false,
  exportingPdf = false,
  filmstripOpen: controlledFilmstripOpen,
  onToggleFilmstrip,
  onPrev,
  onNext,
  onSelectSlide,
  onToggleOverview,
  onToggleAutoPlay,
  onChangeAutoPlayInterval,
  onToggleLoop,
  onToggleGrid,
  onToggleFullscreen,
  onToggleLaser,
  onToggleAnnotate,
  onChangeInkColor,
  onClearAnnotations,
  onExportPdfDeck,
  onEditCurrentSlide,
  onExit,
}: DrawPresentationHudProps) {
  const [internalFilmstripOpen, setInternalFilmstripOpen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [slideSearch, setSlideSearch] = useState('');
  const [autoPlayProgress, setAutoPlayProgress] = useState(0);
  const hudRef = useRef<HTMLDivElement>(null);
  const activeThumbRef = useRef<HTMLButtonElement>(null);

  const filmstripOpen = controlledFilmstripOpen ?? internalFilmstripOpen;
  const setFilmstripOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    if (onToggleFilmstrip) {
      const target = typeof next === 'function' ? next(filmstripOpen) : next;
      if (target !== filmstripOpen) onToggleFilmstrip();
    } else {
      setInternalFilmstripOpen(next);
    }
  };

  const slideCount = Math.max(1, slides.length);
  const activeSlide = slides[slideIndex] ?? slides[0];
  const slideTitle = overviewMode ? 'Board Overview' : activeSlide?.title ?? 'Display';
  const isCompactHud = containerWidth < 680;
  const isTinyHud = containerWidth < 460;

  // Smooth countdown progress indicator when auto-play is active
  useEffect(() => {
    if (!autoPlay || slideCount <= 1 || overviewMode) {
      setAutoPlayProgress(0);
      return;
    }
    const start = performance.now();
    const durationMs = Math.max(1000, autoPlayIntervalSec * 1000);
    let rafId = 0;
    const tick = (now: number) => {
      const pct = Math.min(100, ((now - start) / durationMs) * 100);
      setAutoPlayProgress(pct);
      if (pct < 100) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [autoPlay, autoPlayIntervalSec, slideIndex, slideCount, overviewMode]);

  useEffect(() => {
    if (!filmstripOpen && !speedOpen && !moreOpen) return;
    const onDown = (e: PointerEvent) => {
      if (hudRef.current && !hudRef.current.contains(e.target as Node)) {
        setFilmstripOpen(false);
        setSpeedOpen(false);
        setMoreOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [filmstripOpen, speedOpen, moreOpen]);

  // Keep current slide visible inside horizontal filmstrip without using scrollIntoView (avoids viewport jumps)
  useEffect(() => {
    if (!filmstripOpen) return;
    const el = activeThumbRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const targetLeft = el.offsetLeft - parent.clientWidth / 2 + el.clientWidth / 2;
    parent.scrollLeft = Math.max(0, targetLeft);
  }, [filmstripOpen, slideIndex]);

  const filteredSlides = useMemo(() => {
    const q = slideSearch.trim().toLowerCase();
    const mapped = slides.map((s, idx) => ({ slide: s, idx }));
    if (!q) return mapped;
    return mapped.filter(
      ({ slide, idx }) =>
        slide.title.toLowerCase().includes(q) || String(idx + 1).includes(q)
    );
  }, [slides, slideSearch]);

  const iconBtnCls =
    'w-7 h-7 rounded-lg flex items-center justify-center text-[#334155] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors shrink-0';

  const activeToggleCls =
    'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]';

  const progressPct =
    slideCount > 1 ? Math.round(((slideIndex + 1) / slideCount) * 100) : 100;

  const canGoPrev = slideCount > 1 && (loop || overviewMode || slideIndex > 0);
  const canGoNext = slideCount > 1 && (loop || overviewMode || slideIndex < slideCount - 1);

  return (
    <>
      {/* Subtle 2px top progress bar during multi-drawing display */}
      {slideCount > 1 && !overviewMode && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 z-30 h-[2.5px] bg-black/[0.05] dark:bg-white/[0.06]"
        >
          <div
            className="h-full bg-[#2563EB] dark:bg-[#60A5FA] transition-[width] duration-300 ease-out"
            style={{ width: `${progressPct}%` }}
          />
          {autoPlay && (
            <div
              className="absolute top-0 left-0 h-full bg-emerald-500/80 dark:bg-emerald-400/80"
              style={{ width: `${autoPlayProgress}%` }}
            />
          )}
        </div>
      )}

      {/* Subtle top-left context caption (non-intrusive, hides on tiny screens) */}
      {!isTinyHud && (
        <div className="pointer-events-none absolute top-3 left-4 z-20 flex items-center gap-1.5 text-[11.5px] text-[#475569]/80 dark:text-[#94A3B8]/80 select-none">
          {projectTitle && (
            <>
              <span className="font-medium truncate max-w-[180px]">{projectTitle}</span>
              <span className="opacity-50">/</span>
            </>
          )}
          <span className="font-semibold text-[#181B20]/85 dark:text-[#ECEFF4]/85 truncate max-w-[240px]">
            {slideTitle}
          </span>
          {autoPlay && (
            <span className="ml-1 text-[10px] font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
              Auto · {autoPlayIntervalSec}s
            </span>
          )}
        </div>
      )}

      {/* Subtle hover edge chevrons for effortless click-to-slide */}
      {slideCount > 1 && !overviewMode && (
        <>
          <div className="pointer-events-none absolute inset-y-16 left-3 z-20 flex items-center">
            <button
              type="button"
              onClick={onPrev}
              disabled={!canGoPrev}
              aria-label="Previous drawing"
              title="Previous (Left Arrow)"
              className="pointer-events-auto w-10 h-10 rounded-full bg-white/90 dark:bg-[#141822]/90 border border-black/[0.08] dark:border-white/[0.1] shadow-md backdrop-blur-md flex items-center justify-center text-[#334155] dark:text-[#CBD5E1] opacity-0 hover:opacity-100 focus-visible:opacity-100 disabled:pointer-events-none disabled:opacity-0 cursor-pointer transition-opacity duration-200"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          </div>
          <div className="pointer-events-none absolute inset-y-16 right-3 z-20 flex items-center">
            <button
              type="button"
              onClick={onNext}
              disabled={!canGoNext}
              aria-label="Next drawing"
              title="Next (Right Arrow / Space)"
              className="pointer-events-auto w-10 h-10 rounded-full bg-white/90 dark:bg-[#141822]/90 border border-black/[0.08] dark:border-white/[0.1] shadow-md backdrop-blur-md flex items-center justify-center text-[#334155] dark:text-[#CBD5E1] opacity-0 hover:opacity-100 focus-visible:opacity-100 disabled:pointer-events-none disabled:opacity-0 cursor-pointer transition-opacity duration-200"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </>
      )}

      <div className="pointer-events-none absolute bottom-4 inset-x-0 z-30 flex flex-col items-center gap-2 px-3 select-none">
        <div
          ref={hudRef}
          className="pointer-events-auto relative flex flex-col items-center gap-2 max-w-full"
        >
          {/* Slide Filmstrip Drawer (horizontal thumbnail strip with search) */}
          {filmstripOpen && slides.length > 0 && (
            <div
              style={{ width: Math.min(720, Math.max(280, containerWidth - 28)) }}
              className="rounded-2xl bg-white/96 dark:bg-[#141822]/96 border border-black/[0.09] dark:border-white/[0.11] shadow-[0_18px_44px_-12px_rgba(15,23,42,0.3)] dark:shadow-[0_22px_52px_-12px_rgba(0,0,0,0.8)] backdrop-blur-md overflow-hidden"
            >
              <div className="px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11.5px] font-semibold text-[#181B20] dark:text-[#ECEFF4] truncate">
                    {projectTitle || 'Slides'}
                  </span>
                  <span className="text-[10.5px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8] shrink-0">
                    {slideIndex + 1} / {slides.length}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {slides.length > 6 && (
                    <div className="relative">
                      <Search className="w-3 h-3 text-[#8E95A5] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={slideSearch}
                        onChange={(e) => setSlideSearch(e.target.value)}
                        placeholder="Jump to slide…"
                        className="w-32 sm:w-40 pl-6 pr-2 py-1 text-[11px] rounded-md bg-[#F4F5F8] dark:bg-[#10131a] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none focus:ring-1 focus:ring-[#2563EB]/45"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setFilmstripOpen(false)}
                    aria-label="Close slide filmstrip"
                    className="p-1 rounded-md text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="p-2 flex items-stretch gap-2 overflow-x-auto island-scroll">
                {filteredSlides.length === 0 ? (
                  <div className="w-full py-4 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
                    No slides match &ldquo;{slideSearch}&rdquo;.
                  </div>
                ) : (
                  filteredSlides.map(({ slide, idx }) => {
                    const isCurrent = !overviewMode && idx === slideIndex;
                    return (
                      <button
                        key={slide.id}
                        ref={isCurrent ? activeThumbRef : undefined}
                        type="button"
                        onClick={() => {
                          onSelectSlide(idx);
                          setFilmstripOpen(false);
                        }}
                        className={`w-[124px] shrink-0 rounded-xl border p-1.5 text-left transition-all cursor-pointer flex flex-col gap-1 ${
                          isCurrent
                            ? 'border-[#2563EB] dark:border-[#60A5FA] bg-[#2563EB]/[0.07] dark:bg-[#60A5FA]/[0.12] ring-1 ring-[#2563EB]/30'
                            : 'border-black/[0.07] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-[#10131B] hover:border-[#2563EB]/40'
                        }`}
                      >
                        <div className="w-full h-[62px] rounded-lg bg-white dark:bg-[#181C26] border border-black/[0.05] dark:border-white/[0.06] overflow-hidden p-1">
                          <MiniSlidePreview preview={slide.preview} />
                        </div>
                        <div className="flex items-center gap-1 min-w-0 px-0.5">
                          <span className="text-[10px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8] shrink-0">
                            {idx + 1}.
                          </span>
                          <span
                            className={`text-[11px] truncate ${
                              isCurrent
                                ? 'font-semibold text-[#2563EB] dark:text-[#60A5FA]'
                                : 'font-medium text-[#181B20] dark:text-[#ECEFF4]'
                            }`}
                          >
                            {slide.title}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Speed Picker Popover */}
          {speedOpen && (
            <div className="absolute bottom-12 right-16 w-48 rounded-xl bg-white/97 dark:bg-[#161923]/97 border border-black/[0.09] dark:border-white/[0.11] shadow-[0_16px_40px_-10px_rgba(15,23,42,0.28)] dark:shadow-[0_20px_48px_-10px_rgba(0,0,0,0.75)] backdrop-blur-md p-1.5 space-y-1 z-40">
              <div className="px-2 py-0.5 text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                Slide interval
              </div>
              <div className="grid grid-cols-4 gap-1 px-1">
                {SPEED_OPTIONS.map((sec) => {
                  const active = autoPlayIntervalSec === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        onChangeAutoPlayInterval(sec);
                        setSpeedOpen(false);
                      }}
                      className={`h-7 rounded-lg text-[11px] font-mono tabular-nums cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#2563EB] text-white font-semibold'
                          : 'bg-[#F4F5F8] dark:bg-[#111319] text-[#334155] dark:text-[#CBD5E1] hover:bg-black/[0.08] dark:hover:bg-white/[0.1]'
                      }`}
                    >
                      {sec}s
                    </button>
                  );
                })}
              </div>
              <div className="pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => {
                    onToggleLoop();
                  }}
                  className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Repeat className="w-3.5 h-3.5 text-[#64748B]" />
                    <span>Loop slideshow</span>
                  </span>
                  <span
                    className={`text-[10.5px] font-mono ${
                      loop ? 'text-[#2563EB] dark:text-[#60A5FA] font-semibold' : 'text-[#64748B]'
                    }`}
                  >
                    {loop ? 'On' : 'Off'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Compact HUD Overflow Popover */}
          {moreOpen && isCompactHud && (
            <div className="absolute bottom-12 right-2 w-56 rounded-xl bg-white/97 dark:bg-[#161923]/97 border border-black/[0.09] dark:border-white/[0.11] shadow-[0_16px_40px_-10px_rgba(15,23,42,0.28)] dark:shadow-[0_20px_48px_-10px_rgba(0,0,0,0.75)] backdrop-blur-md p-1.5 space-y-0.5 z-40">
              {slideCount > 1 && (
                <>
                  <div className="px-2 py-0.5 text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                    Auto-play interval
                  </div>
                  <div className="grid grid-cols-4 gap-1 px-1 pb-1">
                    {SPEED_OPTIONS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => onChangeAutoPlayInterval(sec)}
                        className={`h-6 rounded-md text-[11px] font-mono tabular-nums cursor-pointer ${
                          autoPlayIntervalSec === sec
                            ? 'bg-[#2563EB] text-white font-semibold'
                            : 'bg-[#F4F5F8] dark:bg-[#111319] text-[#334155] dark:text-[#CBD5E1]'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={onToggleLoop}
                    className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Repeat className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>Loop slideshow</span>
                    </span>
                    <span className="text-[10.5px] font-mono text-[#2563EB] dark:text-[#60A5FA]">
                      {loop ? 'On' : 'Off'}
                    </span>
                  </button>
                  <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                </>
              )}
              {onToggleOverview && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleOverview();
                    setMoreOpen(false);
                  }}
                  className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <LayoutGrid className="w-3.5 h-3.5 text-[#64748B]" />
                    <span>Board overview</span>
                  </span>
                  <kbd className="text-[10px] font-mono text-[#8E95A5]">O</kbd>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onToggleGrid();
                  setMoreOpen(false);
                }}
                className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Grid className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Background grid</span>
                </span>
                <span className="text-[10.5px] font-mono text-[#64748B]">
                  {showGrid ? 'On' : 'Off'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleLaser();
                  setMoreOpen(false);
                }}
                className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-rose-500" />
                  <span>Laser pointer</span>
                </span>
                <span className="text-[10.5px] font-mono text-[#64748B]">
                  {laserActive ? 'On' : 'Off'}
                </span>
              </button>
              {onToggleAnnotate && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleAnnotate();
                    setMoreOpen(false);
                  }}
                  className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Highlighter className="w-3.5 h-3.5 text-amber-500" />
                    <span>Annotate ink</span>
                  </span>
                  <span className="text-[10.5px] font-mono text-[#64748B]">
                    {annotateActive ? 'On' : 'Off'}
                  </span>
                </button>
              )}
              {hasAnnotations && onClearAnnotations && (
                <button
                  type="button"
                  onClick={() => {
                    onClearAnnotations();
                    setMoreOpen(false);
                  }}
                  className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Eraser className="w-3.5 h-3.5" />
                    <span>Clear annotations</span>
                  </span>
                  <kbd className="text-[10px] font-mono text-[#8E95A5]">C</kbd>
                </button>
              )}
              {onExportPdfDeck && (
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={() => {
                    setMoreOpen(false);
                    onExportPdfDeck();
                  }}
                  className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-45 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <FileDown className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span>{exportingPdf ? 'Exporting PDF…' : 'Export PDF deck'}</span>
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onToggleFullscreen();
                  setMoreOpen(false);
                }}
                className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  {isFullscreen ? (
                    <Minimize2 className="w-3.5 h-3.5 text-[#64748B]" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5 text-[#64748B]" />
                  )}
                  <span>{isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}</span>
                </span>
                <kbd className="text-[10px] font-mono text-[#8E95A5]">F</kbd>
              </button>
              {onEditCurrentSlide && (
                <>
                  <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onEditCurrentSlide();
                    }}
                    className="w-full px-2 py-1.5 rounded-lg flex items-center gap-2 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 cursor-pointer"
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    <span>Edit this drawing</span>
                  </button>
                </>
              )}
            </div>
          )}

          {/* Main Floating Control Dock */}
          <div
            role="region"
            aria-label="Display presentation controls"
            className={`flex items-center gap-1 px-2 py-1.5 rounded-2xl bg-white/95 dark:bg-[#141822]/95 border border-black/[0.09] dark:border-white/[0.11] shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22)] dark:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.72)] backdrop-blur-md transition-opacity duration-200 max-w-full ${
              filmstripOpen || speedOpen || moreOpen || autoPlay
                ? 'opacity-100'
                : 'opacity-65 hover:opacity-100 focus-within:opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={onPrev}
              disabled={!canGoPrev}
              title="Previous drawing (Left Arrow)"
              aria-label="Previous drawing"
              className={iconBtnCls}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setSpeedOpen(false);
                setMoreOpen(false);
                if (slides.length > 0) setFilmstripOpen((v) => !v);
              }}
              title="Open slide filmstrip (T)"
              aria-expanded={filmstripOpen}
              className={`h-7 px-2 rounded-lg flex items-center gap-1.5 min-w-0 justify-center hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors ${
                isTinyHud ? 'max-w-[140px]' : 'max-w-[260px]'
              }`}
            >
              <span className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
                {slideTitle}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8] shrink-0">
                {overviewMode ? `${slideCount}` : `${slideIndex + 1}/${slideCount}`}
              </span>
              {slides.length > 1 && (
                <ChevronUp
                  className={`w-3 h-3 text-[#64748B] shrink-0 transition-transform duration-150 ${
                    filmstripOpen ? 'rotate-180 text-[#2563EB] dark:text-[#60A5FA]' : ''
                  }`}
                />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={!canGoNext}
              title="Next drawing (Right Arrow / Space)"
              aria-label="Next drawing"
              className={iconBtnCls}
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            {slideCount > 1 && (
              <>
                <div className="w-px h-4 bg-black/[0.09] dark:bg-white/[0.1] mx-0.5 shrink-0" />
                <button
                  type="button"
                  onClick={onToggleAutoPlay}
                  title={
                    autoPlay
                      ? 'Pause slideshow (P)'
                      : `Auto-play slideshow (${autoPlayIntervalSec}s) (P)`
                  }
                  aria-label={autoPlay ? 'Pause slideshow' : 'Start slideshow'}
                  aria-pressed={autoPlay}
                  className={`${iconBtnCls} ${autoPlay ? activeToggleCls : ''}`}
                >
                  {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
              </>
            )}

            {!isCompactHud && (
              <>
                {slideCount > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setFilmstripOpen(false);
                        setMoreOpen(false);
                        setSpeedOpen((v) => !v);
                      }}
                      title={`Slideshow speed (${autoPlayIntervalSec}s) & loop`}
                      aria-expanded={speedOpen}
                      className={`h-7 px-1.5 rounded-lg text-[11px] font-mono tabular-nums inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
                        speedOpen
                          ? activeToggleCls
                          : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <Timer className="w-3 h-3" />
                      <span>{autoPlayIntervalSec}s</span>
                    </button>
                    <button
                      type="button"
                      onClick={onToggleLoop}
                      title={loop ? 'Loop enabled (L)' : 'Loop disabled (L)'}
                      aria-label="Toggle slideshow loop"
                      aria-pressed={loop}
                      className={`${iconBtnCls} ${loop ? activeToggleCls : ''}`}
                    >
                      <Repeat className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                <div className="w-px h-4 bg-black/[0.09] dark:bg-white/[0.1] mx-0.5 shrink-0" />

                {onToggleOverview && (
                  <button
                    type="button"
                    onClick={onToggleOverview}
                    title={overviewMode ? 'Return to active slide (O)' : 'Board overview (O)'}
                    aria-label="Toggle board overview"
                    aria-pressed={overviewMode}
                    className={`${iconBtnCls} ${overviewMode ? activeToggleCls : ''}`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onToggleGrid}
                  title={showGrid ? 'Hide background grid (G)' : 'Show background grid (G)'}
                  aria-label="Toggle display grid"
                  aria-pressed={showGrid}
                  className={`${iconBtnCls} ${showGrid ? activeToggleCls : ''}`}
                >
                  <Grid className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={onToggleLaser}
                  title="Laser pointer (K)"
                  aria-label="Toggle laser pointer"
                  aria-pressed={laserActive}
                  className={`h-7 px-2 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                    laserActive
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Laser</span>
                </button>

                {onToggleAnnotate && (
                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={onToggleAnnotate}
                      title="Annotate ink pen (A)"
                      aria-label="Toggle presenter ink annotation"
                      aria-pressed={annotateActive}
                      className={`h-7 px-2 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                        annotateActive
                          ? 'bg-amber-500/18 text-amber-700 dark:text-amber-300'
                          : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <Highlighter className="w-3.5 h-3.5" />
                      <span>Ink</span>
                    </button>
                    {annotateActive && onChangeInkColor && (
                      <div className="inline-flex items-center gap-1 px-1">
                        {PRESENTER_INK_COLORS.map((swatch) => (
                          <button
                            key={swatch.hex}
                            type="button"
                            onClick={() => onChangeInkColor(swatch.hex)}
                            title={swatch.label}
                            aria-label={swatch.label}
                            className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-transform ${
                              inkColor.toLowerCase() === swatch.hex
                                ? 'ring-2 ring-[#2563EB] dark:ring-[#60A5FA] ring-offset-1 dark:ring-offset-[#141822] scale-110'
                                : 'opacity-75 hover:opacity-100 hover:scale-110'
                            }`}
                            style={{ backgroundColor: swatch.hex }}
                          />
                        ))}
                      </div>
                    )}
                    {hasAnnotations && onClearAnnotations && (
                      <button
                        type="button"
                        onClick={onClearAnnotations}
                        title="Clear temporary ink annotations (C)"
                        aria-label="Clear temporary ink annotations"
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 cursor-pointer transition-colors shrink-0"
                      >
                        <Eraser className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {onExportPdfDeck && (
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={onExportPdfDeck}
                    title="Export presentation slides as PDF deck"
                    aria-label="Export PDF deck"
                    className={`h-7 px-2 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0 disabled:opacity-45 ${
                      exportingPdf
                        ? 'bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                        : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>{exportingPdf ? 'PDF…' : 'PDF'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  title={isFullscreen ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)'}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  aria-pressed={isFullscreen}
                  className={iconBtnCls}
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>

                {onEditCurrentSlide && (
                  <>
                    <div className="w-px h-4 bg-black/[0.09] dark:bg-white/[0.1] mx-0.5 shrink-0" />
                    <button
                      type="button"
                      onClick={onEditCurrentSlide}
                      title="Open this drawing on canvas to edit"
                      className="h-7 px-2 rounded-lg text-[11.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
                    >
                      <PenTool className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  </>
                )}
              </>
            )}

            {isCompactHud && (
              <button
                type="button"
                onClick={() => {
                  setFilmstripOpen(false);
                  setSpeedOpen(false);
                  setMoreOpen((v) => !v);
                }}
                title="Slideshow options"
                aria-label="Slideshow options"
                aria-expanded={moreOpen}
                className={`${iconBtnCls} ${moreOpen ? activeToggleCls : ''}`}
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
            )}

            <div className="w-px h-4 bg-black/[0.09] dark:bg-white/[0.1] mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={onExit}
              title="Exit display mode (Esc)"
              aria-label="Exit display mode"
              className="h-7 px-2 rounded-lg text-[11.5px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0 whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5 text-[#64748B]" />
              {!isTinyHud && <span>Exit</span>}
            </button>
          </div>
        </div>
      </div>
    </>
  );
});
