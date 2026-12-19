import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Loader2, Sparkles, StickyNote, Wrench, X } from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import type { AIProviderId } from '../../types/lumina';
import type { SlideDeckDocument, SlideReviewReport, SlideReviewSuggestion } from '../slideTypes';

interface SlideReviewModalProps {
  deck: SlideDeckDocument;
  activeProvider?: AIProviderId;
  activeModel?: string;
  isBusy: boolean;
  onFixSlide: (slideIndex: number, fixInstruction: string) => Promise<void>;
  onGenerateAllNotes: () => Promise<void>;
  onSelectSlide: (slideIndex: number) => void;
  onClose: () => void;
}

export function SlideReviewModal({
  deck,
  activeProvider,
  activeModel,
  isBusy,
  onFixSlide,
  onGenerateAllNotes,
  onSelectSlide,
  onClose,
}: SlideReviewModalProps) {
  const [report, setReport] = useState<SlideReviewReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fixingIdx, setFixingIdx] = useState<number | null>(null);
  const [fixedKeys, setFixedKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    const run = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const resp = await apiJson<{ report: SlideReviewReport }>('/api/slides/review', {
          method: 'POST',
          body: JSON.stringify({
            deck,
            provider: activeProvider,
            model: activeModel,
          }),
        });
        if (active && resp?.report) {
          setReport(resp.report);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to review deck right now.');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [deck.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleApplyFix = async (s: SlideReviewSuggestion, key: string) => {
    setFixingIdx(s.slideIndex);
    try {
      await onFixSlide(s.slideIndex, s.fixInstruction);
      setFixedKeys((prev) => new Set(prev).add(key));
    } finally {
      setFixingIdx(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AI Pitch Coach"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[600px] max-h-[82vh] flex flex-col rounded-[14px] bg-white dark:bg-[#171B26] border border-black/[0.09] dark:border-white/[0.1] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08]">
          <div>
            <h2 className="text-[15px] font-semibold text-[#181B20] dark:text-[#F8FAFC] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>AI Pitch Coach</span>
            </h2>
            <p className="text-[12px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              Executive pacing, clarity audit, and 1-click slide fixes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {isLoading ? (
            <div className="h-48 flex items-center justify-center gap-2.5 text-[13px] text-[#64748B] dark:text-[#94A3B8]">
              <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
              <span>Reviewing narrative flow and slide clarity…</span>
            </div>
          ) : error ? (
            <div className="rounded-[10px] p-4 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-[12.5px]">
              {error}
            </div>
          ) : report ? (
            <>
              {/* Summary + Estimated Pacing */}
              <div className="rounded-[10px] p-4 bg-[#F8FAFC] dark:bg-[#12161F] border border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[#181B20] dark:text-[#F8FAFC]">
                    Narrative Assessment
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    <span>~{report.estimatedMinutes} min talk</span>
                  </span>
                </div>
                <p className="text-[12.5px] leading-relaxed text-[#374151] dark:text-[#CBD5E1]">
                  {report.overallFeedback}
                </p>
                {report.strengths.length > 0 && (
                  <ul className="pt-1 space-y-1">
                    {report.strengths.map((str, i) => (
                      <li
                        key={i}
                        className="text-[12px] text-[#525A69] dark:text-[#94A3B8] flex items-start gap-2"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{str}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Actionable Per-Slide Suggestions */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[#181B20] dark:text-[#F8FAFC]">
                    Recommended Improvements
                  </span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void onGenerateAllNotes()}
                    className="h-7 px-2.5 rounded-[7px] border border-black/[0.09] dark:border-white/[0.11] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    <StickyNote className="w-3 h-3" />
                    <span>Write All Speaker Notes</span>
                  </button>
                </div>

                {report.suggestions.length === 0 ? (
                  <div className="rounded-[10px] p-4 border border-black/[0.06] dark:border-white/[0.08] text-[12.5px] text-[#525A69] dark:text-[#94A3B8]">
                    This deck is sharp and well-paced — no urgent slide issues detected.
                  </div>
                ) : (
                  report.suggestions.map((s, idx) => {
                    const key = `${s.slideIndex}-${idx}`;
                    const isFixed = fixedKeys.has(key);
                    const isFixingThis = fixingIdx === s.slideIndex;
                    return (
                      <div
                        key={key}
                        className="rounded-[10px] p-3.5 border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#131722] flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <button
                            type="button"
                            onClick={() => onSelectSlide(s.slideIndex)}
                            className="text-[12px] font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer text-left"
                          >
                            Slide {s.slideIndex + 1} · {s.slideTitle}
                          </button>
                          <p className="text-[12px] text-[#374151] dark:text-[#CBD5E1] leading-snug">
                            {s.issue}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={isBusy || isFixingThis || isFixed}
                          onClick={() => void handleApplyFix(s, key)}
                          className={`h-7 px-2.5 rounded-[7px] text-[11.5px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                            isFixed
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : 'bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 text-white'
                          }`}
                        >
                          {isFixingThis ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : isFixed ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <Wrench className="w-3 h-3" />
                          )}
                          <span>{isFixed ? 'Fixed' : 'Fix Slide'}</span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
