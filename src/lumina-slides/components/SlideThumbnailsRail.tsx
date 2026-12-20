/**
 * SlideThumbnailsRail
 * Slim PowerPoint-style left slide rail with memoized 16:9 previews,
 * on-demand pointer drag-and-drop reordering, quiet chapter labels,
 * custom per-slide theme badges, and hover-only actions.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Bookmark, Copy, Palette, Plus, Trash2 } from 'lucide-react';
import {
  SLIDE_LAYOUT_OPTIONS,
  type SlideBrandKit,
  type SlideDeckDocument,
  type SlideItem,
  type SlideLayoutId,
  type SlideMasterTheme,
  type SlideTemplateId,
} from '../slideTypes';
import { SlideCanvas } from './SlideCanvas';

interface SlideThumbnailsRailProps {
  deck: SlideDeckDocument;
  activeIndex: number;
  onSelectSlide: (index: number) => void;
  onAddSlide: (layout: SlideLayoutId) => void;
  onDuplicateSlide: (index: number) => void;
  onDeleteSlide: (index: number) => void;
  onMoveSlide: (from: number, to: number) => void;
  onUpdateSlideSection?: (index: number, section: string | undefined) => void;
}

interface SlideThumbnailPreviewProps {
  slide: SlideItem;
  deckTitle: string;
  deckAuthor?: string;
  deckUpdatedAt?: string;
  templateId: SlideTemplateId;
  brand?: SlideBrandKit;
  master?: SlideMasterTheme;
  direction?: 'ltr' | 'rtl';
  slideIndex: number;
  totalSlides: number;
}

const SlideThumbnailPreview = memo(function SlideThumbnailPreview({
  slide,
  deckTitle,
  deckAuthor,
  deckUpdatedAt,
  templateId,
  brand,
  master,
  direction,
  slideIndex,
  totalSlides,
}: SlideThumbnailPreviewProps) {
  return (
    <SlideCanvas
      slide={slide}
      deckTitle={deckTitle}
      deckAuthor={deckAuthor}
      deckUpdatedAt={deckUpdatedAt}
      templateId={templateId}
      brand={brand}
      master={master}
      direction={direction}
      slideIndex={slideIndex}
      totalSlides={totalSlides}
    />
  );
});

const DRAG_THRESHOLD_PX = 5;

export function SlideThumbnailsRail({
  deck,
  activeIndex,
  onSelectSlide,
  onAddSlide,
  onDuplicateSlide,
  onDeleteSlide,
  onMoveSlide,
  onUpdateSlideSection,
}: SlideThumbnailsRailProps) {
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [isPointerTracking, setIsPointerTracking] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [editingSectionIdx, setEditingSectionIdx] = useState<number | null>(null);
  const [sectionDraft, setSectionDraft] = useState('');

  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
  const pointerStateRef = useRef<{
    pointerId: number;
    fromIndex: number;
    startY: number;
    dragging: boolean;
    targetIndex: number;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const latestRef = useRef({ slideCount: deck.slides.length, onMoveSlide });
  latestRef.current = { slideCount: deck.slides.length, onMoveSlide };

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

  // Attach window pointer listeners ONLY while a pointer down/drag gesture is active
  useEffect(() => {
    if (!isPointerTracking) return;

    const computeDropIndex = (clientY: number, fromIndex: number): number => {
      const slideCount = latestRef.current.slideCount;
      const nodes = itemRefs.current;
      let target = fromIndex;
      for (let i = 0; i < slideCount; i += 1) {
        const el = nodes[i];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if (clientY >= rect.top && clientY <= rect.bottom) {
          if (i > fromIndex) return clientY >= midY ? i : Math.max(fromIndex, i - 1);
          if (i < fromIndex) return clientY <= midY ? i : Math.min(fromIndex, i + 1);
          return fromIndex;
        }
        if (clientY < rect.top) {
          target = i === 0 ? 0 : Math.max(0, i - (i > fromIndex ? 1 : 0));
          return target;
        }
        target = i;
      }
      return Math.max(0, Math.min(slideCount - 1, target));
    };

    const endPointerDrag = (commit: boolean) => {
      const state = pointerStateRef.current;
      pointerStateRef.current = null;
      setIsPointerTracking(false);
      if (state?.dragging) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
        if (commit && state.targetIndex !== state.fromIndex) {
          latestRef.current.onMoveSlide(state.fromIndex, state.targetIndex);
        }
      }
      setDragIndex(null);
      setDropTargetIndex(null);
      setDragOffsetY(0);
    };

    const onMove = (e: PointerEvent) => {
      const state = pointerStateRef.current;
      if (!state || e.pointerId !== state.pointerId) return;

      const deltaY = e.clientY - state.startY;
      if (!state.dragging) {
        if (Math.abs(deltaY) < DRAG_THRESHOLD_PX) return;
        state.dragging = true;
        setDragIndex(state.fromIndex);
      }

      e.preventDefault();
      setDragOffsetY(deltaY);

      const rail = listRef.current;
      if (rail) {
        const railRect = rail.getBoundingClientRect();
        if (e.clientY < railRect.top + 36) {
          rail.scrollTop -= 10;
        } else if (e.clientY > railRect.bottom - 36) {
          rail.scrollTop += 10;
        }
      }

      const nextTarget = computeDropIndex(e.clientY, state.fromIndex);
      if (nextTarget !== state.targetIndex) {
        state.targetIndex = nextTarget;
        setDropTargetIndex(nextTarget);
      }
    };

    const onUp = (e: PointerEvent) => {
      const state = pointerStateRef.current;
      if (!state || e.pointerId !== state.pointerId) return;
      endPointerDrag(true);
    };

    const onCancel = (e: PointerEvent) => {
      const state = pointerStateRef.current;
      if (!state || e.pointerId !== state.pointerId) return;
      endPointerDrag(false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [isPointerTracking]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>, idx: number) => {
    if (e.button !== 0 || deck.slides.length < 2) return;
    if ((e.target as HTMLElement).closest('button, input')) return;
    pointerStateRef.current = {
      pointerId: e.pointerId,
      fromIndex: idx,
      startY: e.clientY,
      dragging: false,
      targetIndex: idx,
    };
    setIsPointerTracking(true);
  };

  const commitSection = (idx: number) => {
    const clean = sectionDraft.trim();
    onUpdateSlideSection?.(idx, clean || undefined);
    setEditingSectionIdx(null);
    setSectionDraft('');
  };

  return (
    <aside
      className="w-[192px] shrink-0 h-full flex flex-col border-r border-black/[0.06] dark:border-white/[0.07] bg-[#F7F9FC] dark:bg-[#12161F] select-none"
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

      <div ref={listRef} className="flex-1 overflow-y-auto island-scroll px-2 py-2.5 space-y-2">
        {deck.slides.map((slide, idx) => {
          const isActive = idx === activeIndex;
          const isDragging = dragIndex === idx;
          const isDropBefore = dropTargetIndex === idx && dragIndex !== null && dragIndex > idx;
          const isDropAfter = dropTargetIndex === idx && dragIndex !== null && dragIndex < idx;
          const isEditingSection = editingSectionIdx === idx;
          const hasCustomTheme = Boolean(slide.templateId && slide.templateId !== deck.templateId);

          return (
            <div key={slide.id} className="space-y-1">
              {isEditingSection ? (
                <input
                  type="text"
                  autoFocus
                  value={sectionDraft}
                  placeholder="Chapter name…"
                  onChange={(e) => setSectionDraft(e.target.value)}
                  onBlur={() => commitSection(idx)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitSection(idx);
                    if (e.key === 'Escape') {
                      setEditingSectionIdx(null);
                      setSectionDraft('');
                    }
                  }}
                  className="w-full h-6 px-2 rounded-[6px] text-[10.5px] font-medium bg-white dark:bg-[#1A1F2B] border border-[#2563EB] text-[#181B20] dark:text-white focus:outline-none"
                />
              ) : slide.section ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSectionIdx(idx);
                    setSectionDraft(slide.section ?? '');
                  }}
                  title="Edit chapter label (clear to remove)"
                  className="w-full text-left px-1.5 pt-1 text-[10px] font-semibold tracking-wide text-[#64748B] dark:text-[#8E95A5] hover:text-[#2563EB] dark:hover:text-[#60A5FA] truncate cursor-pointer"
                >
                  {slide.section}
                </button>
              ) : null}

              <div className="relative">
                {isDropBefore && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-1.5 left-1 right-1 h-[2.5px] rounded-full bg-[#2563EB] dark:bg-[#60A5FA] z-20 shadow-[0_0_6px_rgba(37,99,235,0.5)]"
                  />
                )}

                <div
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  onPointerDown={(e) => handlePointerDown(e, idx)}
                  onClick={() => {
                    if (suppressClickRef.current) return;
                    onSelectSlide(idx);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectSlide(idx);
                    }
                  }}
                  style={
                    isDragging
                      ? { transform: `translateY(${dragOffsetY}px) scale(1.03)` }
                      : undefined
                  }
                  className={`group relative rounded-[8px] p-1.5 touch-none ${
                    isDragging
                      ? 'z-30 opacity-90 shadow-xl ring-2 ring-[#2563EB] bg-white dark:bg-[#171B26] cursor-grabbing'
                      : isActive
                        ? 'transition-colors bg-[#2563EB]/[0.08] dark:bg-[#3B82F6]/[0.15] ring-1.5 ring-[#2563EB] dark:ring-[#60A5FA] cursor-pointer'
                        : 'transition-colors hover:bg-black/[0.035] dark:hover:bg-white/[0.04] cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-1.5">
                    <div className="w-3.5 flex flex-col items-end gap-1 pt-0.5 shrink-0">
                      <span
                        className={`text-[10px] font-medium tabular-nums leading-none ${
                          isActive
                            ? 'text-[#2563EB] dark:text-[#60A5FA]'
                            : 'text-[#848D9C] dark:text-[#6E7787]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      {hasCustomTheme && (
                        <span
                          title="Custom slide theme"
                          className="text-indigo-500 dark:text-indigo-400"
                        >
                          <Palette className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="rounded-[5px] overflow-hidden border border-black/[0.08] dark:border-white/[0.09] pointer-events-none">
                        <SlideThumbnailPreview
                          slide={slide}
                          deckTitle={deck.title}
                          deckAuthor={deck.author}
                          deckUpdatedAt={deck.updatedAt}
                          templateId={slide.templateId ?? deck.templateId}
                          brand={deck.brand}
                          master={deck.master}
                          direction={deck.direction}
                          slideIndex={idx}
                          totalSlides={deck.slides.length}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Hover-only micro controls */}
                  {!isDragging && (
                    <div
                      className="absolute top-2 right-2 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity bg-white/92 dark:bg-[#171B26]/92 backdrop-blur-sm rounded-[6px] p-0.5 border border-black/[0.08] dark:border-white/[0.1] shadow-xs"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {onUpdateSlideSection && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSectionIdx(idx);
                            setSectionDraft(slide.section ?? '');
                          }}
                          title={slide.section ? 'Edit chapter section' : 'Add chapter section'}
                          className="p-0.5 rounded text-[#525A69] dark:text-[#94A3B8] hover:text-[#2563EB] dark:hover:text-[#60A5FA] cursor-pointer"
                        >
                          <Bookmark className="w-2.5 h-2.5" />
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
                  )}
                </div>

                {isDropAfter && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-1.5 left-1 right-1 h-[2.5px] rounded-full bg-[#2563EB] dark:bg-[#60A5FA] z-20 shadow-[0_0_6px_rgba(37,99,235,0.5)]"
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
