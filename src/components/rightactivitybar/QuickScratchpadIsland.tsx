import { memo, useMemo, useState } from 'react';
import { Check, Copy, Send, StickyNote, Trash2, X } from 'lucide-react';

interface QuickScratchpadIslandProps {
  note: string;
  width: number;
  isDragging?: boolean;
  onChangeNote: (next: string) => void;
  onSendToChat?: (text: string) => void;
  onClose: () => void;
}

const MIN_INNER_WIDTH = 248;

/**
 * Lightweight right-hand floating island for quick research scratch notes
 * available across Chat, PDFs, Database, and Whiteboard. Persists locally
 * in OS app-data settings.json (never localStorage).
 */
export const QuickScratchpadIsland = memo(function QuickScratchpadIsland({
  note,
  width,
  isDragging = false,
  onChangeNote,
  onSendToChat,
  onClose,
}: QuickScratchpadIslandProps) {
  const [copied, setCopied] = useState(false);

  const stats = useMemo(() => {
    const trimmed = note.trim();
    if (!trimmed) return { words: 0, chars: 0 };
    return {
      words: trimmed.split(/\s+/).length,
      chars: note.length,
    };
  }, [note]);

  const handleCopy = () => {
    if (!note.trim()) return;
    void navigator.clipboard?.writeText(note).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  const innerWidth = Math.max(width, MIN_INNER_WIDTH);

  return (
    <aside
      aria-label="Quick Scratchpad"
      style={{ width }}
      className={`lumina-island shrink-0 h-full overflow-hidden flex flex-col ${
        isDragging ? 'select-none pointer-events-none' : ''
      }`}
    >
      <div
        style={{ width: innerWidth }}
        className="h-full flex flex-col min-h-0"
      >
        <div className="h-11 px-3 border-b border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <StickyNote className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
            <h2 className="font-display text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4] truncate">
              Scratchpad
            </h2>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={!note.trim()}
              onClick={handleCopy}
              data-lumina-tooltip={copied ? 'Copied' : 'Copy notes'}
              aria-label="Copy scratchpad"
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-35 cursor-pointer transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              disabled={!note}
              onClick={() => onChangeNote('')}
              data-lumina-tooltip="Clear scratchpad"
              aria-label="Clear scratchpad"
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#64748B] dark:text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-35 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              data-lumina-tooltip="Close Scratchpad"
              aria-label="Close Scratchpad"
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <textarea
          value={note}
          onChange={(e) => onChangeNote(e.target.value)}
          placeholder="Jot down quick findings, formulas, paper quotes, or diagram ideas…"
          aria-label="Quick scratchpad notes"
          className="flex-1 min-h-0 w-full resize-none bg-transparent p-3.5 text-[12.5px] leading-relaxed text-[#181B20] dark:text-[#E5E7EB] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:outline-none"
        />

        <div className="px-3 py-2 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between gap-2 shrink-0 text-[10.5px] text-[#6B7280] dark:text-[#8E95A5]">
          <span className="font-mono tabular-nums">
            {stats.words} {stats.words === 1 ? 'word' : 'words'} · {stats.chars} chars
          </span>
          {onSendToChat && (
            <button
              type="button"
              disabled={!note.trim()}
              onClick={() => onSendToChat(note.trim())}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/[0.08] dark:hover:bg-[#60A5FA]/[0.14] disabled:opacity-35 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Send className="w-3 h-3" />
              <span>Use in Chat</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
});
