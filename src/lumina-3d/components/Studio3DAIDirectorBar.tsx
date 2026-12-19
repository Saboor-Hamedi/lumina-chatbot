import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Send, Sparkles, Undo2, X } from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import type { Scene3DDocument } from '../sceneTypes';
import {
  applyLocalAIDirectorPrompt,
  type DirectorPlan,
  sanitizeDirectorPlan,
  summarizeScene3DForChat,
} from '../utils/sceneAIDirector';
import { FLOATING_CARD_CLS } from '../utils/workspaceHelpers';

const QUICK_PROMPTS: { label: string; prompt: string }[] = [
  { label: 'Apple Studio', prompt: 'Clean Apple keynote white product studio lighting' },
  { label: 'Cyberpunk Glow', prompt: 'Cyberpunk neon lighting, mirror floor, and HDR bloom' },
  { label: 'Gold Marble', prompt: 'Luxury dark obsidian studio with polished gold and marble' },
  { label: 'Carbon Mirror', prompt: 'Dark dramatic mirror stage with carbon fiber material' },
  { label: 'Blueprint Ortho', prompt: 'Technical isometric orthographic CAD blueprint view' },
];

export interface Studio3DAIDirectorBarProps {
  open: boolean;
  doc: Scene3DDocument;
  selectedIds: string[];
  onApplyPlan: (plan: DirectorPlan) => void;
  onUndo: () => void;
  onClose: () => void;
}

export const Studio3DAIDirectorBar: React.FC<Studio3DAIDirectorBarProps> = ({
  open,
  doc,
  selectedIds,
  onApplyPlan,
  onUndo,
  onClose,
}) => {
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastResult, setLastResult] = useState<{ summary: string; engine: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  if (!open) return null;

  const runPrompt = async (textToRun: string) => {
    const trimmed = textToRun.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const sceneBrief = summarizeScene3DForChat(doc).slice(0, 2200);
      let plan: DirectorPlan | null = null;
      let engine = 'local';

      try {
        const data = await apiJson<{ rawPlan?: unknown; engine?: string }>('/api/studio3d/direct', {
          method: 'POST',
          body: JSON.stringify({ prompt: trimmed, sceneBrief }),
        });
        plan = sanitizeDirectorPlan(data.rawPlan);
        if (plan && data.engine) engine = data.engine;
      } catch {
        // Offline / loopback fallback handled below
      }

      if (!plan) {
        plan = applyLocalAIDirectorPrompt(trimmed, doc, selectedIds);
        engine = 'local';
      }

      onApplyPlan(plan);
      setLastResult({ summary: plan.summary, engine });
      setPrompt('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-none absolute top-[56px] inset-x-3 z-25 flex justify-center"
    >
      <div
        className={`pointer-events-auto w-full max-w-[540px] rounded-[13px] p-2 space-y-1.5 ${FLOATING_CARD_CLS}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runPrompt(prompt);
          }}
          className="flex items-center gap-1.5"
        >
          <span className="w-7 h-7 rounded-[8px] bg-violet-500/12 text-violet-600 dark:text-violet-300 inline-flex items-center justify-center shrink-0">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          </span>
          <input
            ref={inputRef}
            type="text"
            value={prompt}
            maxLength={500}
            disabled={busy}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Direct lighting, materials, stage, or camera… (e.g. 'luxury gold marble with bloom')"
            className="flex-1 min-w-0 h-7 px-2 rounded-[8px] border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.025] dark:bg-white/[0.04] text-xs text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#94A3B8] outline-none focus:border-violet-500/60 select-text"
          />
          <button
            type="submit"
            disabled={busy || !prompt.trim()}
            className="h-7 px-2.5 rounded-[8px] bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-45 shrink-0"
          >
            <Send className="w-3 h-3" />
            <span>Direct</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Director"
            className="w-7 h-7 rounded-[8px] text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none]">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q.label}
              type="button"
              disabled={busy}
              onClick={() => void runPrompt(q.prompt)}
              className="h-6 px-2 rounded-[6px] border border-black/[0.07] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.04] hover:border-violet-500/45 hover:text-violet-600 dark:hover:text-violet-300 text-[10.5px] font-medium text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap cursor-pointer transition-colors shrink-0 disabled:opacity-45"
            >
              {q.label}
            </button>
          ))}
        </div>

        {lastResult && (
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/[0.055] dark:border-white/[0.07] text-[10.5px]">
            <span className="text-[#475569] dark:text-[#CBD5E1] truncate">
              <strong className="font-semibold text-violet-600 dark:text-violet-300">
                {lastResult.engine === 'local' ? 'Studio Director' : `AI (${lastResult.engine})`}:
              </strong>{' '}
              {lastResult.summary}
            </span>
            <button
              type="button"
              onClick={onUndo}
              className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline font-medium shrink-0 cursor-pointer"
            >
              <Undo2 className="w-3 h-3" />
              <span>Undo</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
