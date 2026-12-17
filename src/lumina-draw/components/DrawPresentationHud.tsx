import { memo, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Grid,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Pause,
  PenTool,
  Play,
  Sparkles,
  X,
} from 'lucide-react';

export interface PresentationSlideMeta {
  id: string;
  title: string;
}

interface DrawPresentationHudProps {
  projectTitle?: string;
  slides: PresentationSlideMeta[];
  slideIndex: number;
  overviewMode: boolean;
  autoPlay: boolean;
  showGrid: boolean;
  isFullscreen: boolean;
  laserActive: boolean;
  onPrev: () => void;
  onNext: () => void;
  onSelectSlide: (index: number) => void;
  onToggleOverview?: () => void;
  onToggleAutoPlay: () => void;
  onToggleGrid: () => void;
  onToggleFullscreen: () => void;
  onToggleLaser: () => void;
  onEditCurrentSlide?: () => void;
  onExit: () => void;
}

export const DrawPresentationHud = memo(function DrawPresentationHud({
  projectTitle,
  slides,
  slideIndex,
  overviewMode,
  autoPlay,
  showGrid,
  isFullscreen,
  laserActive,
  onPrev,
  onNext,
  onSelectSlide,
  onToggleOverview,
  onToggleAutoPlay,
  onToggleGrid,
  onToggleFullscreen,
  onToggleLaser,
  onEditCurrentSlide,
  onExit,
}: DrawPresentationHudProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const hudRef = useRef<HTMLDivElement>(null);

  const slideCount = Math.max(1, slides.length);
  const activeSlide = slides[slideIndex] ?? slides[0];
  const slideTitle = overviewMode
    ? 'Board Overview'
    : activeSlide?.title ?? 'Display';

  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (hudRef.current && !hudRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [pickerOpen]);

  const iconBtnCls =
    'w-7 h-7 rounded-lg flex items-center justify-center text-[#334155] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors';

  const activeToggleCls =
    'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]';

  const progressPct =
    slideCount > 1 ? Math.round(((slideIndex + 1) / slideCount) * 100) : 100;

  return (
    <>
      {/* Subtle 2px top progress bar during multi-drawing display */}
      {slideCount > 1 && !overviewMode && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 z-30 h-[2px] bg-black/[0.05] dark:bg-white/[0.06]"
        >
          <div
            className="h-full bg-[#2563EB] dark:bg-[#60A5FA] transition-[width] duration-300 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {/* Subtle hover edge chevrons for effortless click-to-slide */}
      {slideCount > 1 && !overviewMode && (
        <>
          <div className="pointer-events-none absolute inset-y-16 left-3 z-20 flex items-center">
            <button
              type="button"
              onClick={onPrev}
              disabled={slideIndex <= 0}
              aria-label="Previous drawing"
              title="Previous (Left Arrow)"
              className="pointer-events-auto w-10 h-10 rounded-full bg-white/88 dark:bg-[#141822]/88 border border-black/[0.08] dark:border-white/[0.1] shadow-md backdrop-blur-md flex items-center justify-center text-[#334155] dark:text-[#CBD5E1] opacity-0 hover:opacity-100 focus-visible:opacity-100 disabled:pointer-events-none disabled:opacity-0 cursor-pointer transition-opacity duration-200"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          </div>
          <div className="pointer-events-none absolute inset-y-16 right-3 z-20 flex items-center">
            <button
              type="button"
              onClick={onNext}
              disabled={slideIndex >= slideCount - 1}
              aria-label="Next drawing"
              title="Next (Right Arrow / Space)"
              className="pointer-events-auto w-10 h-10 rounded-full bg-white/88 dark:bg-[#141822]/88 border border-black/[0.08] dark:border-white/[0.1] shadow-md backdrop-blur-md flex items-center justify-center text-[#334155] dark:text-[#CBD5E1] opacity-0 hover:opacity-100 focus-visible:opacity-100 disabled:pointer-events-none disabled:opacity-0 cursor-pointer transition-opacity duration-200"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </>
      )}

      <div className="pointer-events-none absolute bottom-4 inset-x-0 z-30 flex justify-center px-4 select-none">
      <div
        ref={hudRef}
        role="region"
        aria-label="Display presentation controls"
        className={`pointer-events-auto relative flex items-center gap-1 px-2 py-1.5 rounded-2xl bg-white/94 dark:bg-[#141822]/94 border border-black/[0.09] dark:border-white/[0.11] shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22)] dark:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.72)] backdrop-blur-md transition-opacity duration-200 ${
          pickerOpen ? 'opacity-100' : 'opacity-55 hover:opacity-100 focus-within:opacity-100'
        }`}
      >
        {/* Slide Picker Popover */}
        {pickerOpen && slides.length > 0 && (
          <div className="absolute left-2 bottom-12 w-72 max-h-64 overflow-y-auto rounded-xl bg-white/98 dark:bg-[#161923]/98 border border-black/[0.09] dark:border-white/[0.11] shadow-[0_16px_40px_-10px_rgba(15,23,42,0.28)] dark:shadow-[0_20px_48px_-10px_rgba(0,0,0,0.75)] backdrop-blur-md p-1.5 space-y-0.5 z-40">
            <div className="px-2 py-1 flex items-center justify-between text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">
              <span className="truncate">
                {projectTitle ? `${projectTitle} (${slides.length})` : `Slides (${slides.length})`}
              </span>
              <span className="font-mono text-[10px] shrink-0">Keys 1–9</span>
            </div>
            {slides.map((slide, idx) => {
              const isCurrent = !overviewMode && idx === slideIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => {
                    onSelectSlide(idx);
                    setPickerOpen(false);
                  }}
                  className={`w-full px-2 py-1.5 rounded-lg flex items-center gap-2 text-left text-xs cursor-pointer transition-colors ${
                    isCurrent
                      ? 'bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#60A5FA]/15 dark:text-[#60A5FA] font-medium'
                      : 'text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="w-5 text-[10.5px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8] shrink-0">
                    {idx + 1}
                  </span>
                  <span className="flex-1 truncate">{slide.title}</span>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={onPrev}
          disabled={slideCount <= 1 || (!overviewMode && slideIndex <= 0)}
          title="Previous drawing (Left Arrow)"
          aria-label="Previous drawing"
          className={iconBtnCls}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            if (slides.length > 0) setPickerOpen((v) => !v);
          }}
          title="Jump to slide"
          aria-expanded={pickerOpen}
          className="h-7 px-2.5 rounded-lg flex items-center gap-1.5 min-w-[140px] max-w-[300px] justify-center hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
        >
          {projectTitle && (
            <>
              <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate max-w-[110px]">
                {projectTitle}
              </span>
              <span className="text-[#94A3B8]/50">·</span>
            </>
          )}
          <span className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
            {slideTitle}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8] shrink-0">
            {overviewMode ? `${slideCount}` : `${slideIndex + 1} / ${slideCount}`}
          </span>
          {slides.length > 1 && (
            <ChevronUp
              className={`w-3 h-3 text-[#64748B] shrink-0 transition-transform duration-150 ${
                pickerOpen ? 'rotate-180 text-[#2563EB] dark:text-[#60A5FA]' : ''
              }`}
            />
          )}
        </button>

        <button
          type="button"
          onClick={onNext}
          disabled={slideCount <= 1 || (!overviewMode && slideIndex >= slideCount - 1)}
          title="Next drawing (Right Arrow / Space)"
          aria-label="Next drawing"
          className={iconBtnCls}
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="w-px h-4 bg-black/[0.09] dark:bg-white/[0.1] mx-0.5" />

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

        {slideCount > 1 && (
          <button
            type="button"
            onClick={onToggleAutoPlay}
            title={autoPlay ? 'Pause slideshow' : 'Auto-play slides (5s interval)'}
            aria-label={autoPlay ? 'Pause slideshow' : 'Start slideshow'}
            aria-pressed={autoPlay}
            className={`${iconBtnCls} ${autoPlay ? activeToggleCls : ''}`}
          >
            {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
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
          className={`h-7 px-2 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            laserActive
              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
              : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Laser</span>
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)'}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          aria-pressed={isFullscreen}
          className={iconBtnCls}
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>

        {onEditCurrentSlide && (
          <>
            <div className="w-px h-4 bg-black/[0.09] dark:bg-white/[0.1] mx-0.5" />
            <button
              type="button"
              onClick={onEditCurrentSlide}
              title="Open this drawing on canvas to edit"
              className="h-7 px-2 rounded-lg text-[11.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <PenTool className="w-3 h-3" />
              <span>Edit</span>
            </button>
          </>
        )}

        <div className="w-px h-4 bg-black/[0.09] dark:bg-white/[0.1] mx-0.5" />

        <button
          type="button"
          onClick={onExit}
          title="Exit display mode (Esc)"
          aria-label="Exit display mode"
          className="h-7 px-2.5 rounded-lg text-[11.5px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] inline-flex items-center gap-1 cursor-pointer transition-colors"
        >
          <X className="w-3.5 h-3.5 text-[#64748B]" />
          <span>Exit</span>
        </button>
      </div>
    </div>
    </>
  );
});
