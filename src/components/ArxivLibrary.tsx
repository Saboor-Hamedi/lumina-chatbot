import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Database,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Settings2,
  SlidersHorizontal,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { API_BASE, apiJson } from '../lib/apiClient';
import { useIslandResize } from '../hooks/useIslandResize';
import type { DrawElement, ResearchCardKind } from '../lumina-draw/types/draw';
import { LuminaSelect, type LuminaSelectOption } from './LuminaSelect';
import { ResearchKnowledgeStudio } from './ResearchKnowledgeStudio';
import type { ArxivPaper, DatabaseMigrationReport, IngestionSummary, PaperRecord } from '../types/lumina';

interface FacultyOption {
  id: string;
  label: string;
}

type SearchSource = 'all' | 'arxiv' | 'openalex' | 'semanticscholar';
export type LibrarySubTab = 'arxiv' | 'library' | 'graph';

const SOURCE_OPTIONS: LuminaSelectOption<SearchSource>[] = [
  { value: 'all', label: 'All Sources', meta: 'Multi' },
  { value: 'arxiv', label: 'arXiv', meta: 'PDF' },
  { value: 'openalex', label: 'OpenAlex', meta: '250M+' },
  { value: 'semanticscholar', label: 'Semantic Scholar', meta: 'AI/CS' },
];

interface ActivePdfState {
  paperId?: number;
  arxivId: string;
  title: string;
  authors: string;
  faculty: string;
  abstract: string;
  categories: string[];
  publishedAt: string;
  pdfUrl?: string;
  landingUrl?: string;
  ingested: boolean;
  pageNumber?: number;
}

type LibraryDbStatus = 'ready' | 'unconnected' | 'unmigrated' | 'auth_required';

export interface PaperCanvasCardPayload {
  paperId?: number;
  arxivId: string;
  title: string;
  authors: string;
  faculty: string;
  abstract: string;
  publishedAt?: string | null;
  pageNumber?: number;
  quote?: string;
  cardKind?: ResearchCardKind;
}

interface ArxivLibraryProps {
  faculties: FacultyOption[];
  activeDatabaseName?: string | null;
  refreshToken?: number;
  initialPdfArxivId: string | null;
  initialPdfPageNumber?: number | null;
  initialSubTab?: LibrarySubTab | null;
  onClearInitialPdf: () => void;
  onClearInitialSubTab?: () => void;
  onCorpusChanged: () => void;
  onOpenSettings?: () => void;
  onSendPaperToCanvas?: (paper: PaperCanvasCardPayload) => void;
  onSendElementsToCanvas?: (elements: DrawElement[], label: string) => void;
  onNotify: (
    title: string,
    description: string,
    variant: 'info' | 'success' | 'warning' | 'error',
    action?: { label: string; onClick: () => void; autoOpen?: boolean }
  ) => void;
}

function buildPdfSrc(
  arxivId: string,
  pdfUrl?: string,
  download = false,
  paperId?: number,
  pageNumber?: number
): string {
  const pageHash = !download && pageNumber && pageNumber > 0 ? `#page=${Math.round(pageNumber)}` : '';
  if (arxivId.startsWith('localpdf-')) {
    const key = paperId ? String(paperId) : arxivId;
    return `${API_BASE}/api/papers/local-pdf/${encodeURIComponent(key)}${download ? '?download=1' : ''}${pageHash}`;
  }
  const isExternal = arxivId.startsWith('oa-') || arxivId.startsWith('s2-');
  if (isExternal && pdfUrl) {
    return `${API_BASE}/api/papers/pdf-proxy?url=${encodeURIComponent(pdfUrl)}${download ? '&download=1' : ''}${pageHash}`;
  }
  return `${API_BASE}/api/arxiv/pdf/${encodeURIComponent(arxivId)}${download ? '?download=1' : ''}${pageHash}`;
}

