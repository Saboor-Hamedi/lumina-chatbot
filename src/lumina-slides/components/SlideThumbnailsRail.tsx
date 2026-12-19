import { useState } from 'react';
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
 * Left PowerPoint-style slide strip with live 16:9 mini previews,
 * slide numbering, reorder/duplicate/delete actions, and layout picker.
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

  return (
    <aside
      className="w-[232px] shrink-0 h-full flex flex-col border-r border-black/[0.07] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-[#141821]"
      aria-label="Slides list"
    >
      <div className="px-3.5 py-2.5 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.07]">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#181B20] dark:text-[#ECEFF4]">
          <span>Slides</span>
          <span className="text-[#64748B] dark:text-[#8E95A5] font-normal tabular-nums">
            · {deck.slides.length}
          </span>
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowAddMenu((v) => !v)}
            className="h-7 px-2.5 rounded-[7px] inline-flex items-center gap-1 text-[11.5px] font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>

          {showAddMenu && (
            <div className="absolute right-0 top-8 z-40 w-48 p-1 rounded-[10px] bg-white dark:bg-[#1B202C] border border-black/[0.09] dark:border-white/[0.11] shadow-xl">
              <div className="px-2 py-1 text-[10.5px] font-medium text-[#64748B] dark:text-[#8E95A5]">
                Choose slide layout
              </div>
              {SLIDE_LAYOUT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onAddSlide(opt.id);
                    setShowAddMenu(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-[7px] text-[12px] text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <div className="font-medium leading-tight">{opt.label}</div>
                  <div className="text-[10.5px] text-[#64748B] dark:text-[#8E95A5] truncate">
                    {opt.description}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-2.5">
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
              className={`group relative rounded-[10px] p-1.5 transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#2563EB]/[0.09] dark:bg-[#3B82F6]/[0.16] ring-1.5 ring-[#2563EB] dark:ring-[#60A5FA]'
                  : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.04]'
              }`}
            >
              <div className="flex items-start gap-2">
                <span
                  className={`w-4 text-right text-[10.5px] font-semibold tabular-nums pt-0.5 shrink-0 ${
                    isActive
                      ? 'text-[#2563EB] dark:text-[#60A5FA]'
                      : 'text-[#64748B] dark:text-[#7E8696]'
                  }`}
                >
                  {idx + 1}
                </span>

                <div className="flex-1 min-w-0">
                  <div className="rounded-[6px] overflow-hidden border border-black/[0.09] dark:border-white/[0.1] shadow-xs pointer-events-none">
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
                  <div className="mt-1 flex items-center justify-between gap-1">
                    <span className="text-[10.5px] text-[#475569] dark:text-[#94A3B8] truncate">
                      {slide.title}
                    </span>
                    <div
                      className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => onMoveSlide(idx, idx - 1)}
                          title="Move slide up"
                          className="p-0.5 rounded text-[#64748B] hover:text-[#181B20] dark:hover:text-white cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                      )}
                      {idx < deck.slides.length - 1 && (
                        <button
                          type="button"
                          onClick={() => onMoveSlide(idx, idx + 1)}
                          title="Move slide down"
                          className="p-0.5 rounded text-[#64748B] hover:text-[#181B20] dark:hover:text-white cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDuplicateSlide(idx)}
                        title="Duplicate slide"
                        className="p-0.5 rounded text-[#64748B] hover:text-[#181B20] dark:hover:text-white cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      {deck.slides.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteSlide(idx)}
                          title="Delete slide"
                          className="p-0.5 rounded text-[#64748B] hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
