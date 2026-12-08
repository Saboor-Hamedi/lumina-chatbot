import React, { useEffect, useState } from 'react';
import {
  Check,
  Database,
  Download,
  FileText,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { useIslandResize } from '../hooks/useIslandResize';
import { LuminaSelect } from './LuminaSelect';
import type { ArxivPaper, IngestionSummary, PaperRecord } from '../types/lumina';

interface FacultyOption {
  id: string;
  label: string;
}

interface ArxivLibraryProps {
  faculties: FacultyOption[];
  initialPdfArxivId: string | null;
  onClearInitialPdf: () => void;
  onCorpusChanged: () => void;
  onNotify: (title: string, description: string, variant: 'info' | 'success' | 'warning' | 'error') => void;
}

export function ArxivLibrary({
  faculties,
  initialPdfArxivId,
  onClearInitialPdf,
  onCorpusChanged,
  onNotify,
}: ArxivLibraryProps) {
  const [subTab, setSubTab] = useState<'arxiv' | 'library' | 'note'>('arxiv');
  const [faculty, setFaculty] = useState('cs_ir');
  const [query, setQuery] = useState('hybrid search dense retrieval bm25');
  const [searching, setSearching] = useState(false);
  const [arxivResults, setArxivResults] = useState<ArxivPaper[]>([]);
  const [libraryPapers, setLibraryPapers] = useState<PaperRecord[]>([]);
  const [ingestingId, setIngestingId] = useState<string | null>(null);

  const [activePdfPaper, setActivePdfPaper] = useState<{
    arxivId: string;
    title: string;
    authors: string;
    faculty: string;
    abstract: string;
    categories: string[];
    publishedAt: string;
    ingested: boolean;
  } | null>(null);

  const [noteTitle, setNoteTitle] = useState('');
  const [noteFaculty, setNoteFaculty] = useState('Research Notes');
  const [noteBody, setNoteBody] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const pdfResize = useIslandResize({
    storageKey: 'lumina:pdf-pane-width',
    defaultWidth: 540,
    minWidth: 320,
    maxWidth: 960,
    side: 'right',
    collapseThreshold: 220,
    onCollapse: () => setActivePdfPaper(null),
  });

  const loadLibrary = async () => {
    try {
      const data = await apiJson<{ papers: PaperRecord[] }>('/api/papers');
      setLibraryPapers(data.papers);
    } catch {
      // Handled quietly
    }
  };

  useEffect(() => {
    void loadLibrary();
  }, []);

  useEffect(() => {
    if (initialPdfArxivId) {
      const matched = libraryPapers.find((p) => p.arxivId === initialPdfArxivId);
      setActivePdfPaper({
        arxivId: initialPdfArxivId,
        title: matched?.title || `arXiv:${initialPdfArxivId}`,
        authors: matched?.authors || 'arXiv Preprint',
        faculty: matched?.faculty || 'Research',
        abstract: matched?.abstract || '',
        categories: matched ? matched.categories.split(',').map((s) => s.trim()) : ['cs.IR'],
        publishedAt: matched?.publishedAt || '',
        ingested: Boolean(matched),
      });
      onClearInitialPdf();
    }
  }, [initialPdfArxivId, libraryPapers, onClearInitialPdf]);

  const handleArxivSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSearching(true);
    try {
      const params = new URLSearchParams({
        q: query.trim(),
        faculty,
        limit: '12',
      });
      const data = await apiJson<{ papers: ArxivPaper[] }>(`/api/arxiv/search?${params.toString()}`);
      setArxivResults(data.papers);
    } catch (err) {
      onNotify(
        'arXiv search unavailable',
        err instanceof Error ? err.message : 'Switch to Offline Library to browse local papers.',
        'warning'
      );
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    void handleArxivSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleIngestPaper = async (paper: {
    arxivId: string;
    title: string;
    authors: string[] | string;
    abstract: string;
    categories: string[];
    faculty: string;
    publishedAt: string;
  }) => {
    setIngestingId(paper.arxivId);
    try {
      const data = await apiJson<{ summary: IngestionSummary }>('/api/papers/ingest', {
        method: 'POST',
        body: JSON.stringify(paper),
      });
      const s = data.summary;
      onNotify(
        `Ingested ${s.arxivId} into Local PostgreSQL`,
        `${s.successfulInserts} clean chunks embedded (${s.embeddingEngine}${s.noiseRemoved ? `, ${s.noiseRemoved} noise chunks stripped` : ''}) in ${(s.elapsedMs / 1000).toFixed(2)}s.`,
        'success'
      );
      setArxivResults((prev) =>
        prev.map((p) =>
          p.arxivId === s.arxivId ? { ...p, ingested: true, chunkCount: s.successfulInserts } : p
        )
      );
      if (activePdfPaper?.arxivId === s.arxivId) {
        setActivePdfPaper((prev) => (prev ? { ...prev, ingested: true } : prev));
      }
      await loadLibrary();
      onCorpusChanged();
    } catch (err) {
      onNotify(
        'Ingestion failed',
        err instanceof Error ? err.message : 'Unable to parse and embed PDF.',
        'error'
      );
    } finally {
      setIngestingId(null);
    }
  };

  const handleDeletePaper = async (paperId: number, title: string) => {
    try {
      await apiJson(`/api/papers/${paperId}`, { method: 'DELETE' });
      onNotify('Removed paper from index', `Deleted "${title}" and its vector chunks.`, 'info');
      await loadLibrary();
      onCorpusChanged();
    } catch (err) {
      onNotify('Delete failed', err instanceof Error ? err.message : 'Unable to delete paper.', 'error');
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || noteBody.trim().length < 30) return;
    setSavingNote(true);
    try {
      const data = await apiJson<{ summary: IngestionSummary }>('/api/papers/ingest-text', {
        method: 'POST',
        body: JSON.stringify({
          title: noteTitle.trim(),
          faculty: noteFaculty,
          content: noteBody.trim(),
        }),
      });
      onNotify(
        'Local note indexed',
        `Embedded ${data.summary.successfulInserts} clean chunks into local PostgreSQL pgvector.`,
        'success'
      );
      setNoteTitle('');
      setNoteBody('');
      setSubTab('library');
      await loadLibrary();
      onCorpusChanged();
    } catch (err) {
      onNotify('Indexing failed', err instanceof Error ? err.message : 'Unable to index note.', 'error');
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div className="flex-1 min-w-0 h-full flex overflow-hidden">
      <section className="flex-1 min-w-0 h-full flex flex-col bg-white dark:bg-[#1B1D22] overflow-hidden">
        <header className="px-6 py-3.5 border-b border-black/[0.05] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <h1 className="font-display font-semibold text-base text-[#181B20] dark:text-[#ECEFF4]">
              arXiv &amp; Offline PDF Library
            </h1>
            <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
              Filter by faculty, read PDFs natively, strip noise, and embed with fast-local-384 into local PostgreSQL.
            </p>
          </div>

          <div className="inline-flex items-center p-0.5 rounded-[5px] bg-[#F1F3F7] dark:bg-[#14161B] border border-black/[0.05] dark:border-white/[0.06]">
            {[
              { id: 'arxiv', label: 'arXiv Search' },
              { id: 'library', label: `Offline Library (${libraryPapers.length})` },
              { id: 'note', label: 'Add Local Note' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as typeof subTab)}
                className={`px-3 py-1.5 rounded-[4px] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  subTab === t.id
                    ? 'bg-white dark:bg-[#23262F] text-[#181B20] dark:text-[#ECEFF4]'
                    : 'text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </header>

        {subTab === 'arxiv' && (
          <>
            <form
              onSubmit={handleArxivSearch}
              className="px-6 py-3 border-b border-black/[0.05] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#15171C] flex flex-col sm:flex-row gap-2 shrink-0"
            >
              <LuminaSelect
                ariaLabel="Faculty filter"
                value={faculty}
                options={faculties.map((f) => ({ value: f.id, label: f.label }))}
                onChange={setFaculty}
                searchable
                className="sm:w-56"
              />

              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#8E95A5] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search arXiv titles, abstracts, authors..."
                  className="w-full h-9 pl-9 pr-3.5 text-sm rounded-[5px] bg-white dark:bg-[#1D2027] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                />
              </div>

              <button
                type="submit"
                disabled={searching}
                className="h-9 px-4 rounded-[5px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {searching ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Search arXiv</span>
              </button>
            </form>

            <div className="flex-1 overflow-y-auto island-scroll divide-y divide-[#E6EAF0] dark:divide-[#222732]">
              {searching && arxivResults.length === 0 ? (
                <div className="p-6 space-y-4">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="space-y-2 animate-pulse">
                      <div className="h-4 w-2/3 bg-[#EAECEF] dark:bg-[#222732] rounded-[5px]" />
                      <div className="h-3 w-full bg-[#EAECEF] dark:bg-[#222732] rounded-[5px]" />
                    </div>
                  ))}
                </div>
              ) : arxivResults.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#525A69] dark:text-[#8B94A7]">
                  No arXiv preprints found for this faculty and query.
                </div>
              ) : (
                arxivResults.map((paper) => {
                  const isIngesting = ingestingId === paper.arxivId;
                  return (
                    <article
                      key={paper.arxivId}
                      className="px-6 py-4 hover:bg-[#F8F9FB] dark:hover:bg-[#11141A]/50 transition-colors space-y-2.5"
                    >
                      <div className="space-y-1">
                        <h3 className="font-display font-semibold text-sm text-[#111318] dark:text-[#ECEFF4] leading-snug">
                          {paper.title}
                        </h3>
                        <p className="text-xs text-[#525A69] dark:text-[#8B94A7]">
                          {paper.authors.slice(0, 4).join(', ')}
                          {paper.authors.length > 4 ? ` +${paper.authors.length - 4} more` : ''}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#525A69] dark:text-[#8B94A7] font-mono tabular-nums">
                          <span>arXiv:{paper.arxivId}</span>
                          <span>·</span>
                          <span className="font-sans">{paper.faculty}</span>
                          <span>·</span>
                          <span>{paper.publishedAt}</span>
                          {paper.ingested && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-600 dark:text-emerald-400 font-sans font-medium">
                                Indexed ({paper.chunkCount} chunks)
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-[#525A69] dark:text-[#9CA5B8] leading-relaxed line-clamp-3">
                        {paper.abstract}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setActivePdfPaper({
                              arxivId: paper.arxivId,
                              title: paper.title,
                              authors: paper.authors.join(', '),
                              faculty: paper.faculty,
                              abstract: paper.abstract,
                              categories: paper.categories,
                              publishedAt: paper.publishedAt,
                              ingested: Boolean(paper.ingested),
                            })
                          }
                          className="px-3 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#1D4ED8] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Read PDF</span>
                        </button>

                        <a
                          href={`/api/arxiv/pdf/${encodeURIComponent(paper.arxivId)}?download=1`}
                          download={`${paper.arxivId}.pdf`}
                          className="px-3 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#1D4ED8] inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download PDF</span>
                        </a>

                        <button
                          type="button"
                          disabled={isIngesting}
                          onClick={() => void handleIngestPaper(paper)}
                          className={`px-3 py-1.5 rounded-[5px] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                            paper.ingested
                              ? 'border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white'
                          }`}
                        >
                          {isIngesting ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : paper.ingested ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Database className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isIngesting
                              ? 'Tokenizing & Embedding…'
                              : paper.ingested
                                ? 'Re-Ingest PDF'
                                : 'Ingest & Embed'}
                          </span>
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </>
        )}

        {subTab === 'library' && (
          <div className="flex-1 overflow-y-auto island-scroll divide-y divide-[#E6EAF0] dark:divide-[#222732]">
            {libraryPapers.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#525A69] dark:text-[#8B94A7]">
                No papers ingested yet.
              </div>
            ) : (
              libraryPapers.map((paper) => {
                const isArxiv = !paper.arxivId.startsWith('local-');
                return (
                  <article
                    key={paper.id}
                    className="px-6 py-4 hover:bg-[#F8F9FB] dark:hover:bg-[#11141A]/50 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display font-semibold text-sm text-[#111318] dark:text-[#ECEFF4]">
                          {paper.title}
                        </h3>
                        <p className="text-xs text-[#525A69] dark:text-[#8B94A7] mt-0.5 font-mono tabular-nums">
                          {paper.arxivId} · {paper.faculty} · {paper.chunkCount} embedded chunks
                          {paper.hasLocalPdf ? ' · PDF cached offline' : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeletePaper(paper.id, paper.title)}
                        className="p-1.5 rounded-[5px] text-[#8B94A7] hover:text-rose-600 dark:hover:text-rose-400 shrink-0 cursor-pointer"
                        title="Delete from PostgreSQL index"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <p className="text-xs text-[#525A69] dark:text-[#9CA5B8] leading-relaxed line-clamp-2">
                      {paper.abstract}
                    </p>

                    {isArxiv && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setActivePdfPaper({
                              arxivId: paper.arxivId,
                              title: paper.title,
                              authors: paper.authors,
                              faculty: paper.faculty,
                              abstract: paper.abstract,
                              categories: paper.categories.split(',').map((s) => s.trim()),
                              publishedAt: paper.publishedAt || '',
                              ingested: true,
                            })
                          }
                          className="px-3 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#1D4ED8] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Open Offline PDF Reader</span>
                        </button>
                        <a
                          href={`/api/arxiv/pdf/${encodeURIComponent(paper.arxivId)}?download=1`}
                          download={`${paper.arxivId}.pdf`}
                          className="px-3 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#1D4ED8] inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Save PDF</span>
                        </a>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        )}

        {subTab === 'note' && (
          <form onSubmit={handleSaveNote} className="p-6 max-w-2xl space-y-4 overflow-y-auto island-scroll">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#111318] dark:text-[#ECEFF4]">
                Document / Chapter Title
              </label>
              <input
                type="text"
                required
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="e.g., Chapter 3: Hybrid Retrieval Evaluation Methodology"
                className="w-full px-3.5 py-2 text-sm rounded-[5px] bg-[#F5F6F8] dark:bg-[#11141A] border border-[#D9DEE6] dark:border-[#262B36] text-[#111318] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#111318] dark:text-[#ECEFF4]">
                Faculty / Collection
              </label>
              <input
                type="text"
                value={noteFaculty}
                onChange={(e) => setNoteFaculty(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-[5px] bg-[#F5F6F8] dark:bg-[#11141A] border border-[#D9DEE6] dark:border-[#262B36] text-[#111318] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#111318] dark:text-[#ECEFF4]">
                Research Text (500/50 Recursive Splitter &amp; 384-d pgvector Embedding)
              </label>
              <textarea
                rows={10}
                required
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder="Paste abstract, thesis chapter, or paper excerpts..."
                className="w-full px-3.5 py-2.5 text-sm rounded-[5px] bg-[#F5F6F8] dark:bg-[#11141A] border border-[#D9DEE6] dark:border-[#262B36] text-[#111318] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30"
              />
            </div>

            <button
              type="submit"
              disabled={savingNote || !noteTitle.trim() || noteBody.trim().length < 30}
              className="px-4 py-2 rounded-[5px] bg-[#111318] dark:bg-[#1D4ED8] text-white text-xs font-medium hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {savingNote ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Tokenize &amp; Embed into PostgreSQL</span>
            </button>
          </form>
        )}
      </section>

      {activePdfPaper && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize PDF viewer"
            title="Drag to resize PDF · Double-click to reset"
            className="island-resizer"
            {...pdfResize.handleProps}
          />
          <aside
            style={{ width: `${pdfResize.width}px` }}
            className={`shrink-0 h-full overflow-hidden bg-white dark:bg-[#16181F] border-l border-black/[0.07] dark:border-white/[0.08] ${
              pdfResize.isDragging ? '' : 'transition-[width] duration-150 ease-out'
            }`}
          >
            <div
              style={{ width: `${Math.max(pdfResize.width, 360)}px` }}
              className="h-full flex flex-col"
            >
              <header className="px-4 py-3 border-b border-[#E6EAF0] dark:border-[#222732] flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h2 className="font-display font-semibold text-xs text-[#111318] dark:text-[#ECEFF4] truncate">
                    {activePdfPaper.title}
                  </h2>
                  <p className="text-[11px] text-[#525A69] dark:text-[#8B94A7] font-mono truncate">
                    arXiv:{activePdfPaper.arxivId} · {activePdfPaper.faculty}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={`/api/arxiv/pdf/${encodeURIComponent(activePdfPaper.arxivId)}?download=1`}
                    download={`${activePdfPaper.arxivId}.pdf`}
                    className="px-2.5 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#1D4ED8] inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </a>

                  <button
                    type="button"
                    disabled={ingestingId === activePdfPaper.arxivId}
                    onClick={() =>
                      void handleIngestPaper({
                        arxivId: activePdfPaper.arxivId,
                        title: activePdfPaper.title,
                        authors: activePdfPaper.authors,
                        abstract: activePdfPaper.abstract,
                        categories: activePdfPaper.categories,
                        faculty: activePdfPaper.faculty,
                        publishedAt: activePdfPaper.publishedAt,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-[5px] bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    {ingestingId === activePdfPaper.arxivId ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Database className="w-3.5 h-3.5" />
                    )}
                    <span>{activePdfPaper.ingested ? 'Re-Embed' : 'Ingest & Embed'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePdfPaper(null)}
                    className="p-1.5 rounded-[5px] text-[#8B94A7] hover:text-[#111318] dark:hover:text-[#ECEFF4] cursor-pointer"
                    aria-label="Close PDF reader"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </header>

              <div className="flex-1 bg-[#EAECEF] dark:bg-[#0E1014] relative">
                <iframe
                  key={activePdfPaper.arxivId}
                  src={`/api/arxiv/pdf/${encodeURIComponent(activePdfPaper.arxivId)}`}
                  title={`PDF Viewer — ${activePdfPaper.title}`}
                  className={`w-full h-full border-0 ${pdfResize.isDragging ? 'pointer-events-none' : ''}`}
                />
              </div>
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
