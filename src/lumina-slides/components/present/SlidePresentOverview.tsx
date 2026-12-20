import { X } from 'lucide-react';
import type { SlideDeckDocument } from '../../slideTypes';
import { SlideCanvas } from '../SlideCanvas';

interface SlidePresentOverviewProps {
  /** Active presentation deck being presented. */
  deck: SlideDeckDocument;
  /** Currently active zero-based slide index. */
  activeIndex: number;
  /** Callback invoked when the presenter picks a slide thumbnail to jump to. */
  onJumpToSlide: (index: number) => void;
  /** Closes the overview overlay without changing the active slide. */
  onClose: () => void;
}

/**
 * Full-screen visual grid overlay (toggled with `G`) allowing presenters
 * to scan all slides and jump directly to any slide during a presentation.
 */
export function SlidePresentOverview({
  deck,
  activeIndex,
  onJumpToSlide,
  onClose,
}: SlidePresentOverviewProps) {
  const total = deck.slides.length;

  return (
    <div
      className="fixed inset-0 z-[150] bg-[#06080D]/92 backdrop-blur-xl flex flex-col p-6 overflow-hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Header row with deck title, slide count, and close pill */}
      <div className="flex items-center justify-between max-w-6xl w-full mx-auto mb-5">
        <div>
          <h2 className="text-[16px] font-semibold text-white tracking-tight">{deck.title}</h2>
          <p className="text-[12px] text-white/50">{total} slides · Click any slide to jump</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Close</span>
        </button>
      </div>

      {/* Responsive thumbnail grid */}
      <div className="flex-1 overflow-y-auto island-scroll max-w-6xl w-full mx-auto">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 pb-6">
          {deck.slides.map((item, idx) => {
            const isCurrent = idx === activeIndex;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onJumpToSlide(idx)}
                className={`group text-left rounded-[12px] p-1.5 transition-all cursor-pointer ${
                  isCurrent
                    ? 'bg-white/12 ring-2 ring-sky-400 shadow-lg'
                    : 'bg-white/[0.04] hover:bg-white/[0.09]'
                }`}
              >
                <div className="relative rounded-[8px] overflow-hidden border border-white/10 pointer-events-none">
                  <SlideCanvas
                    slide={item}
                    deckTitle={deck.title}
                    deckAuthor={deck.author}
                    deckUpdatedAt={deck.updatedAt}
                    templateId={item.templateId ?? deck.templateId}
                    brand={deck.brand}
                    master={deck.master}
                    direction={deck.direction}
                    slideIndex={idx}
                    totalSlides={total}
                  />
                </div>
                <div className="mt-1.5 px-1 flex items-center gap-1.5">
                  <span className="text-[10.5px] font-mono tabular-nums text-white/45">
                    {idx + 1}
                  </span>
                  <span className="text-[11.5px] font-medium text-white/85 truncate">
                    {item.title}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
