import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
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
  size?: 'sm' | 'md';
  className?: string;
  menuClassName?: string;
}

/**
 * Bespoke, architectural 5px-radius option selector for lumina-chatbot.
 * Replaces all native browser <select> controls with a calm, keyboard-accessible
 * IntelliJ Island dropdown surface featuring structured labels, descriptions, and tabular metadata.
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
  size = 'md',
  className = '',
  menuClassName = '',
}: LuminaSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (evt: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(evt.target as Node)) {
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

  useEffect(() => {
    if (open) {
      const idx = filtered.findIndex((o) => o.value === value);
      setHighlightIndex(idx >= 0 ? idx : 0);
      if (searchable) {
        window.setTimeout(() => searchRef.current?.focus(), 10);
      }
    } else {
      setQuery('');
    }
  }, [open, searchable, value, filtered]);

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

  const sizeClasses =
    size === 'sm'
      ? 'h-8 px-2.5 text-xs gap-2'
      : 'h-9 px-3 text-xs gap-2.5';

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`} onKeyDown={handleKeyDown}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((v) => !v)}
        className={`w-full ${sizeClasses} rounded-[5px] bg-[#F7F8FA] dark:bg-[#202329] hover:bg-[#EFF1F5] dark:hover:bg-[#262A32] border transition-colors flex items-center justify-between text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 ${
          open
            ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 bg-white dark:bg-[#23272F]'
            : 'border-black/[0.08] dark:border-white/[0.09]'
        }`}
      >
        <span className="min-w-0 flex items-center gap-2 truncate">
          {prefix && (
            <span className="text-[11px] font-mono text-[#6B7280] dark:text-[#8E95A5] shrink-0">
              {prefix}
            </span>
          )}
          <span className="font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
            {selected ? selected.label : placeholder}
          </span>
        </span>

        <span className="flex items-center gap-2 shrink-0">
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

      {open && (
        <div
          id={listboxId}
          role="listbox"
          className={`absolute z-50 mt-1.5 min-w-[210px] w-full rounded-[5px] bg-white dark:bg-[#1E2026] border border-black/[0.1] dark:border-white/[0.1] shadow-[0_8px_28px_rgba(15,23,42,0.12)] dark:shadow-[0_10px_32px_rgba(0,0,0,0.48)] overflow-hidden ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${menuClassName}`}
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
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-[5px] bg-[#F4F5F8] dark:bg-[#16181D] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="max-h-64 overflow-y-auto island-scroll p-1 space-y-0.5">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-[#6B7280] dark:text-[#8E95A5]">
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
                    className={`w-full px-2.5 py-2 rounded-[5px] text-left flex items-start justify-between gap-2.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-[#2563EB]/[0.08] dark:bg-[#3B82F6]/[0.16] text-[#1D4ED8] dark:text-[#93C5FD]'
                        : isHighlighted
                          ? 'bg-[#F3F4F7] dark:bg-[#262932] text-[#181B20] dark:text-[#ECEFF4]'
                          : 'text-[#181B20] dark:text-[#D5DAE3]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium truncate">{opt.label}</span>
                        {opt.meta && (
                          <span className="text-[10px] font-mono tabular-nums opacity-70 shrink-0">
                            {opt.meta}
                          </span>
                        )}
                      </div>
                      {opt.description && (
                        <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] mt-0.5 leading-snug line-clamp-2">
                          {opt.description}
                        </p>
                      )}
                    </div>

                    <span className="w-4 h-4 flex items-center justify-center shrink-0 mt-0.5">
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
