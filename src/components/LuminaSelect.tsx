import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface LuminaSelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  meta?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

interface LuminaSelectProps<T extends string = string> {
  value: T;
  options: LuminaSelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  prefix?: string;
  placeholder?: string;
  triggerIcon?: React.ReactNode;
  searchable?: boolean;
  align?: 'left' | 'right';
  direction?: 'down' | 'up';
  size?: 'xs' | 'sm' | 'md';
  iconOnly?: boolean;
  menuColumns?: 1 | 2 | 3;
  minMenuWidth?: number;
  className?: string;
  menuClassName?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'h-6 px-2 text-[10.5px] gap-1 rounded-[7px]',
  sm: 'h-[30px] px-2.5 text-[11.5px] gap-1.5 rounded-[8px]',
  md: 'h-[34px] px-2.5 text-[12px] gap-2 rounded-[9px]',
};

/**
 * Custom portal-rendered option selector for lumina-chatbot.
 * Renders into document.body with fixed viewport positioning so it never clips
 * inside modals or overflow-hidden islands, auto-flips upward when needed, and
 * tracks keyboard highlight smoothly via inner scrollTop.
 */
export function LuminaSelect<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  prefix,
  placeholder = 'Select…',
  triggerIcon,
  searchable = false,
  align = 'left',
  direction = 'down',
  size = 'md',
  iconOnly = false,
  menuColumns = 1,
  minMenuWidth,
  className = '',
  menuClassName = '',
}: LuminaSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const [openedUp, setOpenedUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q)) ||
        (opt.meta && opt.meta.toLowerCase().includes(q))
    );
  }, [options, query]);

  const updateMenuPosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const rowCount = Math.ceil(filtered.length / menuColumns);
    const rowHeight = iconOnly ? 30 : 34;
    const estimatedHeight = Math.min(308, rowCount * rowHeight + (searchable ? 46 : 12));
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUp = direction === 'up' || (spaceBelow < estimatedHeight && spaceAbove > spaceBelow);

    const floorWidth = minMenuWidth ?? (iconOnly ? 116 : 188);
    const desiredWidth = Math.max(rect.width, floorWidth);
    const clampedWidth = Math.min(desiredWidth, window.innerWidth - 16);
    const left = Math.round(
      align === 'right'
        ? Math.max(8, Math.min(rect.right - clampedWidth, window.innerWidth - clampedWidth - 8))
        : Math.max(8, Math.min(rect.left, window.innerWidth - clampedWidth - 8))
    );
    const minWidth = Math.round(
      Math.min(Math.max(rect.width, minMenuWidth ?? 0), window.innerWidth - 16)
    );
    const maxWidth = Math.round(Math.min(350, window.innerWidth - 16));
    const nextStyle: React.CSSProperties = openUp
      ? {
          position: 'fixed',
          left,
          bottom: Math.round(window.innerHeight - rect.top + 6),
          minWidth,
          maxWidth,
          zIndex: 9999,
        }
      : {
          position: 'fixed',
          left,
          top: Math.round(rect.bottom + 6),
          minWidth,
          maxWidth,
          zIndex: 9999,
        };

    setOpenedUp((prev) => (prev === openUp ? prev : openUp));
    setMenuStyle((prev) =>
      prev.left === nextStyle.left &&
      prev.top === nextStyle.top &&
      prev.bottom === nextStyle.bottom &&
      prev.minWidth === nextStyle.minWidth &&
      prev.maxWidth === nextStyle.maxWidth
        ? prev
        : nextStyle
    );
  };

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
    const onScrollOrResize = () => updateMenuPosition();
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && triggerRef.current) {
      ro = new ResizeObserver(onScrollOrResize);
      ro.observe(triggerRef.current);
    }
    return () => {
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, filtered.length, direction, align, menuColumns, iconOnly, minMenuWidth]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (evt: MouseEvent) => {
      const target = evt.target as Node;
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onEscape = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onEscape);
    };
  }, [open]);

  const filteredRef = useRef(filtered);
  filteredRef.current = filtered;

  useEffect(() => {
    if (open) {
      const idx = filteredRef.current.findIndex((o) => o.value === value);
      const nextIdx = idx >= 0 ? idx : 0;
      setHighlightIndex((prev) => (prev === nextIdx ? prev : nextIdx));
      if (searchable) {
        window.setTimeout(() => searchRef.current?.focus(), 10);
      }
    } else {
      setQuery((prev) => (prev === '' ? prev : ''));
    }
  }, [open, searchable, value, filtered.length]);

  // Keep keyboard-highlighted item visible using container scrollTop (never scrollIntoView)
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (!list) return;
    const activeEl = list.querySelector<HTMLElement>(`[data-opt-idx="${highlightIndex}"]`);
    if (!activeEl) return;
    const itemTop = activeEl.offsetTop;
    const itemBottom = itemTop + activeEl.offsetHeight;
    if (itemTop < list.scrollTop + 4) {
      list.scrollTop = Math.max(0, itemTop - 4);
    } else if (itemBottom > list.scrollTop + list.clientHeight - 4) {
      list.scrollTop = itemBottom - list.clientHeight + 4;
    }
  }, [highlightIndex, open]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((i) => Math.min(filtered.length - 1, i + menuColumns));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((i) => Math.max(0, i - menuColumns));
    } else if (menuColumns > 1 && e.key === 'ArrowRight') {
      e.preventDefault();
      setHighlightIndex((i) => Math.min(filtered.length - 1, i + 1));
    } else if (menuColumns > 1 && e.key === 'ArrowLeft') {
      e.preventDefault();
      setHighlightIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[highlightIndex];
      if (target && !target.disabled) {
        onChange(target.value);
        setOpen(false);
      }
    }
  };

  const gridClass =
    menuColumns === 3
      ? 'grid grid-cols-3 gap-0.5'
      : menuColumns === 2
        ? 'grid grid-cols-2 gap-0.5'
        : 'space-y-0.5';

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        title={selected ? `${ariaLabel ? `${ariaLabel}: ` : ''}${selected.label}` : placeholder}
        onClick={() => setOpen((v) => !v)}
        className={`w-full ${SIZE_CLASSES[size]} border transition-all duration-150 flex items-center justify-between text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/25 ${
          open
            ? 'border-[#2563EB]/55 dark:border-[#60A5FA]/55 bg-white dark:bg-[#1E222D] ring-2 ring-[#2563EB]/10 dark:ring-[#60A5FA]/15 shadow-[0_1px_2px_rgba(15,23,42,0.05)]'
            : 'border-black/[0.09] dark:border-white/[0.09] bg-white/85 dark:bg-[#1B1E27] hover:bg-white dark:hover:bg-[#222632] hover:border-black/[0.14] dark:hover:border-white/[0.15] shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
        }`}
      >
        <span className="min-w-0 flex items-center gap-1.5 truncate text-[#181B20] dark:text-[#ECEFF4]">
          {prefix && (
            <span className="text-[10.5px] font-mono text-[#7A8291] dark:text-[#7D8596] shrink-0">
              {prefix}
            </span>
          )}
          {(selected?.icon ?? triggerIcon) && (
            <span className="inline-flex items-center shrink-0 text-[#525A69] dark:text-[#9CA3B4]">
              {selected?.icon ?? triggerIcon}
            </span>
          )}
          {!iconOnly && (
            <span className="font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
              {selected ? selected.label : placeholder}
            </span>
          )}
        </span>

        <span className="flex items-center gap-1.5 shrink-0">
          {!iconOnly && selected?.meta && (
            <span className="hidden sm:inline text-[10px] font-mono tabular-nums text-[#7A8291] dark:text-[#7D8596]">
              {selected.meta}
            </span>
          )}
          <ChevronDown
            className={`${size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5'} transition-transform duration-150 ${
              open
                ? 'rotate-180 text-[#2563EB] dark:text-[#60A5FA]'
                : 'text-[#7A8291] dark:text-[#7D8596]'
            }`}
          />
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            data-placement={openedUp ? 'top' : 'bottom'}
            style={menuStyle}
            onMouseDown={(e) => e.stopPropagation()}
            className={`lumina-select-menu lumina-popover rounded-[12px] overflow-hidden ${menuClassName}`}
          >
            {searchable && (
              <div className="p-1.5 border-b border-black/[0.06] dark:border-white/[0.07]">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setHighlightIndex(0);
                    }}
                    placeholder="Filter options…"
                    className="w-full h-7.5 pl-8 pr-7 text-[12px] rounded-[8px] bg-[#F4F6FA] dark:bg-[#101218] border border-transparent focus:border-[#2563EB]/40 dark:focus:border-[#60A5FA]/40 text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none transition-colors"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        searchRef.current?.focus();
                      }}
                      aria-label="Clear filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div ref={listRef} className={`relative max-h-72 overflow-y-auto p-1 ${gridClass}`}>
              {filtered.length === 0 ? (
                <div className="col-span-full px-3 py-4 text-center text-[12px] text-[#7A8291] dark:text-[#7D8596]">
                  No matching options
                </div>
              ) : (
                filtered.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightIndex;
                  return (
                    <button
                      key={opt.value}
                      data-opt-idx={idx}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      aria-label={opt.label}
                      title={opt.label}
                      disabled={opt.disabled}
                      onMouseEnter={() => setHighlightIndex(idx)}
                      onClick={() => {
                        if (opt.disabled) return;
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`w-full ${
                        iconOnly
                          ? 'h-7 px-2 justify-center'
                          : 'px-2.5 py-1.5 justify-between gap-2.5 text-left'
                      } rounded-[8px] transition-colors flex items-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        isSelected
                          ? 'bg-[#2563EB]/[0.09] dark:bg-[#3B82F6]/[0.18] text-[#1D4ED8] dark:text-[#93C5FD] font-medium'
                          : isHighlighted
                            ? 'bg-black/[0.045] dark:bg-white/[0.065] text-[#181B20] dark:text-[#ECEFF4]'
                            : 'text-[#374151] dark:text-[#CBD5E1]'
                      }`}
                    >
                      {iconOnly ? (
                        <span className="inline-flex items-center justify-center">
                          {opt.icon ?? opt.label}
                        </span>
                      ) : (
                        <>
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            {opt.icon && (
                              <span
                                className={`inline-flex items-center shrink-0 ${
                                  isSelected ? 'opacity-100' : 'opacity-75'
                                }`}
                              >
                                {opt.icon}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <span className="text-[12px] leading-snug truncate block">
                                {opt.label}
                              </span>
                              {opt.description && (
                                <span className="text-[10.5px] leading-tight text-[#7A8291] dark:text-[#7D8596] truncate block mt-0.5">
                                  {opt.description}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {opt.meta && (
                              <span
                                className={`text-[10px] font-mono tabular-nums ${
                                  isSelected
                                    ? 'text-[#1D4ED8]/80 dark:text-[#93C5FD]/80'
                                    : 'text-[#7A8291] dark:text-[#7D8596]'
                                }`}
                              >
                                {opt.meta}
                              </span>
                            )}
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                            )}
                          </div>
                        </>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
