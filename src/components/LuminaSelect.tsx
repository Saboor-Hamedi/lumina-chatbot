import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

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
  xs: 'h-6 px-1.5 text-[10.5px] gap-1 rounded-[6px]',
  sm: 'h-7 px-2 text-[11.5px] gap-1.5 rounded-lg',
  md: 'h-8 px-2.5 text-xs gap-2 rounded-lg',
};

/**
 * Compact, portal-rendered option selector for lumina-chatbot.
 * Renders its menu into document.body with fixed viewport positioning so it
 * NEVER clips or hides inside modals or overflow-hidden islands, and auto-flips
 * upward whenever there isn't enough space below.
 */
export function LuminaSelect<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  prefix,
  placeholder = 'Select…',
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
    const estimatedHeight = Math.min(300, rowCount * rowHeight + (searchable ? 46 : 12));
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const openUp = direction === 'up' || (spaceBelow < estimatedHeight && spaceAbove > spaceBelow);

    const floorWidth = minMenuWidth ?? (iconOnly ? 116 : 180);
    const desiredWidth = Math.max(rect.width, floorWidth);
    const clampedWidth = Math.min(desiredWidth, window.innerWidth - 16);
    const left = Math.round(
      align === 'right'
        ? Math.max(8, Math.min(rect.right - clampedWidth, window.innerWidth - clampedWidth - 8))
        : Math.max(8, Math.min(rect.left, window.innerWidth - clampedWidth - 8))
    );
    const minWidth = Math.round(Math.min(Math.max(rect.width, minMenuWidth ?? 0), window.innerWidth - 16));
    const maxWidth = Math.round(Math.min(340, window.innerWidth - 16));
    const nextStyle: React.CSSProperties = openUp
      ? {
          position: 'fixed',
          left,
          bottom: Math.round(window.innerHeight - rect.top + 5),
          minWidth,
          maxWidth,
          zIndex: 9999,
        }
      : {
          position: 'fixed',
          left,
          top: Math.round(rect.bottom + 5),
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
      if (evt.key === 'Escape') setOpen(false);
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
        className={`w-full ${SIZE_CLASSES[size]} bg-[#F7F8FA] dark:bg-[#202329] hover:bg-[#EFF1F5] dark:hover:bg-[#262A32] border transition-colors flex items-center justify-between text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 ${
          open
            ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 bg-white dark:bg-[#23272F]'
            : 'border-black/[0.08] dark:border-white/[0.09]'
        }`}
      >
        <span className="min-w-0 flex items-center gap-1.5 truncate text-[#181B20] dark:text-[#ECEFF4]">
          {prefix && (
            <span className="text-[10.5px] font-mono text-[#6B7280] dark:text-[#8E95A5] shrink-0">
              {prefix}
            </span>
          )}
          {selected?.icon && <span className="inline-flex items-center shrink-0">{selected.icon}</span>}
          {!iconOnly && (
            <span className="font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
              {selected ? selected.label : placeholder}
            </span>
          )}
        </span>

        <span className="flex items-center gap-1 shrink-0">
          {!iconOnly && selected?.meta && (
            <span className="hidden sm:inline text-[10px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
              {selected.meta}
            </span>
          )}
          <ChevronDown
            className={`${size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-[#6B7280] dark:text-[#8E95A5] transition-transform duration-150 ${
              open ? 'rotate-180 text-[#2563EB] dark:text-[#60A5FA]' : ''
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
            className={`lumina-select-menu rounded-xl bg-white/96 dark:bg-[#161923]/96 backdrop-blur-md border border-black/[0.09] dark:border-white/[0.11] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18),0_2px_6px_-1px_rgba(15,23,42,0.06)] dark:shadow-[0_16px_38px_-8px_rgba(0,0,0,0.65)] overflow-hidden ${menuClassName}`}
          >
            {searchable && (
              <div className="p-1.5 border-b border-black/[0.06] dark:border-white/[0.07]">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter options…"
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg bg-[#F4F5F8] dark:bg-[#12141A] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className={`max-h-72 overflow-y-auto p-1 ${gridClass}`}>
              {filtered.length === 0 ? (
                <div className="col-span-full px-3 py-3 text-center text-xs text-[#6B7280] dark:text-[#8E95A5]">
                  No matching options
                </div>
              ) : (
                filtered.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightIndex;
                  return (
                    <button
                      key={opt.value}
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
                      } rounded-lg transition-colors flex items-center cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        isSelected
                          ? 'bg-[#2563EB]/[0.11] dark:bg-[#3B82F6]/[0.2] text-[#1D4ED8] dark:text-[#93C5FD] ring-1 ring-inset ring-[#2563EB]/25 dark:ring-[#60A5FA]/30'
                          : isHighlighted
                            ? 'bg-black/[0.045] dark:bg-white/[0.06] text-[#181B20] dark:text-[#ECEFF4]'
                            : 'text-[#374151] dark:text-[#D1D5DB]'
                      }`}
                    >
                      {iconOnly ? (
                        <span className="inline-flex items-center justify-center">
                          {opt.icon ?? opt.label}
                        </span>
                      ) : (
                        <>
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            {opt.icon && <span className="inline-flex items-center shrink-0">{opt.icon}</span>}
                            <span className="text-xs font-medium leading-tight truncate block">
                              {opt.label}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {opt.meta && (
                              <span className="text-[10px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
                                {opt.meta}
                              </span>
                            )}
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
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
