import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from 'lucide-react';
import { SLIDE_LAYOUT_OPTIONS, type SlideDeckDocument, type SlideLayoutId } from '../slideTypes';
import { SlideCanvas } from './SlideCanvas';

interface SlideThumbnailsRailProps {
  deck: SlideDeckDocument;
  activeIndex: number;
  onSelectSlide: (index: number) => void;
  onAddSlide: (layout: SlideLayoutId) => void;
  onDuplicateSlide: (index: number) => void;
  onDeleteSlide: (index: number) => void;
  onMoveSlide: (from: number, to: number) => void;
}

/**
 * Slim PowerPoint-style left slide rail with live 16:9 previews,
 * quiet numbering, and hover-only reorder/duplicate/delete actions.
 */
export function SlideThumbnailsRail({
  deck,
  activeIndex,
  onSelectSlide,
  onAddSlide,
  onDuplicateSlide,
  onDeleteSlide,
  onMoveSlide,
}: SlideThumbnailsRailProps) {
  const [showAddMenu, setShowAddMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showAddMenu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowAddMenu(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [showAddMenu]);

  return (
    <aside
      className="w-[192px] shrink-0 h-full flex flex-col border-r border-black/[0.06] dark:border-white/[0.07] bg-[#F7F9FC] dark:bg-[#12161F]"
      aria-label="Slides list"
    >
      <div className="h-10 px-3 flex items-center justify-between border-b border-black/[0.05] dark:border-white/[0.06]">
        <span className="text-[11.5px] font-medium text-[#525A69] dark:text-[#94A3B8] tabular-nums">
          Slides · {deck.slides.length}
        </span>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setShowAddMenu((v) => !v)}
            title="Add new slide"
            className="h-6 px-2 rounded-[6px] inline-flex items-center gap-1 text-[11px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>

          {showAddMenu && (
            <div className="absolute left-0 top-7 z-40 w-48 p-1 rounded-[10px] bg-white dark:bg-[#1B202C] border border-black/[0.09] dark:border-white/[0.11] shadow-xl">
              {SLIDE_LAYOUT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onAddSlide(opt.id);
                    setShowAddMenu(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-[7px] text-[11.5px] text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <div className="font-medium leading-tight">{opt.label}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-2">
        {deck.slides.map((slide, idx) => {
          const isActive = idx === activeIndex;
          return (
            <div
              key={slide.id}
              onClick={() => onSelectSlide(idx)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectSlide(idx);
                }
              }}
              className={`group relative rounded-[8px] p-1.5 transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#2563EB]/[0.08] dark:bg-[#3B82F6]/[0.15] ring-1.5 ring-[#2563EB] dark:ring-[#60A5FA]'
                  : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.04]'
              }`}
            >
              <div className="flex items-start gap-1.5">
                <span
                  className={`w-3.5 text-right text-[10px] font-medium tabular-nums pt-0.5 shrink-0 ${
                    isActive
                      ? 'text-[#2563EB] dark:text-[#60A5FA]'
                      : 'text-[#848D9C] dark:text-[#6E7787]'
                  }`}
                >
                  {idx + 1}
                </span>

                <div className="flex-1 min-w-0">
                  <div className="rounded-[5px] overflow-hidden border border-black/[0.08] dark:border-white/[0.09] pointer-events-none">
                    <SlideCanvas
                      slide={slide}
                      deckTitle={deck.title}
                      deckAuthor={deck.author}
                      deckUpdatedAt={deck.updatedAt}
                      templateId={deck.templateId}
                      slideIndex={idx}
                      totalSlides={deck.slides.length}
                    />
                  </div>
                </div>
              </div>

              {/* Hover-only micro controls */}
              <div
                className="absolute top-2 right-2 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity bg-white/90 dark:bg-[#171B26]/92 backdrop-blur-sm rounded-[6px] p-0.5 border border-black/[0.08] dark:border-white/[0.1] shadow-xs"
                onClick={(e) => e.stopPropagation()}
              >
                {idx > 0 && (
                  <button
                    type="button"
                    onClick={() => onMoveSlide(idx, idx - 1)}
                    title="Move up"
                    className="p-0.5 rounded text-[#525A69] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white cursor-pointer"
                  >
                    <ArrowUp className="w-2.5 h-2.5" />
                  </button>
                )}
                {idx < deck.slides.length - 1 && (
                  <button
                    type="button"
                    onClick={() => onMoveSlide(idx, idx + 1)}
                    title="Move down"
                    className="p-0.5 rounded text-[#525A69] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white cursor-pointer"
                  >
                    <ArrowDown className="w-2.5 h-2.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDuplicateSlide(idx)}
                  title="Duplicate slide"
                  className="p-0.5 rounded text-[#525A69] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white cursor-pointer"
                >
                  <Copy className="w-2.5 h-2.5" />
                </button>
                {deck.slides.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteSlide(idx)}
                    title="Delete slide"
                    className="p-0.5 rounded text-[#525A69] dark:text-[#94A3B8] hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
