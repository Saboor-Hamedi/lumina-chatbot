/**
 * TemplateGalleryDropdown
 * Portal-rendered, keyboard-accessible dropdown selector for Lumina Slides templates.
 * Always pins the user's own Default template at index 0, supports category filtering,
 * renders miniature previews, and handles ArrowUp/ArrowDown/Home/End/Enter/Space/Escape
 * with zero viewport jumps (uses inner scrollTop clamping only).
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
import { Check, ChevronDown, RotateCcw } from 'lucide-react';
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

interface FlatMenuOption {
  key: string;
  isDefault: boolean;
  templateId?: SlideTemplateId;
  name: string;
  subtitle: string;
  categoryLabel: string;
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
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);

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
        name: defaultTemplate.label,
        subtitle: defaultTemplate.subtitle,
        categoryLabel: defaultTemplate.isImportedOriginal ? 'Original' : 'Your Default',
        spec: defaultTemplate.spec,
        active: isUsingDefault,
      },
    ];

    for (const tpl of templates) {
      if (category !== 'All' && tpl.category !== category) continue;
      // Avoid duplicating the native default template right below slot 0
      if (!defaultTemplate.isImportedOriginal && tpl.id === defaultTemplate.spec.id) continue;
      list.push({
        key: tpl.id,
        isDefault: false,
        templateId: tpl.id,
        name: tpl.name,
        subtitle: tpl.tagline,
        categoryLabel: tpl.category,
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
    const menuWidth = 344;
    const viewportPad = 12;
    const left = Math.max(
      viewportPad,
      Math.min(window.innerWidth - menuWidth - viewportPad, rect.left)
    );
    const spaceBelow = window.innerHeight - rect.bottom - 14;
    const spaceAbove = rect.top - 14;
    const desiredHeight = 380;

    if (spaceBelow >= 240 || spaceBelow >= spaceAbove) {
      setMenuPos({
        top: rect.bottom + 6,
        left,
        maxHeight: Math.min(desiredHeight, Math.max(200, spaceBelow)),
      });
    } else {
      const h = Math.min(desiredHeight, Math.max(200, spaceAbove));
      setMenuPos({
        top: Math.max(viewportPad, rect.top - h - 6),
        left,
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

  // Keep highlighted option scrolled into view inside the listbox only (no page scrollIntoView)
  useEffect(() => {
    if (!isOpen) return;
    const container = listboxRef.current;
    const item = optionRefs.current[highlightedIndex];
    if (!container || !item) return;
    const itemTop = item.offsetTop;
    const itemBottom = itemTop + item.offsetHeight;
    if (itemTop < container.scrollTop) {
      container.scrollTop = itemTop;
    } else if (itemBottom > container.scrollTop + container.clientHeight) {
      container.scrollTop = itemBottom - container.clientHeight;
    }
  }, [highlightedIndex, isOpen]);

  // Focus the listbox when opened
  useEffect(() => {
    if (!isOpen) return;
    const raf = window.requestAnimationFrame(() => {
      listboxRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isOpen]);

  // Close on outside click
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

  const commitOption = useCallback(
    (opt: FlatMenuOption) => {
      if (opt.isDefault) {
        onSelectDefault();
      } else if (opt.templateId) {
        onSelectTemplate(opt.templateId);
      }
      closeAndReturnFocus();
    },
    [closeAndReturnFocus, onSelectDefault, onSelectTemplate]
  );

  const handleTriggerKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      if (isOpen) {
        closeAndReturnFocus();
      } else {
        openMenuAt();
      }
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
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      setHighlightedIndex((prev) => (prev + 1) % Math.max(1, options.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      setHighlightedIndex((prev) =>
        options.length === 0 ? 0 : (prev - 1 + options.length) % options.length
      );
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      setHighlightedIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      setHighlightedIndex(Math.max(0, options.length - 1));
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
    <div className="shrink-0 flex flex-col justify-center gap-1 h-[54px]">
      <span className="text-[10px] font-medium leading-none text-[#64748B] dark:text-[#94A3B8]">
        Templates
      </span>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        onClick={() => (isOpen ? setIsOpen(false) : openMenuAt())}
        onKeyDown={handleTriggerKeyDown}
        className={`h-7 px-2.5 rounded-[7px] border text-[11.5px] font-medium inline-flex items-center justify-between gap-2 min-w-[132px] max-w-[158px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
          isOpen
            ? 'border-[#2563EB] dark:border-[#60A5FA] bg-white dark:bg-[#1B2233] text-[#0F172A] dark:text-white'
            : 'border-black/[0.09] dark:border-white/[0.11] bg-white dark:bg-[#1A2030] text-[#0F172A] dark:text-[#F1F5F9] hover:border-[#2563EB]/50'
        }`}
      >
        <span className="truncate">{activeTemplateName}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-[#64748B] dark:text-[#94A3B8] transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            style={{ top: menuPos.top, left: menuPos.left, width: 344 }}
            className="fixed z-[170] rounded-xl bg-white dark:bg-[#161B26] border border-black/[0.1] dark:border-white/[0.12] shadow-[0_18px_44px_rgba(15,23,42,0.2)] dark:shadow-[0_20px_52px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col"
          >
            {/* Header + Scope summary */}
            <div className="px-3 pt-2.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  Template Library
                </span>
                <span className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  {applyScope === 'slide' ? `Applying to Slide ${slideNumber}` : 'Applying to all slides'}
                </span>
              </div>

              {/* Interactive category filter buttons */}
              <div
                role="tablist"
                aria-label="Filter templates by category"
                className="flex items-center gap-0.5 p-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.05] overflow-x-auto"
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
                      className={`px-2 py-1 rounded-md text-[10.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-white dark:bg-[#242B3D] text-[#0F172A] dark:text-white shadow-xs'
                          : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Keyboard-navigable listbox */}
            <div
              ref={listboxRef}
              id={listboxId}
              role="listbox"
              tabIndex={-1}
              aria-label="Presentation templates"
              aria-activedescendant={activeOptionId}
              onKeyDown={handleMenuKeyDown}
              style={{ maxHeight: Math.max(160, menuPos.maxHeight - 86) }}
              className="overflow-y-auto p-1.5 space-y-0.5 focus:outline-none"
            >
              {options.map((opt, idx) => {
                const isHighlighted = idx === highlightedIndex;
                return (
                  <div
                    key={opt.key}
                    id={`${listboxId}-opt-${opt.key}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    role="option"
                    aria-selected={opt.active}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => commitOption(opt)}
                    className={`flex items-center gap-2.5 px-2 py-1.5 rounded-lg transition-colors cursor-pointer ${
                      isHighlighted
                        ? 'bg-[#2563EB]/[0.09] dark:bg-[#60A5FA]/[0.14]'
                        : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                    } ${
                      opt.isDefault
                        ? 'mb-1 border-b border-black/[0.06] dark:border-white/[0.07] pb-2 rounded-b-none'
                        : ''
                    }`}
                  >
                    <TemplateThumbnailPreview tpl={opt.spec} size="menu" active={opt.active} />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[12px] font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                          {opt.name}
                        </span>
                        <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8] shrink-0">
                          · {opt.categoryLabel}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8] truncate leading-snug mt-0.5">
                        {opt.subtitle}
                      </p>
                    </div>

                    <div className="shrink-0 flex items-center gap-1.5">
                      {opt.active ? (
                        <span className="w-5 h-5 rounded-full bg-[#2563EB] dark:bg-[#60A5FA] text-white dark:text-[#0F172A] flex items-center justify-center">
                          <Check className="w-3 h-3" strokeWidth={2.75} />
                        </span>
                      ) : opt.isDefault ? (
                        <RotateCcw className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8]" />
                      ) : (
                        <div className="flex items-center gap-0.5" aria-hidden="true">
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: opt.spec.bg }}
                          />
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: opt.spec.accent }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
