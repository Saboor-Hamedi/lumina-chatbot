import React, { useState } from 'react';
import {
  FileText,
  Sparkles,
  Plus,
  Trash2,
  Download,
  FileDown,
  Loader2,
  Check,
  Table2,
  Sigma,
  List,
} from 'lucide-react';
import { resolveSlideTemplate } from '../data/slideTemplates';
import type { SlideDeckDocument, SlideItem, SlideLayoutId } from '../slideTypes';
import { KatexMathBlock } from './KatexMathBlock';

interface DocumentStudioViewProps {
  deck: SlideDeckDocument;
  onChangeDeck: (updater: (prev: SlideDeckDocument) => SlideDeckDocument) => void;
  onExportDocx: () => void;
  onExportPdf: () => void;
  onAiRewriteSection: (slideIndex: number, instruction: string) => Promise<void>;
  onAddSection: (layout: SlideLayoutId) => void;
  onDeleteSection: (slideIndex: number) => void;
  isExporting?: boolean;
  isAiBusy?: boolean;
}

/**
 * Dedicated A4 / Letter Document Studio for Word (.docx) & PDF reports, essays,
 * lesson handouts, and technical briefs. Renders the active deck as a clean
 * continuous paper document with live inline editing and per-section AI rewrite.
 */
export const DocumentStudioView: React.FC<DocumentStudioViewProps> = ({
  deck,
  onChangeDeck,
  onExportDocx,
  onExportPdf,
  onAiRewriteSection,
  onAddSection,
  onDeleteSection,
  isExporting = false,
  isAiBusy = false,
}) => {
  const tpl = resolveSlideTemplate(deck.templateId, deck.brand, deck.master);
  const [paperSize, setPaperSize] = useState<'a4' | 'letter'>('a4');
  const [rewritingIdx, setRewritingIdx] = useState<number | null>(null);
  const [customRewriteIdx, setCustomRewriteIdx] = useState<number | null>(null);
  const [customRewritePrompt, setCustomRewritePrompt] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const isRtl = deck.direction === 'rtl';

  const updateSlide = (idx: number, patch: Partial<SlideItem>) => {
    onChangeDeck((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      slides: prev.slides.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const triggerRewrite = async (idx: number, prompt: string) => {
    if (isAiBusy || rewritingIdx !== null) return;
    setRewritingIdx(idx);
    try {
      await onAiRewriteSection(idx, prompt);
      setCustomRewriteIdx(null);
      setCustomRewritePrompt('');
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setRewritingIdx(null);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-100/80 dark:bg-[#0D1017] overflow-hidden">
      {/* Calm Unified Paper Bar (exports live cleanly in the top Export ribbon tab) */}
      <div className="shrink-0 h-9 px-5 border-b border-black/[0.06] dark:border-white/[0.07] bg-white/75 dark:bg-[#131722]/80 backdrop-blur flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-[11.5px] text-slate-600 dark:text-slate-300">
          <div className="inline-flex p-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08]">
            <button
              type="button"
              onClick={() => setPaperSize('a4')}
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                paperSize === 'a4'
                  ? 'bg-white dark:bg-[#242B3D] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              A4
            </button>
            <button
              type="button"
              onClick={() => setPaperSize('letter')}
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                paperSize === 'letter'
                  ? 'bg-white dark:bg-[#242B3D] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              Letter
            </button>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {deck.slides.length} {deck.slides.length === 1 ? 'section' : 'sections'}
          </span>
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              <Check className="w-3 h-3" /> Updated
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onAddSection('bullets')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
            title="Append new text section"
          >
            <List className="w-3 h-3" /> Section
          </button>
          <button
            type="button"
            onClick={() => onAddSection('table')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
            title="Append data table section"
          >
            <Table2 className="w-3 h-3" /> Table
          </button>
          <button
            type="button"
            onClick={() => onAddSection('math')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
            title="Append LaTeX equation section"
          >
            <Sigma className="w-3 h-3" /> Formula
          </button>
        </div>
      </div>

      {/* Scrollable A4/Letter Paper Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-7 lg:px-10">
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className={`mx-auto bg-white text-slate-900 rounded-[10px] shadow-[0_14px_44px_rgba(15,23,42,0.11)] dark:shadow-[0_18px_52px_rgba(0,0,0,0.42)] ring-1 ring-black/[0.06] dark:ring-white/[0.08] transition-all ${
            paperSize === 'a4' ? 'max-w-[820px]' : 'max-w-[840px]'
          } min-h-[1040px] px-10 sm:px-16 py-12`}
          style={{ fontFamily: tpl.bodyFont }}
        >
          {/* Running Header */}
          {(deck.master?.headerText || deck.brand?.companyName) && (
            <div className="flex items-center justify-between text-[11px] tracking-wide text-slate-400 border-b border-slate-100 pb-3 mb-7">
              <span>{deck.master?.headerText || deck.brand?.companyName}</span>
              <span className="tabular-nums">{new Date(deck.updatedAt).toLocaleDateString()}</span>
            </div>
          )}

          {/* Fully Visible Wrapping Document Title & Subtitle */}
          <div className="mb-9 pb-6 border-b" style={{ borderColor: `${tpl.accent}40` }}>
            <div className="w-12 h-[3px] rounded-full mb-4" style={{ backgroundColor: tpl.accent }} />
            <textarea
              rows={1}
              value={deck.title}
              onChange={(e) =>
                onChangeDeck((prev) => ({
                  ...prev,
                  title: e.target.value,
                  updatedAt: new Date().toISOString(),
                }))
              }
              className="w-full text-[28px] sm:text-[34px] leading-[1.18] font-bold tracking-tight text-slate-950 bg-transparent outline-none focus:bg-slate-50/80 rounded-lg px-1.5 -mx-1.5 py-0.5 resize-none overflow-hidden"
              style={{ fontFamily: tpl.displayFont, fieldSizing: 'content' } as React.CSSProperties}
              placeholder="Document Title"
            />
            {deck.subtitle && (
              <textarea
                rows={1}
                value={deck.subtitle}
                onChange={(e) =>
                  onChangeDeck((prev) => ({
                    ...prev,
                    subtitle: e.target.value,
                    updatedAt: new Date().toISOString(),
                  }))
                }
                className="w-full mt-2 text-[15.5px] leading-relaxed text-slate-600 bg-transparent outline-none focus:bg-slate-50/80 rounded-lg px-1.5 -mx-1.5 py-0.5 resize-none overflow-hidden"
                style={{ fieldSizing: 'content' } as React.CSSProperties}
                placeholder="Subtitle or summary…"
              />
            )}
          </div>

          {/* Document Sections */}
          <div className="space-y-8">
            {deck.slides.map((slide, idx) => (
              <section
                key={slide.id}
                id={`doc-section-${idx}`}
                className="group relative rounded-xl p-3.5 -mx-3.5 hover:bg-slate-50/80 transition-colors"
              >
                {/* Minimal Hover Section Controls (no oversized SECTION 01 badge) */}
                <div className="flex items-center justify-between gap-2 mb-1">
                  {slide.kicker ? (
                    <span
                      className="text-[11px] font-semibold tracking-wide"
                      style={{ color: tpl.accent }}
                    >
                      {slide.kicker}
                    </span>
                  ) : (
                    <span className="text-[10.5px] font-medium text-slate-400 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                  )}
                  <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-1.5 transition-opacity">
                    <button
                      type="button"
                      disabled={rewritingIdx !== null || isAiBusy}
                      onClick={() =>
                        setCustomRewriteIdx(customRewriteIdx === idx ? null : idx)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {rewritingIdx === idx ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      Rewrite
                    </button>
                    {deck.slides.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteSection(idx)}
                        className="p-1 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Delete section"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Per-Section AI Rewrite Mini Bar */}
                {customRewriteIdx === idx && (
                  <div className="mb-3 p-2 rounded-xl bg-blue-50/80 border border-blue-200 flex items-center gap-2">
                    <input
                      type="text"
                      value={customRewritePrompt}
                      onChange={(e) => setCustomRewritePrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && customRewritePrompt.trim()) {
                          void triggerRewrite(idx, customRewritePrompt.trim());
                        }
                      }}
                      placeholder="e.g., Expand with concrete examples, simplify, or convert to a comparison…"
                      className="flex-1 text-xs bg-white border border-blue-200 rounded-lg px-2.5 py-1.5 text-slate-800 outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      disabled={rewritingIdx !== null || !customRewritePrompt.trim()}
                      onClick={() => void triggerRewrite(idx, customRewritePrompt.trim())}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                )}

                {/* Fully Visible Wrapping Section Heading */}
                <textarea
                  rows={1}
                  value={slide.title}
                  onChange={(e) => updateSlide(idx, { title: e.target.value })}
                  className="w-full text-[21px] leading-[1.3] font-bold text-slate-900 bg-transparent outline-none focus:bg-white rounded-lg px-1.5 -mx-1.5 py-0.5 resize-none overflow-hidden"
                  style={{ fontFamily: tpl.displayFont, fieldSizing: 'content' } as React.CSSProperties}
                />

                {slide.subtitle && (
                  <textarea
                    rows={1}
                    value={slide.subtitle}
                    onChange={(e) => updateSlide(idx, { subtitle: e.target.value })}
                    className="w-full mt-1 text-[13.5px] leading-relaxed text-slate-500 bg-transparent outline-none focus:bg-white rounded-lg px-1.5 -mx-1.5 resize-none overflow-hidden"
                    style={{ fieldSizing: 'content' } as React.CSSProperties}
                    placeholder="Section lead-in…"
                  />
                )}

                {/* Bullets / Paragraphs */}
                {slide.bullets && slide.bullets.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {slide.bullets.map((b, bi) => (
                      <li key={bi} className="flex items-start gap-2.5 text-[14.5px] leading-relaxed text-slate-800">
                        <span
                          className="mt-2 w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: tpl.accent }}
                        />
                        <textarea
                          rows={Math.max(1, Math.ceil(b.length / 76))}
                          value={b}
                          onChange={(e) => {
                            const next = [...(slide.bullets ?? [])];
                            next[bi] = e.target.value;
                            updateSlide(idx, { bullets: next });
                          }}
                          className="flex-1 resize-none bg-transparent outline-none focus:bg-white rounded px-1 -mx-1 leading-relaxed"
                        />
                      </li>
                    ))}
                  </ul>
                )}

                {/* Table */}
                {slide.table && slide.table.headers.length > 0 && (
                  <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr style={{ backgroundColor: tpl.accent, color: tpl.accentText || '#fff' }}>
                          {slide.table.headers.map((h, hi) => (
                            <th key={hi} className="text-left px-3 py-2 font-semibold">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {slide.table.rows.map((r, ri) => (
                          <tr key={ri} className={ri % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                            {slide.table!.headers.map((_, ci) => (
                              <td key={ci} className="px-3 py-2 border-t border-slate-200 text-slate-700">
                                {r[ci] ?? ''}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Math Formula */}
                {slide.math && (
                  <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/90 p-4">
                    <KatexMathBlock expression={slide.math.expression} color="#0F172A" />
                    {slide.math.explanation && (
                      <p className="mt-2 text-xs text-slate-600">{slide.math.explanation}</p>
                    )}
                    {slide.math.steps && slide.math.steps.length > 0 && (
                      <ol className="mt-2.5 space-y-1 text-xs text-slate-700 list-decimal list-inside">
                        {slide.math.steps.map((st, si) => (
                          <li key={si}>{st}</li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}

                {/* Metrics */}
                {slide.metrics && slide.metrics.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {slide.metrics.map((m, mi) => (
                      <div key={mi} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="text-xl font-bold text-slate-900">{m.value}</div>
                        <div className="text-xs font-semibold mt-0.5" style={{ color: tpl.accent }}>
                          {m.label}
                        </div>
                        {m.detail && <div className="text-[11px] text-slate-500 mt-0.5">{m.detail}</div>}
                      </div>
                    ))}
                  </div>
                )}

                {/* Comparison */}
                {slide.comparison && (
                  <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr style={{ backgroundColor: tpl.accent, color: tpl.accentText || '#fff' }}>
                          <th className="text-left px-3 py-2">Dimension</th>
                          <th className="text-left px-3 py-2">{slide.comparison.leftHeader}</th>
                          <th className="text-left px-3 py-2">{slide.comparison.rightHeader}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {slide.comparison.rows.map((r, ri) => (
                          <tr key={ri} className={ri % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                            <td className="px-3 py-2 border-t border-slate-200 font-semibold text-slate-800">{r.label}</td>
                            <td className="px-3 py-2 border-t border-slate-200 text-slate-600">{r.left}</td>
                            <td className="px-3 py-2 border-t border-slate-200 text-slate-800">{r.right}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Code */}
                {slide.code && (
                  <pre className="mt-4 rounded-lg bg-slate-900 text-slate-100 p-4 text-xs font-mono overflow-x-auto">
                    <code>{slide.code.code}</code>
                  </pre>
                )}

                {/* Quiz */}
                {slide.quiz && (
                  <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                    <div className="font-semibold text-slate-900">Q: {slide.quiz.question}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {slide.quiz.options.map((opt, oi) => (
                        <div
                          key={oi}
                          className={`px-2.5 py-1.5 rounded border ${
                            oi === slide.quiz!.correctIndex
                              ? 'border-emerald-400 bg-emerald-50 text-emerald-900 font-medium'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {String.fromCharCode(65 + oi)}. {opt}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Key Callout */}
                {slide.callout && (
                  <div
                    className="mt-3 px-3.5 py-2.5 rounded-r-md border-l-4 bg-slate-50 text-xs font-medium text-slate-700"
                    style={{ borderColor: tpl.accent }}
                  >
                    {slide.callout}
                  </div>
                )}

                {/* Editable Notes / Footnote */}
                {slide.notes && (
                  <textarea
                    rows={2}
                    value={slide.notes}
                    onChange={(e) => updateSlide(idx, { notes: e.target.value })}
                    className="w-full mt-2 text-xs italic text-slate-500 bg-transparent outline-none focus:bg-white rounded px-1 -mx-1 resize-none"
                    placeholder="Section notes…"
                  />
                )}
              </section>
            ))}
          </div>

          {/* Quick Append Button at Bottom of Page */}
          <div className="mt-10 pt-6 border-t border-slate-100 flex items-center justify-center">
            <button
              type="button"
              onClick={() => onAddSection('bullets')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium text-slate-500 hover:text-slate-900 border border-dashed border-slate-300 hover:border-slate-400 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Add section to document
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
