/**
 * TemplateGalleryDropdown
 * Compact single-icon gallery trigger + clean portal popover for Lumina Slides templates.
 * Matches Lumina's custom dropdown language (`lumina-select-menu lumina-popover`),
 * pins the user's own Default template at index 0, and supports keyboard grid navigation
 * with zero viewport jumps.
 */

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';
import type {
  SlideTemplateCategory,
  SlideTemplateId,
  SlideTemplateSpec,
} from '../slideTypes';
import { TemplateThumbnailPreview } from './TemplateThumbnailPreview';

export interface UserDefaultTemplateInfo {
  label: string;
  subtitle: string;
  spec: SlideTemplateSpec;
  isImportedOriginal: boolean;
}

export interface TemplateGalleryDropdownProps {
  defaultTemplate: UserDefaultTemplateInfo;
  templates: SlideTemplateSpec[];
  activeTemplateId: SlideTemplateId | 'user-default';
  isUsingDefault: boolean;
  applyScope: 'slide' | 'deck';
  slideNumber: number;
  onSelectDefault: () => void;
  onSelectTemplate: (templateId: SlideTemplateId) => void;
}

type FilterCategory = 'All' | SlideTemplateCategory;

const CATEGORIES: FilterCategory[] = [
  'All',
  'Executive',
  'Minimal',
  'Editorial',
  'Tech',
  'Creative',
];

const GRID_COLS = 3;

interface FlatMenuOption {
  key: string;
  isDefault: boolean;
  templateId?: SlideTemplateId;
  name: string;
  spec: SlideTemplateSpec;
  active: boolean;
}

