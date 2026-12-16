import { memo } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';

interface DrawPresentationHudProps {
  slideIndex: number;
  slideCount: number;
  slideTitle: string;
  laserActive: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggleLaser: () => void;
  onExit: () => void;
}

export const DrawPresentationHud = memo(function DrawPresentationHud({
  slideIndex,
  slideCount,
  slideTitle,
  laserActive,
  onPrev,
  onNext,
  onToggleLaser,
  onExit,
}: DrawPresentationHudProps) {
  return (
    <div className="pointer-events-none absolute bottom-4 inset-x-0 z-30 flex justify-center px-4 select-none">
      <div
        role="region"
        aria-label="Presentation controls"
        className="pointer-events-auto flex items-center gap-1 px-2 py-1.5 rounded-2xl bg-white/92 dark:bg-[#141822]/92 border border-black/[0.09] dark:border-white/[0.11] shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22)] dark:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.72)] backdrop-blur-md opacity-45 hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200"
      >
        <button
          type="button"
          onClick={onPrev}
          disabled={slideIndex <= 0}
          title="Previous slide (Left Arrow)"
          aria-label="Previous slide"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#334155] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="px-2.5 flex items-center gap-2 min-w-[140px] max-w-[260px] justify-center">
          <span className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
            {slideTitle}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8] shrink-0">
            {slideIndex + 1} / {Math.max(1, slideCount)}
          </span>
        </div>

        <button
          type="button"
          onClick={onNext}
          disabled={slideIndex >= slideCount - 1}
          title="Next slide (Right Arrow / Space)"
          aria-label="Next slide"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#334155] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="w-px h-4 bg-black/[0.09] dark:bg-white/[0.1] mx-1" />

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
          <span>Laser</span>
        </button>

        <button
          type="button"
          onClick={onExit}
          title="Exit presentation (Esc)"
          aria-label="Exit presentation"
          className="h-7 px-2.5 rounded-lg text-[11.5px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] inline-flex items-center gap-1 cursor-pointer transition-colors"
        >
          <X className="w-3.5 h-3.5 text-[#64748B]" />
          <span>Exit</span>
        </button>
      </div>
    </div>
  );
});
