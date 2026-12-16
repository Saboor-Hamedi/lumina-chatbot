import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface LuminaSelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  meta?: string;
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
  size?: 'sm' | 'md';
  className?: string;
  menuClassName?: string;
}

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
  className = '',
  menuClassName = '',
}: LuminaSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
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
    const estimatedHeight = Math.min(300, filtered.length * 36 + (searchable ? 46 : 12));
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = direction === 'up' || (spaceBelow < estimatedHeight && spaceAbove > spaceBelow);

    const width = Math.max(rect.width, 180);
    const left = Math.round(
      align === 'right'
        ? Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
        : Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
    );
    const minWidth = Math.round(rect.width);
    const maxWidth = Math.round(Math.min(340, window.innerWidth - 16));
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
    return () => {
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, filtered.length, direction, align]);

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
      setHighlightIndex((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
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

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        title={selected ? selected.label : placeholder}
        onClick={() => setOpen((v) => !v)}
        className={`w-full h-8 px-2.5 text-xs gap-2 rounded-lg bg-[#F7F8FA] dark:bg-[#202329] hover:bg-[#EFF1F5] dark:hover:bg-[#262A32] border transition-colors flex items-center justify-between text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 ${
          open
            ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 bg-white dark:bg-[#23272F]'
            : 'border-black/[0.08] dark:border-white/[0.09]'
        }`}
      >
        <span className="min-w-0 flex items-center gap-1.5 truncate">
          {prefix && (
            <span className="text-[11px] font-mono text-[#6B7280] dark:text-[#8E95A5] shrink-0">
              {prefix}
            </span>
          )}
          <span className="font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
            {selected ? selected.label : placeholder}
          </span>
        </span>

        <span className="flex items-center gap-1.5 shrink-0">
          {selected?.meta && (
            <span className="hidden sm:inline text-[10px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
              {selected.meta}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-[#6B7280] dark:text-[#8E95A5] transition-transform duration-150 ${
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
            style={menuStyle}
            className={`lumina-select-menu rounded-xl bg-white dark:bg-[#1A1C23] border border-black/[0.1] dark:border-white/[0.12] shadow-xl overflow-hidden ${menuClassName}`}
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

            <div className="max-h-72 overflow-y-auto p-1 space-y-0.5">
              {filtered.length === 0 ? (
                <div className="px-3 py-3 text-center text-xs text-[#6B7280] dark:text-[#8E95A5]">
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
                      disabled={opt.disabled}
                      onMouseEnter={() => setHighlightIndex(idx)}
                      onClick={() => {
                        if (opt.disabled) return;
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left transition-colors flex items-center justify-between gap-2.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        isSelected
                          ? 'bg-[#2563EB]/[0.1] dark:bg-[#3B82F6]/[0.18] text-[#1D4ED8] dark:text-[#93C5FD]'
                          : isHighlighted
                            ? 'bg-black/[0.04] dark:bg-white/[0.05] text-[#181B20] dark:text-[#ECEFF4]'
                            : 'text-[#374151] dark:text-[#D1D5DB]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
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