export function TemplateGalleryDropdown({
  defaultTemplate,
  templates,
  activeTemplateId,
  isUsingDefault,
  applyScope,
  slideNumber,
  onSelectDefault,
  onSelectTemplate,
}: TemplateGalleryDropdownProps) {
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [isOpen, setIsOpen] = useState(false);
  const [category, setCategory] = useState<FilterCategory>('All');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    maxHeight: number;
  } | null>(null);

  const activeTemplateName = useMemo(() => {
    if (isUsingDefault) return defaultTemplate.label;
    const found = templates.find((t) => t.id === activeTemplateId);
    return found?.name ?? defaultTemplate.spec.name;
  }, [activeTemplateId, defaultTemplate.label, defaultTemplate.spec.name, isUsingDefault, templates]);

  const options = useMemo<FlatMenuOption[]>(() => {
    const list: FlatMenuOption[] = [
      {
        key: 'user-default',
        isDefault: true,
        name: 'Default',
        spec: defaultTemplate.spec,
        active: isUsingDefault,
      },
    ];

    for (const tpl of templates) {
      if (category !== 'All' && tpl.category !== category) continue;
      if (!defaultTemplate.isImportedOriginal && tpl.id === defaultTemplate.spec.id) continue;
      list.push({
        key: tpl.id,
        isDefault: false,
        templateId: tpl.id,
        name: tpl.name,
        spec: tpl,
        active: !isUsingDefault && activeTemplateId === tpl.id,
      });
    }

    return list;
  }, [activeTemplateId, category, defaultTemplate, isUsingDefault, templates]);

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuWidth = Math.min(468, window.innerWidth - 24);
    const viewportPad = 12;
    // Right-align to the icon trigger when near right edge, otherwise keep comfortably on screen
    const idealLeft = rect.right - menuWidth;
    const left = Math.max(
      viewportPad,
      Math.min(window.innerWidth - menuWidth - viewportPad, idealLeft)
    );
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const desiredHeight = 460;

    if (spaceBelow >= 260 || spaceBelow >= spaceAbove) {
      setMenuPos({
        top: Math.round(rect.bottom + 6),
        left: Math.round(left),
        maxHeight: Math.min(desiredHeight, Math.max(220, spaceBelow)),
      });
    } else {
      const h = Math.min(desiredHeight, Math.max(220, spaceAbove));
      setMenuPos({
        top: Math.round(Math.max(viewportPad, rect.top - h - 6)),
        left: Math.round(left),
        maxHeight: h,
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    return () => {
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
    };
  }, [isOpen, updateMenuPosition]);

  // Keep highlighted card scrolled into view inside the listbox only (no page scrollIntoView)
  useEffect(() => {
    if (!isOpen) return;
    const container = listboxRef.current;
    const item = optionRefs.current[highlightedIndex];
    if (!container || !item) return;
    const itemTop = item.offsetTop;
    const itemBottom = itemTop + item.offsetHeight;
    if (itemTop < container.scrollTop + 4) {
      container.scrollTop = Math.max(0, itemTop - 4);
    } else if (itemBottom > container.scrollTop + container.clientHeight - 4) {
      container.scrollTop = itemBottom - container.clientHeight + 4;
    }
  }, [highlightedIndex, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const raf = window.requestAnimationFrame(() => {
      listboxRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setIsOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [isOpen]);

  const openMenuAt = useCallback(
    (initialIndex?: number) => {
      setCategory('All');
      const activeIdx = options.findIndex((o) => o.active);
      setHighlightedIndex(
        typeof initialIndex === 'number'
          ? Math.max(0, Math.min(options.length - 1, initialIndex))
          : activeIdx >= 0
            ? activeIdx
            : 0
      );
      setIsOpen(true);
    },
    [options]
  );

  const closeAndReturnFocus = useCallback(() => {
    setIsOpen(false);
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus({ preventScroll: true });
    });
  }, []);

  // Keep gallery open on template selection so users can live-preview multiple templates side by side.
  const commitOption = useCallback(
    (opt: FlatMenuOption) => {
      if (opt.isDefault) {
        onSelectDefault();
      } else if (opt.templateId) {
        onSelectTemplate(opt.templateId);
      }
    },
    [onSelectDefault, onSelectTemplate]
  );

  const handleTriggerKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      if (isOpen) closeAndReturnFocus();
      else openMenuAt();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      openMenuAt(options.length - 1);
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      closeAndReturnFocus();
    }
  };

  const handleMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const count = options.length;
    if (count === 0) return;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      setHighlightedIndex((prev) => Math.min(count - 1, prev + 1));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      setHighlightedIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      setHighlightedIndex((prev) => Math.min(count - 1, prev + GRID_COLS));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      setHighlightedIndex((prev) => Math.max(0, prev - GRID_COLS));
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      setHighlightedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      setHighlightedIndex(count - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      const current = options[highlightedIndex];
      if (current) commitOption(current);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeAndReturnFocus();
    } else if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  const activeOptionId =
    options[highlightedIndex] ? `${listboxId}-opt-${options[highlightedIndex].key}` : undefined;

  return (
    <>
      {/* Single clean icon-only dropdown button matching template card height */}
      <button
        ref={triggerRef}
        type="button"
        aria-label="Browse all templates"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        title={`All templates (${activeTemplateName})`}
        onClick={() => (isOpen ? setIsOpen(false) : openMenuAt())}
        onKeyDown={handleTriggerKeyDown}
        className={`shrink-0 h-[54px] w-7 rounded-[8px] border inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
          isOpen
            ? 'border-[#2563EB] dark:border-[#60A5FA] bg-white dark:bg-[#1E222D] text-[#2563EB] dark:text-[#60A5FA]'
            : 'border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-[#1A2030] text-[#525A69] dark:text-[#9CA3B4] hover:border-black/[0.15] dark:hover:border-white/[0.18] hover:text-[#181B20] dark:hover:text-white'
        }`}
      >
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              top: menuPos.top,
              left: menuPos.left,
              width: Math.min(468, window.innerWidth - 24),
              zIndex: 9999,
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed lumina-select-menu lumina-popover rounded-[14px] overflow-hidden flex flex-col shadow-2xl"
          >
            {/* Clean header with category filter pills + scope indicator + explicit close */}
            <div className="px-3 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Filter templates"
                className="flex items-center gap-1 overflow-x-auto"
              >
                {CATEGORIES.map((cat) => {
                  const selected = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => {
                        setCategory(cat);
                        setHighlightedIndex(0);
                        listboxRef.current?.focus({ preventScroll: true });
                      }}
                      className={`px-2.5 py-1 rounded-[7px] text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#2563EB]/[0.12] dark:bg-[#3B82F6]/[0.22] text-[#1D4ED8] dark:text-[#93C5FD] font-semibold'
                          : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-2 py-0.5 rounded-full bg-black/[0.045] dark:bg-white/[0.07] text-[10.5px] font-medium text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap tabular-nums">
                  {applyScope === 'slide' ? `Slide ${slideNumber}` : 'All slides'}
                </span>
                <button
                  type="button"
                  aria-label="Close templates gallery"
                  title="Close (Esc)"
                  onClick={closeAndReturnFocus}
                  className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#64748B] dark:text-[#94A3B8] hover:bg-black/[0.06] dark:hover:bg-white/[0.09] hover:text-[#0F172A] dark:hover:text-white cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Spacious 3-column visual thumbnail grid */}
            <div
              ref={listboxRef}
              id={listboxId}
              role="listbox"
              tabIndex={-1}
              aria-label="Presentation templates"
              aria-activedescendant={activeOptionId}
              onKeyDown={handleMenuKeyDown}
              style={{ maxHeight: Math.max(200, menuPos.maxHeight - 52) }}
              className="overflow-y-auto p-3 grid grid-cols-3 gap-2.5 focus:outline-none"
            >
              {options.map((opt, idx) => {
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={opt.key}
                    id={`${listboxId}-opt-${opt.key}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={opt.active}
                    title={opt.isDefault ? `${defaultTemplate.label} — ${defaultTemplate.subtitle}` : opt.name}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => commitOption(opt)}
                    className={`relative flex flex-col items-center gap-1.5 p-2 rounded-[11px] border transition-all cursor-pointer text-center ${
                      opt.active
                        ? 'border-[#2563EB] dark:border-[#60A5FA] bg-[#2563EB]/[0.07] dark:bg-[#60A5FA]/[0.14] shadow-xs'
                        : isHighlighted
                          ? 'border-black/[0.14] dark:border-white/[0.16] bg-black/[0.035] dark:bg-white/[0.06]'
                          : opt.isDefault
                            ? 'border-dashed border-black/[0.18] dark:border-white/[0.2] hover:border-[#2563EB]/55'
                            : 'border-black/[0.07] dark:border-white/[0.08] hover:border-black/[0.16] dark:hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="relative w-full flex justify-center">
                      <TemplateThumbnailPreview tpl={opt.spec} size="menu" active={opt.active} />
                      {opt.active && (
                        <span className="absolute -top-1 -right-0.5 w-4.5 h-4.5 rounded-full bg-[#2563EB] dark:bg-[#60A5FA] text-white dark:text-[#0F172A] flex items-center justify-center shadow-xs">
                          <Check className="w-2.5 h-2.5" strokeWidth={3} />
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-[11.5px] leading-tight w-full truncate ${
                        opt.active
                          ? 'font-semibold text-[#1D4ED8] dark:text-[#93C5FD]'
                          : 'font-medium text-[#374151] dark:text-[#CBD5E1]'
                      }`}
                    >
                      {opt.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
