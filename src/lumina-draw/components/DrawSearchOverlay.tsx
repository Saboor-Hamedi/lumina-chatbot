import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronUp, Replace, Search, X } from 'lucide-react';
import { findMatchesInElements, type CanvasTextMatch } from '../engine/diagramThemes';
import type { DrawElement } from '../types/draw';

interface DrawSearchOverlayProps {
  open: boolean;
  elements: DrawElement[];
  onClose: () => void;
  onFocusElement: (el: DrawElement) => void;
  onReplaceMatch?: (match: CanvasTextMatch, query: string, replacement: string, caseSensitive: boolean) => void;
  onReplaceAll?: (query: string, replacement: string, caseSensitive: boolean) => void;
}

export const DrawSearchOverlay = memo(function DrawSearchOverlay({
  open,
  elements,
  onClose,
  onFocusElement,
  onReplaceMatch,
  onReplaceAll,
}: DrawSearchOverlayProps) {
  const [query, setQuery] = useState('');
  const [replaceValue, setReplaceValue] = useState('');
  const [showReplace, setShowReplace] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      setQuery('');
      setReplaceValue('');
      setActiveIndex(0);
    }
  }, [open]);

  const matches = useMemo(
    () => findMatchesInElements(elements, query, caseSensitive),
    [elements, query, caseSensitive]
  );

  useEffect(() => {
    if (matches.length === 0) {
      setActiveIndex(0);
      return;
    }
    const clamped = Math.min(activeIndex, matches.length - 1);
    if (clamped !== activeIndex) setActiveIndex(clamped);
  }, [matches.length, activeIndex]);

  const focusMatchAt = (index: number) => {
    if (matches.length === 0) return;
    const wrapped = (index + matches.length) % matches.length;
    setActiveIndex(wrapped);
    const targetMatch = matches[wrapped];
    const targetEl = elements.find((e) => e.id === targetMatch.elementId);
    if (targetEl) onFocusElement(targetEl);
  };

  if (!open) return null;

  const currentMatch = matches[activeIndex] ?? null;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
      className="absolute top-3 right-3 z-40 w-[328px] max-w-[calc(100%-24px)] rounded-xl bg-white/96 dark:bg-[#1A1F2B]/96 backdrop-blur-md border border-black/[0.1] dark:border-white/[0.12] shadow-lg px-2 py-1.5 space-y-1.5"
    >
      {/* Find row */}
      <div className="flex items-center gap-1">
        {onReplaceMatch && (
          <button
            type="button"
            onClick={() => setShowReplace((v) => !v)}
            title={showReplace ? 'Hide replace' : 'Show find & replace'}
            aria-label="Toggle find and replace"
            className="h-6 w-5 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#64748B] inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            {showReplace ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
        )}
        <Search className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              focusMatchAt(e.shiftKey ? activeIndex - 1 : activeIndex + 1);
            }
          }}
          placeholder="Find text, cards, table cells…"
          className="flex-1 min-w-0 bg-transparent text-xs text-[#181B20] dark:text-[#ECEFF4] placeholder-[#8E95A5] outline-none"
        />
        <button
          type="button"
          onClick={() => setCaseSensitive((v) => !v)}
          title="Match case"
          aria-label="Match case"
          aria-pressed={caseSensitive}
          className={`h-5 px-1 rounded text-[10px] font-mono font-semibold cursor-pointer shrink-0 transition-colors ${
            caseSensitive
              ? 'bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA]'
              : 'text-[#64748B] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
          }`}
        >
          Aa
        </button>
        {query.trim() && (
          <span className="text-[10.5px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8] shrink-0 px-0.5">
            {matches.length === 0 ? '0' : `${activeIndex + 1}/${matches.length}`}
          </span>
        )}
        <button
          type="button"
          disabled={matches.length === 0}
          onClick={() => focusMatchAt(activeIndex - 1)}
          title="Previous match (Shift+Enter)"
          className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[#64748B] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-35 cursor-pointer shrink-0"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={matches.length === 0}
          onClick={() => focusMatchAt(activeIndex + 1)}
          title="Next match (Enter)"
          className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[#64748B] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-35 cursor-pointer shrink-0"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Close find (Esc)"
          className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Active match preview (helpful for table cells / cards) */}
      {currentMatch && (
        <div className="flex items-center gap-1.5 pl-6 pr-1 text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
          <span className="px-1 py-0.2 rounded bg-black/[0.05] dark:bg-white/[0.08] font-mono uppercase text-[9px] shrink-0">
            {currentMatch.field === 'tableCell'
              ? `R${(currentMatch.row ?? 0) + 1}·C${(currentMatch.col ?? 0) + 1}`
              : currentMatch.elementType}
          </span>
          <span className="truncate">{currentMatch.preview}</span>
        </div>
      )}

      {/* Replace row */}
      {showReplace && onReplaceMatch && onReplaceAll && (
        <div className="flex items-center gap-1 pl-5 pt-0.5 border-t border-black/[0.06] dark:border-white/[0.07]">
          <Replace className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
          <input
            value={replaceValue}
            onChange={(e) => setReplaceValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && currentMatch) {
                e.preventDefault();
                onReplaceMatch(currentMatch, query, replaceValue, caseSensitive);
              }
            }}
            placeholder="Replace with…"
            className="flex-1 min-w-0 bg-transparent text-xs text-[#181B20] dark:text-[#ECEFF4] placeholder-[#8E95A5] outline-none"
          />
          <button
            type="button"
            disabled={!currentMatch}
            onClick={() => {
              if (currentMatch) onReplaceMatch(currentMatch, query, replaceValue, caseSensitive);
            }}
            className="h-6 px-2 rounded-md border border-black/[0.09] dark:border-white/[0.11] text-[10.5px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] disabled:opacity-35 cursor-pointer shrink-0"
          >
            Replace
          </button>
          <button
            type="button"
            disabled={matches.length === 0}
            onClick={() => onReplaceAll(query, replaceValue, caseSensitive)}
            className="h-6 px-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[10.5px] font-medium disabled:opacity-35 cursor-pointer shrink-0"
          >
            All
          </button>
        </div>
      )}
    </div>
  );
});
