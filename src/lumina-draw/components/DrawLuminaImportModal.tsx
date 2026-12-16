import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, GitBranch, Loader2, Plus, Search, X } from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import { parseDiagramTextToElements } from '../engine/mermaidImport';
import { randomSeed, uid } from '../geometry/math';
import type { DrawElement } from '../types/draw';

interface PaperSummary {
  id?: number;
  arxivId: string;
  title: string;
  authors: string;
  abstract: string;
  publishedAt?: string;
}

interface DrawLuminaImportModalProps {
  open: boolean;
  initialTab?: 'mermaid' | 'papers';
  onClose: () => void;
  onInsertElements: (elements: DrawElement[], label: string) => void;
}

const SAMPLE_FLOW = `flowchart LR
  subgraph Retrieval["Local Hybrid Retrieval"]
    Q(("User Query")) --> B["BM25 Lexical"]
    Q --> V["pgvector Dense"]
    B --> R{"RRF Fusion"}
    V --> R
  end
  R -->|"Top-K"| L["Grounded LLM Reply"]
  L -.->|"Verify"| J["AI Judge"]`;

export function DrawLuminaImportModal({
  open,
  initialTab = 'mermaid',
  onClose,
  onInsertElements,
}: DrawLuminaImportModalProps) {
  const [tab, setTab] = useState<'mermaid' | 'papers'>(initialTab);
  const [diagramInput, setDiagramInput] = useState(SAMPLE_FLOW);
  const [localPapers, setLocalPapers] = useState<PaperSummary[]>([]);
  const [arxivResults, setArxivResults] = useState<PaperSummary[]>([]);
  const [paperQuery, setPaperQuery] = useState('');
  const [loadingLocal, setLoadingLocal] = useState(false);
  const [searchingArxiv, setSearchingArxiv] = useState(false);
  const [paperError, setPaperError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || tab !== 'papers') return;
    let cancelled = false;
    setLoadingLocal(true);
    setPaperError(null);
    void apiJson<{ papers: PaperSummary[] }>('/api/papers')
      .then((res) => {
        if (!cancelled) setLocalPapers(res.papers ?? []);
      })
      .catch(() => {
        if (!cancelled) setLocalPapers([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingLocal(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab]);

  const parsedPreview = useMemo(() => parseDiagramTextToElements(diagramInput, 120, 120), [diagramInput]);

  if (!open) return null;

  const handleSearchArxiv = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = paperQuery.trim();
    if (!q) return;
    setSearchingArxiv(true);
    setPaperError(null);
    try {
      const res = await apiJson<{ papers: PaperSummary[] }>(
        `/api/arxiv/search?q=${encodeURIComponent(q)}&limit=8`
      );
      setArxivResults(res.papers ?? []);
      if (!res.papers?.length) {
        setPaperError('No papers found for that query.');
      }
    } catch (err) {
      setPaperError(err instanceof Error ? err.message : 'Unable to reach paper search API.');
    } finally {
      setSearchingArxiv(false);
    }
  };

  const handleInsertPaperCard = (paper: PaperSummary) => {
    const cleanAbstract = paper.abstract.replace(/\s+/g, ' ').trim();
    const snippet = cleanAbstract.length > 155 ? `${cleanAbstract.slice(0, 152)}…` : cleanAbstract;
    const sourceTag = paper.arxivId
      ? paper.arxivId.startsWith('localpdf-')
        ? 'Local PDF'
        : paper.arxivId.startsWith('local')
          ? 'Local Note'
          : `arXiv:${paper.arxivId}`
      : 'Local Corpus';
    const card: DrawElement = {
      id: uid(),
      type: 'card',
      x: 120,
      y: 120,
      width: 300,
      height: 158,
      angle: 0,
      seed: randomSeed(),
      strokeColor: '#2563eb',
      backgroundColor: 'transparent',
      fillStyle: 'tint',
      strokeWidth: 1.5,
      strokeStyle: 'solid',
      roughness: 0,
      roundness: 'round',
      opacity: 100,
      cardKind: 'paper',
      cardTitle: paper.title.trim(),
      cardSource: sourceTag,
      cardRefId: paper.arxivId || (paper.id ? String(paper.id) : undefined),
      text: snippet,
      fontFamily: 'sans',
      fontSize: 15,
      textAlign: 'left',
      updatedAt: Date.now(),
    };
    onInsertElements([card], `Inserted paper card "${paper.title.slice(0, 40)}"`);
    onClose();
  };

  const displayedPapers = arxivResults.length > 0 ? arxivResults : localPapers;

  return createPortal(
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Build diagram or insert Lumina research cards"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#171A21] border border-black/[0.1] dark:border-white/[0.12] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/[0.07] dark:border-white/[0.08]">
          <div className="flex items-center gap-4">
            <h3 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
              Build on Lumina Canvas
            </h3>
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/[0.045] dark:bg-white/[0.06]">
              <button
                type="button"
                onClick={() => setTab('mermaid')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  tab === 'mermaid'
                    ? 'bg-white dark:bg-[#232834] text-[#181B20] dark:text-[#ECEFF4] shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Mermaid &amp; Quick Flow</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('papers')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  tab === 'papers'
                    ? 'bg-white dark:bg-[#232834] text-[#181B20] dark:text-[#ECEFF4] shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Papers to Cards</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 rounded-lg text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {tab === 'mermaid' ? (
          <div className="p-5 space-y-3.5 overflow-y-auto">
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
              Paste any Mermaid flowchart (including subgraphs) or write quick arrow lines like{' '}
              <code className="font-mono text-[#181B20] dark:text-[#ECEFF4]">Query -&gt; Search -&gt; Rerank -&gt; Answer</code>.
              Lumina converts it locally into editable shapes, frames, and bound arrows.
            </p>
            <textarea
              value={diagramInput}
              onChange={(e) => setDiagramInput(e.target.value)}
              rows={9}
              spellCheck={false}
              className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-[#f8fafc] dark:bg-[#10131a] p-3 font-mono text-xs text-[#181B20] dark:text-[#ECEFF4] outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA] resize-y leading-relaxed"
              placeholder="flowchart LR&#10;  A[User Prompt] --> B[Hybrid Search]&#10;  B --> C[Cited Reply]"
            />
            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="text-xs text-[#64748B] dark:text-[#94A3B8] font-mono tabular-nums">
                {parsedPreview.nodeCount} nodes · {parsedPreview.edgeCount} connectors · {parsedPreview.direction} layout
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={parsedPreview.elements.length === 0}
                  onClick={() => {
                    onInsertElements(
                      parsedPreview.elements,
                      `Built ${parsedPreview.nodeCount} nodes & ${parsedPreview.edgeCount} arrows`
                    );
                    onClose();
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  Insert onto Canvas
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-3.5 overflow-y-auto">
            <form onSubmit={(e) => void handleSearchArxiv(e)} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={paperQuery}
                  onChange={(e) => setPaperQuery(e.target.value)}
                  placeholder="Search arXiv / OpenAlex papers (e.g. retrieval augmented generation)…"
                  className="w-full h-9 pl-8 pr-3 rounded-lg border border-black/[0.1] dark:border-white/[0.12] bg-[#f8fafc] dark:bg-[#10131a] text-xs text-[#181B20] dark:text-[#ECEFF4] outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA]"
                />
              </div>
              <button
                type="submit"
                disabled={searchingArxiv || !paperQuery.trim()}
                className="h-9 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
              >
                {searchingArxiv && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Search arXiv</span>
              </button>
            </form>

            {paperError && (
              <p className="text-xs text-amber-700 dark:text-amber-300">{paperError}</p>
            )}

            <div className="flex items-center justify-between text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              <span>
                {arxivResults.length > 0
                  ? `Search results (${arxivResults.length})`
                  : `Local PostgreSQL Library (${localPapers.length})`}
              </span>
              {arxivResults.length > 0 && (
                <button
                  type="button"
                  onClick={() => setArxivResults([])}
                  className="text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  Show local library
                </button>
              )}
            </div>

            {loadingLocal && displayedPapers.length === 0 ? (
              <div className="py-10 flex items-center justify-center text-xs text-[#64748B] gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading papers…</span>
              </div>
            ) : displayedPapers.length === 0 ? (
              <div className="py-10 text-center space-y-1.5 border border-dashed border-black/[0.1] dark:border-white/[0.12] rounded-xl">
                <p className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4]">
                  No local papers ingested yet
                </p>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Search arXiv above to pull any paper straight onto your canvas as a Knowledge Card.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.07] border border-black/[0.08] dark:border-white/[0.09] rounded-xl overflow-hidden max-h-[42vh] overflow-y-auto">
                {displayedPapers.map((paper) => (
                  <div
                    key={paper.arxivId || paper.title}
                    className="p-3 flex items-start justify-between gap-3 hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] leading-snug">
                        {paper.title}
                      </div>
                      <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
                        {paper.arxivId ? `arXiv:${paper.arxivId}` : 'Local'} · {paper.authors || 'Unknown authors'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleInsertPaperCard(paper)}
                      className="h-7 px-2.5 rounded-lg border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1e232e] hover:border-[#2563EB]/50 text-[11px] font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA]" />
                      <span>Add Card</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
