import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { SlideDeckDocument } from '../slideTypes';
import { SlideCanvas } from './SlideCanvas';

interface SlidePresentModalProps {
  deck: SlideDeckDocument;
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  onClose: () => void;
}

/**
 * Distraction-free fullscreen slideshow presenter with keyboard navigation.
 */
export function SlidePresentModal({
  deck,
  activeIndex,
  onChangeIndex,
  onClose,
}: SlidePresentModalProps) {
  const total = deck.slides.length;
  const safeIdx = Math.max(0, Math.min(total - 1, activeIndex));
  const slide = deck.slides[safeIdx];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        onChangeIndex(Math.min(total - 1, safeIdx + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        onChangeIndex(Math.max(0, safeIdx - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [safeIdx, total, onChangeIndex, onClose]);

  if (!slide) return null;

  return (
    <div
      className="fixed inset-0 z-[140] bg-[#07090E] flex flex-col items-center justify-center p-6 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Presentation mode"
    >
      <div className="w-full max-w-[1280px] rounded-[12px] overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/10">
        <SlideCanvas
          slide={slide}
          deckTitle={deck.title}
          deckAuthor={deck.author}
          deckUpdatedAt={deck.updatedAt}
          templateId={deck.templateId}
          slideIndex={safeIdx}
          totalSlides={total}
        />
      </div>

      <div className="mt-5 flex items-center gap-3 text-white/80">
        <button
          type="button"
          disabled={safeIdx <= 0}
          onClick={() => onChangeIndex(Math.max(0, safeIdx - 1))}
          className="h-9 px-3 rounded-[8px] bg-white/10 hover:bg-white/15 disabled:opacity-30 inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Previous</span>
        </button>

        <span className="px-3 text-[12.5px] font-medium tabular-nums text-white/75">
          {safeIdx + 1} / {total}
        </span>

        <button
          type="button"
          disabled={safeIdx >= total - 1}
          onClick={() => onChangeIndex(Math.min(total - 1, safeIdx + 1))}
          className="h-9 px-3 rounded-[8px] bg-white/10 hover:bg-white/15 disabled:opacity-30 inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onClose}
          className="ml-4 h-9 px-3 rounded-[8px] bg-white/10 hover:bg-white/20 inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
          <span>Exit</span>
        </button>
      </div>
    </div>
  );
}