export function ArxivLibrary({
  faculties,
  activeDatabaseName,
  refreshToken = 0,
  initialPdfArxivId,
  initialPdfPageNumber = null,
  initialSubTab = null,
  onClearInitialPdf,
  onClearInitialSubTab,
  onCorpusChanged,
  onOpenSettings,
  onSendPaperToCanvas,
  onSendElementsToCanvas,
  onNotify,
}: ArxivLibraryProps) {
  const [subTab, setSubTab] = useState<LibrarySubTab>('arxiv');
  const [showFilters, setShowFilters] = useState(false);
  const [source, setSource] = useState<SearchSource>('all');
  const [faculty, setFaculty] = useState('all');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [arxivResults, setArxivResults] = useState<ArxivPaper[]>([]);
  const [libraryPapers, setLibraryPapers] = useState<PaperRecord[]>([]);
  const [dbStatus, setDbStatus] = useState<LibraryDbStatus>('ready');
  const [dbReason, setDbReason] = useState<string | null>(null);
  const [migratingNow, setMigratingNow] = useState(false);
  const [ingestingId, setIngestingId] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [activePdfPaper, setActivePdfPaper] = useState<ActivePdfState | null>(null);
  const [clipPanelOpen, setClipPanelOpen] = useState(false);
  const [clipPage, setClipPage] = useState<string>('1');
  const [clipKind, setClipKind] = useState<ResearchCardKind>('claim');
  const [clipQuote, setClipQuote] = useState('');

  const [uploadingStatus, setUploadingStatus] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  const pdfResize = useIslandResize({
    storageKey: 'lumina:pdf-pane-width',
    defaultWidth: 520,
    minWidth: 320,
    maxWidth: 960,
    side: 'right',
    collapseThreshold: 220,
    onCollapse: () => setActivePdfPaper(null),
  });

  const loadLibrary = useCallback(async () => {
    try {
      const data = await apiJson<{
        papers: PaperRecord[];
        dbConnected?: boolean;
        dbStatus?: LibraryDbStatus;
        dbReason?: string;
      }>('/api/papers');
      setLibraryPapers(
        data.papers.filter(
          (p) => !p.arxivId.startsWith('local-') && !p.arxivId.startsWith('localdoc-')
        )
      );
      const nextStatus: LibraryDbStatus =
        data.dbStatus ?? (data.dbConnected === false ? 'unconnected' : 'ready');
      setDbStatus(nextStatus);
      setDbReason(nextStatus === 'ready' ? null : (data.dbReason ?? null));
    } catch {
      // Database is optional
    }
  }, []);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary, refreshToken, activeDatabaseName]);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
      onClearInitialSubTab?.();
    }
  }, [initialSubTab, onClearInitialSubTab]);

  useEffect(() => {
    if (initialPdfArxivId) {
      const matched = libraryPapers.find(
        (p) => p.arxivId === initialPdfArxivId || String(p.id) === initialPdfArxivId
      );
      setActivePdfPaper({
        paperId: matched?.id,
        arxivId: matched?.arxivId || initialPdfArxivId,
        title: matched?.title || `arXiv:${initialPdfArxivId}`,
        authors: matched?.authors || 'arXiv Preprint',
        faculty: matched?.faculty || 'Research',
        abstract: matched?.abstract || '',
        categories: matched ? matched.categories.split(',').map((s) => s.trim()) : ['cs.IR'],
        publishedAt: matched?.publishedAt || '',
        pdfUrl: matched?.pdfUrl || undefined,
        ingested: Boolean(matched),
        pageNumber: initialPdfPageNumber && initialPdfPageNumber > 0 ? initialPdfPageNumber : undefined,
      });
      if (initialPdfPageNumber && initialPdfPageNumber > 0) {
        setClipPage(String(initialPdfPageNumber));
      }
      onClearInitialPdf();
    }
  }, [initialPdfArxivId, initialPdfPageNumber, libraryPapers, onClearInitialPdf]);

  const handleQuickMigrate = async () => {
    setMigratingNow(true);
    try {
      const res = await apiJson<{ report: DatabaseMigrationReport }>('/api/db/migrate', {
        method: 'POST',
        body: JSON.stringify({
          databaseName: activeDatabaseName || 'lumina_research',
          preferLocal: true,
          createIfMissing: true,
        }),
      });
      setDbStatus('ready');
      setDbReason(null);
      onCorpusChanged();
      onNotify(
        'PostgreSQL Ready',
        res.report.notice || `Connected & migrated "${res.report.databaseName}".`,
        'success'
      );
      await loadLibrary();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to connect to local PostgreSQL. Verify credentials in Database Settings.';
      setDbReason(message);
      onNotify(
        'Setup Failed',
        message,
        'error',
        onOpenSettings ? { label: 'Open Settings', onClick: onOpenSettings } : undefined
      );
    } finally {
      setMigratingNow(false);
    }
  };

  const runSearch = useCallback(
    async (overrideQuery?: string, overrideSource?: SearchSource, overrideFaculty?: string) => {
      const q = (overrideQuery ?? query).trim();
      const src = overrideSource ?? source;
      const fac = overrideFaculty ?? faculty;
      setSearching(true);
      try {
        const params = new URLSearchParams({
          q,
          faculty: fac,
          source: src,
          limit: '15',
        });
        const data = await apiJson<{ papers: ArxivPaper[] }>(`/api/arxiv/search?${params.toString()}`);
        setArxivResults(data.papers);
        setSelectedIndex(data.papers.length > 0 ? 0 : -1);
      } catch (err) {
        onNotify(
          'Search unavailable',
          err instanceof Error ? err.message : 'Switch to Saved to browse local PDFs.',
          'warning'
        );
      } finally {
        setSearching(false);
      }
    },
    [faculty, onNotify, query, source]
  );

  const handleArxivSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    void runSearch();
  };

  useEffect(() => {
    void runSearch('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openExternalUrl = useCallback(
    async (url: string) => {
      try {
        await apiJson('/api/system/open-url', {
          method: 'POST',
          body: JSON.stringify({ url }),
        });
      } catch (err) {
        onNotify(
          'Could not open link',
          err instanceof Error ? err.message : 'Unable to open browser link.',
          'warning'
        );
      }
    },
    [onNotify]
  );

  const openPaperPreview = useCallback(
    (paper: ArxivPaper) => {
      const hasDirectPdf =
        !paper.arxivId.startsWith('oa-') && !paper.arxivId.startsWith('s2-')
          ? true
          : Boolean(paper.pdfUrl);
      if (hasDirectPdf) {
        setActivePdfPaper({
          arxivId: paper.arxivId,
          title: paper.title,
          authors: paper.authors.join(', '),
          faculty: paper.faculty,
          abstract: paper.abstract,
          categories: paper.categories,
          publishedAt: paper.publishedAt,
          pdfUrl: paper.pdfUrl,
          landingUrl: paper.landingUrl,
          ingested: Boolean(paper.ingested),
        });
      } else if (paper.landingUrl) {
        void openExternalUrl(paper.landingUrl);
      }
    },
    [openExternalUrl]
  );

  useEffect(() => {
    if (subTab !== 'arxiv') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === 'Escape') {
        if (activePdfPaper) {
          setActivePdfPaper(null);
          return;
        }
        if (document.activeElement === searchInputRef.current) {
          if (query) setQuery('');
          else searchInputRef.current?.blur();
        }
        return;
      }

      if (arxivResults.length === 0) return;

      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey) {
        e.preventDefault();
        setSelectedIndex((prev) => {
          if (e.key === 'ArrowDown') return prev < arxivResults.length - 1 ? prev + 1 : 0;
          return prev > 0 ? prev - 1 : arxivResults.length - 1;
        });
        return;
      }

      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !isTyping) && selectedIndex >= 0) {
        const chosen = arxivResults[selectedIndex];
        if (chosen) {
          e.preventDefault();
          openPaperPreview(chosen);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePdfPaper, arxivResults, openPaperPreview, query, selectedIndex, subTab]);

  const handleIngestPaper = async (
    paper: {
      arxivId: string;
      title: string;
      authors: string[] | string;
      abstract: string;
      categories: string[];
      faculty: string;
      publishedAt: string;
      pdfUrl?: string;
    },
    opts?: { fromDownload?: boolean }
  ) => {
    if (dbStatus !== 'ready') {
      onNotify(
        'Connect to your database',
        opts?.fromDownload
          ? 'PDF downloaded, but PostgreSQL is not connected. Connect to your database in Settings to tokenize and embed this paper.'
          : 'PostgreSQL is not connected yet. Connect to your database in Settings to tokenize, embed, and save PDFs.',
        'warning',
        onOpenSettings ? { label: 'Connect Database', onClick: onOpenSettings } : undefined
      );
      return;
    }

    setIngestingId(paper.arxivId);
    try {
      const data = await apiJson<{ summary: IngestionSummary }>('/api/papers/ingest', {
        method: 'POST',
        body: JSON.stringify(paper),
      });
      const s = data.summary;
      onNotify(
        opts?.fromDownload ? `Downloaded & embedded ${s.arxivId}` : `Saved & embedded ${s.arxivId}`,
        `Tokenized & embedded ${s.successfulInserts} chunks in PostgreSQL (${(s.elapsedMs / 1000).toFixed(1)}s).`,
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
      const msg = err instanceof Error ? err.message : '';
      const isDbError = /connect|database|postgres|econnrefused|migrate|relation|schema/i.test(msg);
      onNotify(
        isDbError ? 'Connect to your database' : 'Save failed',
        isDbError
          ? 'Connect to your PostgreSQL database in Settings to tokenize and embed this PDF.'
          : msg || 'Check PostgreSQL connection in Settings.',
        isDbError ? 'warning' : 'error',
        onOpenSettings ? { label: 'Open Settings', onClick: onOpenSettings } : undefined
      );
    } finally {
      setIngestingId(null);
    }
  };

  const handleDeletePaper = async (paperId: number, title: string) => {
    try {
      await apiJson(`/api/papers/${paperId}`, { method: 'DELETE' });
      if (activePdfPaper?.paperId === paperId) setActivePdfPaper(null);
      onNotify('Removed', `Deleted "${title}".`, 'info');
      await loadLibrary();
      onCorpusChanged();
    } catch (err) {
      onNotify(
        'Delete failed',
        err instanceof Error ? err.message : 'Unable to delete PDF.',
        'error',
        onOpenSettings ? { label: 'Open Settings', onClick: onOpenSettings } : undefined
      );
    }
  };

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`));
      reader.readAsDataURL(file);
    });

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) => f.name.toLowerCase().endsWith('.pdf'));

      if (files.length === 0) {
        onNotify('Unsupported file', 'Choose .pdf files to upload.', 'warning');
        return;
      }

      let successCount = 0;
      let totalChunks = 0;
      let lastPdfSummary: IngestionSummary | null = null;

      try {
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          setUploadingStatus(`Indexing ${i + 1}/${files.length}: ${file.name}…`);

          if (file.size > 15 * 1024 * 1024) {
            onNotify('PDF too large', `"${file.name}" exceeds the 15 MB limit.`, 'warning');
            continue;
          }

          const base64Data = await readFileAsBase64(file);
          const data = await apiJson<{ summary: IngestionSummary }>('/api/papers/ingest-file', {
            method: 'POST',
            body: JSON.stringify({
              fileName: file.name,
              faculty: 'Local PDFs',
              base64Data,
            }),
          });
          successCount++;
          totalChunks += data.summary.successfulInserts;
          if (data.summary.arxivId.startsWith('localpdf-')) {
            lastPdfSummary = data.summary;
          }
        }

        if (successCount > 0) {
          onNotify(
            `Uploaded ${successCount} ${successCount === 1 ? 'PDF' : 'PDFs'}`,
            `${totalChunks} chunks indexed offline.`,
            'success'
          );
          setSubTab('library');
          await loadLibrary();
          onCorpusChanged();
          if (lastPdfSummary) {
            setActivePdfPaper({
              paperId: lastPdfSummary.paperId,
              arxivId: lastPdfSummary.arxivId,
              title: lastPdfSummary.title,
              authors: 'Local PDF',
              faculty: 'Local PDFs',
              abstract: '',
              categories: ['local.pdf'],
              publishedAt: new Date().toISOString().slice(0, 10),
              ingested: true,
            });
          }
        }
      } catch (err) {
        onNotify(
          'Upload failed',
          err instanceof Error ? err.message : 'Check PostgreSQL connection in Settings.',
          'error',
          onOpenSettings ? { label: 'Open Settings', onClick: onOpenSettings } : undefined
        );
      } finally {
        setUploadingStatus(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [loadLibrary, onCorpusChanged, onNotify, onOpenSettings]
  );

  const handleDragEnter = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    void handleUploadFiles(e.dataTransfer.files);
  };

  const activeFilterCount = (source !== 'all' ? 1 : 0) + (faculty !== 'all' ? 1 : 0);

  return (
    <div
      className="flex-1 min-w-0 h-full flex overflow-hidden relative"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleUploadFiles(e.target.files);
          }
        }}
        className="hidden"
      />

      {isDragOver && (
        <div className="absolute inset-0 z-30 bg-[#2563EB]/10 dark:bg-[#2563EB]/16 backdrop-blur-[2px] border-2 border-dashed border-[#2563EB] flex items-center justify-center pointer-events-none">
          <div className="px-5 py-3.5 rounded-xl bg-white/95 dark:bg-[#161922]/95 border border-black/[0.08] dark:border-white/[0.1] shadow-lg text-center space-y-1">
            <Upload className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA] mx-auto" />
            <p className="text-sm font-medium text-[#181B20] dark:text-[#ECEFF4]">
              Drop PDF files to save offline
            </p>
          </div>
        </div>
      )}

      <section className="flex-1 min-w-0 h-full flex flex-col bg-transparent overflow-hidden">
        {/* Clean single-row header */}
        <header className="px-6 h-12 border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-4 min-w-0">
            <h1 className="font-display font-semibold text-[14px] tracking-[-0.01em] text-[#181B20] dark:text-[#ECEFF4] whitespace-nowrap shrink-0">
              Library
            </h1>

            <nav
              className="inline-flex items-center p-0.5 rounded-[9px] bg-[#F1F3F7] dark:bg-[#101218] border border-black/[0.06] dark:border-white/[0.07]"
              aria-label="Library sections"
            >
              {(
                [
                  { id: 'arxiv', label: 'Search' },
                  {
                    id: 'library',
                    label: libraryPapers.length > 0 ? `Saved (${libraryPapers.length})` : 'Saved',
                  },
                  { id: 'graph', label: 'Graph' },
                ] as { id: LibrarySubTab; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`h-[26px] px-2.5 rounded-[7px] text-[12px] font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    subTab === t.id
                      ? 'bg-white dark:bg-[#232734] text-[#111318] dark:text-[#F3F5F8] shadow-2xs'
                      : 'text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </nav>
          </div>

          <button
            type="button"
            disabled={Boolean(uploadingStatus)}
            onClick={() => fileInputRef.current?.click()}
            className="h-[32px] px-3 rounded-[9px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1A1E28] hover:border-black/[0.18] dark:hover:border-white/[0.2] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
          >
            {uploadingStatus ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
            ) : (
              <Upload className="w-3.5 h-3.5 opacity-75" />
            )}
            <span>{uploadingStatus ? 'Indexing…' : 'Upload PDF'}</span>
          </button>
        </header>

        {uploadingStatus && (
          <div className="px-6 py-2 bg-[#EFF6FF] dark:bg-[#1E293B]/60 border-b border-[#2563EB]/20 flex items-center gap-2 text-xs text-[#1D4ED8] dark:text-[#93C5FD] shrink-0">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span className="truncate">{uploadingStatus}</span>
          </div>
        )}

        {/* TAB 1: SEARCH */}
        {subTab === 'arxiv' && (
          <>
            <form
              onSubmit={handleArxivSearch}
              className="px-6 py-3 border-b border-black/[0.05] dark:border-white/[0.06] bg-[#F7F8FB] dark:bg-[#11131A] space-y-2.5 shrink-0"
            >
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search academic papers by title, author, or DOI…"
                    className="w-full h-[34px] pl-8.5 pr-8 text-[12.5px] rounded-[9px] bg-white dark:bg-[#181C26] border border-black/[0.09] dark:border-white/[0.1] focus:border-[#2563EB]/50 dark:focus:border-[#60A5FA]/50 focus:ring-2 focus:ring-[#2563EB]/15 text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none transition-all"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  aria-expanded={showFilters}
                  title="Filter by source or field"
                  className={`h-[34px] px-3 rounded-[9px] border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    showFilters || activeFilterCount > 0
                      ? 'border-[#2563EB]/40 bg-[#2563EB]/[0.08] dark:bg-[#3B82F6]/15 text-[#1D4ED8] dark:text-[#93C5FD]'
                      : 'border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#181C26] text-[#525A69] dark:text-[#9CA5B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Filters</span>
                  {activeFilterCount > 0 && (
                    <span className="font-mono tabular-nums text-[10.5px]">
                      ({activeFilterCount})
                    </span>
                  )}
                </button>

                <button
                  type="submit"
                  disabled={searching}
                  className="h-[34px] px-4 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium shadow-2xs disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  {searching ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <span>Search</span>
                  )}
                </button>
              </div>

              {showFilters && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <LuminaSelect
                    ariaLabel="Paper source"
                    value={source}
                    options={SOURCE_OPTIONS}
                    onChange={(nextSrc) => {
                      setSource(nextSrc);
                      void runSearch(query, nextSrc, faculty);
                    }}
                    className="w-44"
                  />

                  <LuminaSelect
                    ariaLabel="Field filter"
                    value={faculty}
                    options={faculties.map((f) => ({ value: f.id, label: f.label }))}
                    onChange={(nextFac) => {
                      setFaculty(nextFac);
                      void runSearch(query, source, nextFac);
                    }}
                    searchable
                    className="w-48"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      void openExternalUrl(
                        `https://scholar.google.com/scholar?q=${encodeURIComponent(query.trim() || 'retrieval augmented generation')}`
                      )
                    }
                    className="h-[34px] px-3 rounded-[9px] text-[12px] font-medium text-[#525A69] dark:text-[#9CA5B8] hover:text-[#111318] dark:hover:text-[#F1F3F8] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <GraduationCap className="w-3.5 h-3.5 opacity-80" />
                    <span>Google Scholar</span>
                  </button>
                </div>
              )}
            </form>

            <div className="flex-1 overflow-y-auto island-scroll px-5 py-4 space-y-2.5">
              {searching && arxivResults.length === 0 ? (
                <div className="space-y-2.5">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="p-4 rounded-[12px] border border-black/[0.05] dark:border-white/[0.06] bg-[#F7F8FB] dark:bg-[#11131A] space-y-2.5 animate-pulse"
                    >
                      <div className="h-4 w-2/3 bg-black/[0.06] dark:bg-white/[0.07] rounded-[6px]" />
                      <div className="h-3 w-1/3 bg-black/[0.04] dark:bg-white/[0.05] rounded-[6px]" />
                      <div className="h-3 w-full bg-black/[0.04] dark:bg-white/[0.05] rounded-[6px]" />
                    </div>
                  ))}
                </div>
              ) : arxivResults.length === 0 ? (
                <div className="py-16 text-center space-y-1.5">
                  <p className="text-[13.5px] font-medium text-[#181B20] dark:text-[#ECEFF4]">
                    No papers matched this search
                  </p>
                  <p className="text-[12px] text-[#6B7280] dark:text-[#8E95A5]">
                    Try a broader keyword or switch sources in Filters.
                  </p>
                </div>
              ) : (
                arxivResults.map((paper, idx) => {
                  const isIngesting = ingestingId === paper.arxivId;
                  const isSelected = idx === selectedIndex;
                  const hasPdf =
                    (!paper.arxivId.startsWith('oa-') && !paper.arxivId.startsWith('s2-')) ||
                    Boolean(paper.pdfUrl);
                  const downloadHref = buildPdfSrc(paper.arxivId, paper.pdfUrl, true);
                  const sourceLabel =
                    paper.source === 'openalex'
                      ? 'OpenAlex'
                      : paper.source === 'semanticscholar'
                        ? 'Semantic Scholar'
                        : 'arXiv';
                  const authorSummary =
                    paper.authors.length > 3
                      ? `${paper.authors.slice(0, 3).join(', ')} et al.`
                      : paper.authors.join(', ');

                  return (
                    <article
                      key={paper.arxivId}
                      onClick={() => setSelectedIndex(idx)}
                      className={`group relative px-4 py-3.5 rounded-[12px] border transition-all duration-150 ${
                        isSelected
                          ? 'bg-white dark:bg-[#1A1E2A] border-[#2563EB]/30 dark:border-[#60A5FA]/35 shadow-[0_1px_3px_rgba(37,99,235,0.06)] dark:shadow-[0_1px_4px_rgba(0,0,0,0.3)]'
                          : 'bg-[#FAFBFD] dark:bg-[#141720] border-black/[0.06] dark:border-white/[0.06] hover:bg-white dark:hover:bg-[#191D27] hover:border-black/[0.1] dark:hover:border-white/[0.11]'
                      }`}
                    >
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-3 bottom-3 w-[2.5px] rounded-r-full bg-[#2563EB] dark:bg-[#60A5FA]"
                        />
                      )}

                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <h3 className="font-display font-semibold text-[13.5px] text-[#111318] dark:text-[#F1F3F8] leading-snug tracking-[-0.01em]">
                            <button
                              type="button"
                              onClick={() => openPaperPreview(paper)}
                              className="text-left hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                            >
                              {paper.title}
                            </button>
                          </h3>

                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-[#6B7280] dark:text-[#8E95A5] tabular-nums">
                            {authorSummary && <span className="truncate max-w-[340px]">{authorSummary}</span>}
                            {authorSummary && <span aria-hidden="true" className="opacity-50">·</span>}
                            <span className="font-medium text-[#525A69] dark:text-[#A4AEBF]">{sourceLabel}</span>
                            {paper.publishedAt && (
                              <>
                                <span aria-hidden="true" className="opacity-50">·</span>
                                <span>{paper.publishedAt.slice(0, 4)}</span>
                              </>
                            )}
                            {typeof paper.citationCount === 'number' && paper.citationCount > 0 && (
                              <>
                                <span aria-hidden="true" className="opacity-50">·</span>
                                <span>{paper.citationCount.toLocaleString()} citations</span>
                              </>
                            )}
                            {paper.ingested && (
                              <>
                                <span aria-hidden="true" className="opacity-50">·</span>
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                  In Library
                                </span>
                              </>
                            )}
                          </div>

                          {paper.abstract && (
                            <p className="text-[12.5px] text-[#525A69] dark:text-[#9CA5B8] leading-[1.55] line-clamp-2 pt-0.5">
                              {paper.abstract}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                          {hasPdf && (
                            <button
                              type="button"
                              onClick={() => openPaperPreview(paper)}
                              className="h-[30px] px-2.5 rounded-[8px] bg-white dark:bg-[#1E222E] border border-black/[0.09] dark:border-white/[0.1] hover:border-black/[0.18] dark:hover:border-white/[0.2] text-[12px] font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                            >
                              <FileText className="w-3.5 h-3.5 opacity-70" />
                              <span>Read</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isIngesting}
                            onClick={() => void handleIngestPaper(paper)}
                            className={`h-[30px] px-2.5 rounded-[8px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                              paper.ingested
                                ? 'bg-emerald-500/[0.08] dark:bg-emerald-500/[0.12] text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/[0.14]'
                                : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-[0_1px_2px_rgba(37,99,235,0.22)]'
                            }`}
                          >
                            {isIngesting ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : paper.ingested ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Plus className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isIngesting ? 'Saving…' : paper.ingested ? 'Saved' : 'Save'}
                            </span>
                          </button>

                          {hasPdf && (
                            <a
                              href={downloadHref}
                              download={`${paper.arxivId}.pdf`}
                              title="Download PDF"
                              className="w-[30px] h-[30px] rounded-[8px] inline-flex items-center justify-center text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          )}

                          {paper.landingUrl && (
                            <button
                              type="button"
                              onClick={() => void openExternalUrl(paper.landingUrl!)}
                              title="Open source page"
                              className="w-[30px] h-[30px] rounded-[8px] inline-flex items-center justify-center text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* TAB 2: SAVED PDFs */}
        {subTab === 'library' && (
          <div className="flex-1 overflow-y-auto island-scroll px-5 py-4 space-y-2">
            {dbStatus !== 'ready' ? (
              <div className="py-12 flex items-center justify-center">
                <div className="max-w-md w-full p-6 rounded-[14px] border border-black/[0.07] dark:border-white/[0.08] bg-[#F7F8FB] dark:bg-[#11131A] text-center space-y-3.5">
                  <div className="w-10 h-10 rounded-[11px] bg-white dark:bg-[#1A1E29] border border-black/[0.07] dark:border-white/[0.08] flex items-center justify-center mx-auto">
                    <Database className="w-4.5 h-4.5 text-[#525A69] dark:text-[#9CA5B8]" strokeWidth={1.7} />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-[13.5px] font-semibold text-[#111318] dark:text-[#F1F3F8]">
                      {dbStatus === 'unmigrated'
                        ? 'Database needs initial setup'
                        : dbStatus === 'auth_required'
                          ? 'PostgreSQL credentials needed'
                          : 'Connect PostgreSQL for offline PDFs'}
                    </h2>
                    <p className="text-[12px] text-[#6B7280] dark:text-[#8E95A5] leading-relaxed">
                      {dbReason || 'Save PDFs locally once PostgreSQL is connected.'}
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {dbStatus !== 'auth_required' && (
                      <button
                        type="button"
                        disabled={migratingNow}
                        onClick={() => void handleQuickMigrate()}
                        className="h-[34px] px-3.5 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        {migratingNow ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wrench className="w-3.5 h-3.5" />
                        )}
                        <span>{migratingNow ? 'Setting up…' : 'Set up now'}</span>
                      </button>
                    )}
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="h-[34px] px-3.5 rounded-[9px] bg-white dark:bg-[#181C26] border border-black/[0.09] dark:border-white/[0.1] text-[12px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-black/[0.18] dark:hover:border-white/[0.2] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        <span>Settings</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : libraryPapers.length === 0 ? (
              <div className="py-16 text-center space-y-1.5">
                <p className="text-[13.5px] font-medium text-[#181B20] dark:text-[#ECEFF4]">
                  No PDFs saved yet
                </p>
                <p className="text-[12px] text-[#6B7280] dark:text-[#8E95A5]">
                  Search papers in the Discovery tab or drop a local PDF anywhere here.
                </p>
              </div>
            ) : (
              libraryPapers.map((paper) => {
                const isActiveItem = activePdfPaper?.paperId === paper.id;

                return (
                  <article
                    key={paper.id}
                    onClick={() =>
                      setActivePdfPaper({
                        paperId: paper.id,
                        arxivId: paper.arxivId,
                        title: paper.title,
                        authors: paper.authors,
                        faculty: paper.faculty,
                        abstract: paper.abstract,
                        categories: paper.categories.split(',').map((s) => s.trim()),
                        publishedAt: paper.publishedAt || '',
                        pdfUrl: paper.pdfUrl || undefined,
                        ingested: true,
                      })
                    }
                    className={`group relative px-3.5 py-3 rounded-[12px] border flex items-center justify-between gap-3.5 cursor-pointer transition-all duration-150 ${
                      isActiveItem
                        ? 'bg-white dark:bg-[#1A1E2A] border-[#2563EB]/30 dark:border-[#60A5FA]/35 shadow-[0_1px_3px_rgba(37,99,235,0.06)] dark:shadow-[0_1px_4px_rgba(0,0,0,0.3)]'
                        : 'bg-[#FAFBFD] dark:bg-[#141720] border-black/[0.06] dark:border-white/[0.06] hover:bg-white dark:hover:bg-[#191D27] hover:border-black/[0.1] dark:hover:border-white/[0.11]'
                    }`}
                  >
                    {isActiveItem && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2.5 bottom-2.5 w-[2.5px] rounded-r-full bg-[#2563EB] dark:bg-[#60A5FA]"
                      />
                    )}

                    <div className="min-w-0 flex-1 flex items-center gap-3">
                      <div
                        className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 transition-colors ${
                          isActiveItem
                            ? 'bg-[#2563EB]/10 dark:bg-[#60A5FA]/15 text-[#2563EB] dark:text-[#60A5FA]'
                            : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#6B7280] dark:text-[#8E95A5]'
                        }`}
                      >
                        <FileText className="w-4 h-4" strokeWidth={1.7} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[13px] font-medium text-[#111318] dark:text-[#F1F3F8] truncate">
                          {paper.title}
                        </h3>
                        <p className="text-[11.5px] text-[#6B7280] dark:text-[#8E95A5] tabular-nums mt-0.5 truncate">
                          {paper.faculty} · {paper.chunkCount} chunks
                          {paper.publishedAt ? ` · ${paper.publishedAt.slice(0, 4)}` : ''}
                        </p>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {onSendPaperToCanvas && (
                        <button
                          type="button"
                          onClick={() =>
                            onSendPaperToCanvas({
                              paperId: paper.id,
                              arxivId: paper.arxivId,
                              title: paper.title,
                              authors: paper.authors,
                              faculty: paper.faculty,
                              abstract: paper.abstract,
                              publishedAt: paper.publishedAt,
                            })
                          }
                          title="Send to Whiteboard"
                          className="h-[28px] px-2.5 rounded-[7px] text-[11.5px] font-medium text-[#525A69] dark:text-[#9CA5B8] hover:text-[#111318] dark:hover:text-[#F1F3F8] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>Canvas</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeletePaper(paper.id, paper.title)}
                        title="Delete"
                        className="w-[28px] h-[28px] rounded-[7px] inline-flex items-center justify-center text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {/* TAB 3: GRAPH & MATRIX */}
        {subTab === 'graph' && (
          <ResearchKnowledgeStudio
            papers={libraryPapers}
            onOpenPaperPdf={(p) =>
              setActivePdfPaper({
                paperId: p.id,
                arxivId: p.arxivId,
                title: p.title,
                authors: p.authors,
                faculty: p.faculty,
                abstract: p.abstract,
                categories: p.categories.split(',').map((s) => s.trim()),
                publishedAt: p.publishedAt || '',
                pdfUrl: p.pdfUrl || undefined,
                ingested: true,
              })
            }
            onSendPaperToCanvas={onSendPaperToCanvas}
            onSendElementsToCanvas={onSendElementsToCanvas}
          />
        )}
      </section>

      {/* SIDE PDF READER PANE */}
      {activePdfPaper && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize PDF viewer"
            title="Drag to resize · Double-click to reset"
            className="island-resizer"
            {...pdfResize.handleProps}
          />
          <aside
            style={{ width: `${pdfResize.width}px` }}
            className={`shrink-0 h-full overflow-hidden bg-white dark:bg-[#151820] border-l border-black/[0.06] dark:border-white/[0.07] ${
              pdfResize.isDragging ? '' : 'transition-[width] duration-150 ease-out'
            }`}
          >
            <div
              style={{ width: `${Math.max(pdfResize.width, 360)}px` }}
              className="h-full flex flex-col"
            >
              <header className="px-4 h-[52px] border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F7F8FB] dark:bg-[#11131A] flex items-center justify-between gap-2.5 shrink-0">
                <div className="min-w-0">
                  <h2 className="font-display font-semibold text-[12.5px] text-[#111318] dark:text-[#F1F3F8] truncate">
                    {activePdfPaper.title}
                  </h2>
                  <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] truncate tabular-nums">
                    {activePdfPaper.faculty}
                    {activePdfPaper.pageNumber ? ` · p.${activePdfPaper.pageNumber}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {onSendPaperToCanvas && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setClipPanelOpen((v) => !v);
                          if (activePdfPaper.pageNumber) {
                            setClipPage(String(activePdfPaper.pageNumber));
                          }
                        }}
                        title="Clip quote & page to Whiteboard"
                        className={`h-[30px] px-2.5 rounded-[8px] text-[11.5px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                          clipPanelOpen
                            ? 'bg-[#2563EB] text-white shadow-[0_1px_2px_rgba(37,99,235,0.25)]'
                            : 'text-[#525A69] dark:text-[#9CA5B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] hover:text-[#111318] dark:hover:text-[#F1F3F8]'
                        }`}
                      >
                        <Scissors className="w-3.5 h-3.5" />
                        <span>Clip</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onSendPaperToCanvas({
                            paperId: activePdfPaper.paperId,
                            arxivId: activePdfPaper.arxivId,
                            title: activePdfPaper.title,
                            authors: activePdfPaper.authors,
                            faculty: activePdfPaper.faculty,
                            abstract: activePdfPaper.abstract,
                            publishedAt: activePdfPaper.publishedAt,
                            pageNumber: activePdfPaper.pageNumber,
                          })
                        }
                        title="Send paper card to Whiteboard"
                        className="h-[30px] px-2.5 rounded-[8px] text-[11.5px] font-medium text-[#525A69] dark:text-[#9CA5B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] hover:text-[#111318] dark:hover:text-[#F1F3F8] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Canvas</span>
                      </button>
                    </>
                  )}

                  <a
                    href={buildPdfSrc(
                      activePdfPaper.arxivId,
                      activePdfPaper.pdfUrl,
                      true,
                      activePdfPaper.paperId
                    )}
                    download={`${activePdfPaper.arxivId}.pdf`}
                    onClick={() => {
                      if (!activePdfPaper.arxivId.startsWith('localpdf-') && !activePdfPaper.ingested) {
                        void handleIngestPaper(
                          {
                            arxivId: activePdfPaper.arxivId,
                            title: activePdfPaper.title,
                            authors: activePdfPaper.authors,
                            abstract: activePdfPaper.abstract,
                            categories: activePdfPaper.categories,
                            faculty: activePdfPaper.faculty,
                            publishedAt: activePdfPaper.publishedAt,
                            pdfUrl: activePdfPaper.pdfUrl,
                          },
                          { fromDownload: true }
                        );
                      }
                    }}
                    title="Download PDF (auto-tokenizes & embeds into PostgreSQL when connected)"
                    className="w-[30px] h-[30px] rounded-[8px] inline-flex items-center justify-center text-[#6B7280] dark:text-[#8E95A5] hover:text-[#111318] dark:hover:text-[#F1F3F8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>

                  {!activePdfPaper.arxivId.startsWith('localpdf-') && (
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
                          pdfUrl: activePdfPaper.pdfUrl,
                        })
                      }
                      className={`h-[30px] px-2.5 rounded-[8px] text-[11.5px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                        activePdfPaper.ingested
                          ? 'bg-emerald-500/[0.1] dark:bg-emerald-500/[0.14] text-emerald-700 dark:text-emerald-400'
                          : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                      }`}
                    >
                      {ingestingId === activePdfPaper.arxivId ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <span>{activePdfPaper.ingested ? 'Saved' : 'Save'}</span>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setClipPanelOpen(false);
                      setActivePdfPaper(null);
                    }}
                    className="w-[30px] h-[30px] rounded-[8px] inline-flex items-center justify-center text-[#8E95A5] hover:text-[#111318] dark:hover:text-[#F1F3F8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
                    aria-label="Close reader"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </header>

              {clipPanelOpen && onSendPaperToCanvas && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsedPage = Math.max(1, parseInt(clipPage, 10) || 1);
                    onSendPaperToCanvas({
                      paperId: activePdfPaper.paperId,
                      arxivId: activePdfPaper.arxivId,
                      title: activePdfPaper.title,
                      authors: activePdfPaper.authors,
                      faculty: activePdfPaper.faculty,
                      abstract: activePdfPaper.abstract,
                      publishedAt: activePdfPaper.publishedAt,
                      pageNumber: parsedPage,
                      quote: clipQuote.trim() || undefined,
                      cardKind: clipKind,
                    });
                    setClipQuote('');
                    setClipPanelOpen(false);
                  }}
                  className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F7F8FB] dark:bg-[#11131A] space-y-2.5 shrink-0"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#525A69] dark:text-[#94A3B8]">
                      <span>Page</span>
                      <input
                        type="number"
                        min={1}
                        max={9999}
                        value={clipPage}
                        onChange={(e) => setClipPage(e.target.value)}
                        className="w-14 h-[28px] px-2 rounded-[7px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#181C26] text-[12px] font-mono text-[#181B20] dark:text-[#ECEFF4] outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
                      />
                    </label>
                    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-[8px] bg-black/[0.05] dark:bg-white/[0.06]">
                      {(['claim', 'metric', 'paper', 'code'] as ResearchCardKind[]).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setClipKind(k)}
                          className={`px-2 py-0.5 rounded-[6px] text-[11px] font-medium capitalize cursor-pointer transition-colors ${
                            clipKind === k
                              ? 'bg-white dark:bg-[#232836] text-[#111318] dark:text-[#F1F3F8] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                              : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#111318] dark:hover:text-[#F1F3F8]'
                          }`}
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const pg = Math.max(1, parseInt(clipPage, 10) || 1);
                        setActivePdfPaper((prev) => (prev ? { ...prev, pageNumber: pg } : prev));
                      }}
                      className="ml-auto text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      Jump to p.{Math.max(1, parseInt(clipPage, 10) || 1)}
                    </button>
                  </div>
                  <div className="flex items-end gap-2">
                    <textarea
                      rows={2}
                      value={clipQuote}
                      onChange={(e) => setClipQuote(e.target.value)}
                      placeholder="Paste quote or metric to pin on Whiteboard…"
                      className="flex-1 min-w-0 px-3 py-2 rounded-[9px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#181C26] text-[12px] text-[#181B20] dark:text-[#ECEFF4] placeholder-[#8E95A5] outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 resize-none"
                    />
                    <button
                      type="submit"
                      className="h-[34px] px-3.5 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium whitespace-nowrap cursor-pointer shrink-0 transition-colors"
                    >
                      Pin
                    </button>
                  </div>
                </form>
              )}

              <div className="flex-1 bg-[#EFF1F5] dark:bg-[#0D0F14] relative">
                <iframe
                  key={`${activePdfPaper.arxivId}:${activePdfPaper.paperId ?? ''}:${activePdfPaper.pageNumber ?? ''}`}
                  src={buildPdfSrc(
                    activePdfPaper.arxivId,
                    activePdfPaper.pdfUrl,
                    false,
                    activePdfPaper.paperId,
                    activePdfPaper.pageNumber
                  )}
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
