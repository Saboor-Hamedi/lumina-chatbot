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
      {/* Slim Document Paper Toolbar */}
      <div className="shrink-0 h-11 px-5 border-b border-slate-200/80 dark:border-white/10 bg-white/90 dark:bg-[#131722]/90 backdrop-blur flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
            <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Document Studio
          </span>
          <span className="text-slate-300 dark:text-white/20">|</span>
          <div className="inline-flex rounded-md border border-slate-200 dark:border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => setPaperSize('a4')}
              className={`px-2 py-0.5 text-[11px] font-medium transition-colors ${
                paperSize === 'a4'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              A4
            </button>
            <button
              type="button"
              onClick={() => setPaperSize('letter')}
              className={`px-2 py-0.5 text-[11px] font-medium transition-colors ${
                paperSize === 'letter'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              US Letter
            </button>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {deck.slides.length} {deck.slides.length === 1 ? 'section' : 'sections'}
          </span>
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              <Check className="w-3 h-3" /> Section updated
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onAddSection('bullets')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
            title="Append new text section"
          >
            <List className="w-3.5 h-3.5" /> + Section
          </button>
          <button
            type="button"
            onClick={() => onAddSection('table')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
            title="Append data table section"
          >
            <Table2 className="w-3.5 h-3.5" /> + Table
          </button>
          <button
            type="button"
            onClick={() => onAddSection('math')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
            title="Append LaTeX equation section"
          >
            <Sigma className="w-3.5 h-3.5" /> + Formula
          </button>
          <span className="text-slate-300 dark:text-white/15">|</span>
          <button
            type="button"
            onClick={onExportDocx}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export .docx
          </button>
          <button
            type="button"
            onClick={onExportPdf}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 transition-colors disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5" />
            PDF
          </button>
        </div>
      </div>

      {/* Scrollable A4/Letter Paper Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-8">
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className={`mx-auto bg-white text-slate-900 rounded-sm shadow-[0_8px_36px_rgba(15,23,42,0.12)] border border-slate-200/90 transition-all ${
            paperSize === 'a4' ? 'max-w-[794px]' : 'max-w-[816px]'
          } min-h-[1040px] px-12 sm:px-16 py-14`}
          style={{ fontFamily: tpl.bodyFont }}
        >
          {/* Running Header */}
          {(deck.master?.headerText || deck.brand?.companyName) && (
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-3 mb-8">
              <span>{deck.master?.headerText || deck.brand?.companyName}</span>
              <span>{new Date(deck.updatedAt).toLocaleDateString()}</span>
            </div>
          )}

          {/* Editable Document Title & Subtitle */}
          <div className="mb-10 pb-6 border-b-2" style={{ borderColor: tpl.accent }}>
            <input
              type="text"
              value={deck.title}
              onChange={(e) =>
                onChangeDeck((prev) => ({
                  ...prev,
                  title: e.target.value,
                  updatedAt: new Date().toISOString(),
                }))
              }
              className="w-full text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 bg-transparent outline-none focus:bg-slate-50 rounded px-1 -mx-1"
              style={{ fontFamily: tpl.displayFont }}
              placeholder="Document Title"
            />
            <input
              type="text"
              value={deck.subtitle || ''}
              onChange={(e) =>
                onChangeDeck((prev) => ({
                  ...prev,
                  subtitle: e.target.value,
                  updatedAt: new Date().toISOString(),
                }))
              }
              className="w-full mt-2 text-base text-slate-600 bg-transparent outline-none focus:bg-slate-50 rounded px-1 -mx-1"
              placeholder="Subtitle, summary, or author note…"
            />
          </div>

          {/* Document Sections */}
          <div className="space-y-9">
            {deck.slides.map((slide, idx) => (
              <section
                key={slide.id}
                className="group relative rounded-lg p-3 -mx-3 hover:bg-slate-50/70 transition-colors"
              >
                {/* Hover Section Controls */}
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span
                    className="text-[11px] font-bold uppercase tracking-wider"
                    style={{ color: tpl.accent }}
                  >
                    {slide.kicker || `Section ${String(idx + 1).padStart(2, '0')}`}
                  </span>
                  <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-1.5 transition-opacity">
                    <button
                      type="button"
                      disabled={rewritingIdx !== null || isAiBusy}
                      onClick={() =>
                        setCustomRewriteIdx(customRewriteIdx === idx ? null : idx)
                      }
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors disabled:opacity-50"
                    >
                      {rewritingIdx === idx ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      AI Rewrite
                    </button>
                    {deck.slides.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteSection(idx)}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        title="Delete section"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Per-Section AI Rewrite Mini Bar */}
                {customRewriteIdx === idx && (
                  <div className="mb-3 p-2.5 rounded-lg bg-blue-50/80 border border-blue-200 flex items-center gap-2">
                    <input
                      type="text"
                      value={customRewritePrompt}
                      onChange={(e) => setCustomRewritePrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && customRewritePrompt.trim()) {
                          void triggerRewrite(idx, customRewritePrompt.trim());
                        }
                      }}
                      placeholder="e.g., Expand with concrete examples, make more formal, or add a comparison…"
                      className="flex-1 text-xs bg-white border border-blue-200 rounded px-2.5 py-1.5 text-slate-800 outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      disabled={rewritingIdx !== null || !customRewritePrompt.trim()}
                      onClick={() => void triggerRewrite(idx, customRewritePrompt.trim())}
                      className="px-2.5 py-1.5 rounded text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      Apply
                    </button>
                  </div>
                )}

                {/* Section Heading */}
                <input
                  type="text"
                  value={slide.title}
                  onChange={(e) => updateSlide(idx, { title: e.target.value })}
                  className="w-full text-xl font-bold text-slate-900 bg-transparent outline-none focus:bg-white rounded px-1 -mx-1"
                  style={{ fontFamily: tpl.displayFont }}
                />

                {slide.subtitle !== undefined && (
                  <input
                    type="text"
                    value={slide.subtitle || ''}
                    onChange={(e) => updateSlide(idx, { subtitle: e.target.value })}
                    className="w-full mt-1 text-sm text-slate-500 bg-transparent outline-none focus:bg-white rounded px-1 -mx-1"
                    placeholder="Optional section lead-in…"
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
