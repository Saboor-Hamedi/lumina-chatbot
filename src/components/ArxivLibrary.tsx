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

const SOURCE_OPTIONS: LuminaSelectOption<SearchSource>[] = [
  { value: 'all', label: 'All Free Sources', meta: 'Multi' },
  { value: 'arxiv', label: 'arXiv Preprints', meta: 'PDF' },
  { value: 'openalex', label: 'OpenAlex Scholar', meta: '250M+' },
  { value: 'semanticscholar', label: 'Semantic Scholar', meta: 'AI/CS' },
];

const QUICK_KEYWORDS = [
  'RAG',
  'Transformers',
  'LLM Agents',
  'Vector Search',
  'DuckDB',
  'Knowledge Graphs',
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
  onClearInitialPdf: () => void;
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
  onClearInitialPdf,
  onCorpusChanged,
  onOpenSettings,
  onSendPaperToCanvas,
  onSendElementsToCanvas,
  onNotify,
}: ArxivLibraryProps) {
  const [subTab, setSubTab] = useState<'arxiv' | 'library' | 'graph' | 'note'>('arxiv');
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

  const [noteTitle, setNoteTitle] = useState('');
  const [noteFaculty, setNoteFaculty] = useState('Research Notes');
  const [noteBody, setNoteBody] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const [uploadFaculty, setUploadFaculty] = useState('Local Uploads');
  const [uploadingStatus, setUploadingStatus] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  const pdfResize = useIslandResize({
    storageKey: 'lumina:pdf-pane-width',
    defaultWidth: 540,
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
      setLibraryPapers(data.papers);
      const nextStatus: LibraryDbStatus =
        data.dbStatus ?? (data.dbConnected === false ? 'unconnected' : 'ready');
      setDbStatus(nextStatus);
      setDbReason(nextStatus === 'ready' ? null : (data.dbReason ?? null));
    } catch {
      // Handled quietly (database is optional)
    }
  }, []);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary, refreshToken, activeDatabaseName]);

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
        'One-Click Setup Failed',
        message,
        'error',
        onOpenSettings ? { label: 'Open Settings', onClick: onOpenSettings } : undefined
      );
    } finally {
      setMigratingNow(false);
    }
  };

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
          'Paper search unavailable',
          err instanceof Error ? err.message : 'Switch to Offline Library to browse local papers.',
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

  // Keyboard navigation: `/` focuses search, ArrowUp/Down steps through cards, Ctrl/Cmd+Enter opens PDF, Esc clears/closes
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
          if (query) {
            setQuery('');
          } else {
            searchInputRef.current?.blur();
          }
        }
        return;
      }

      if (arxivResults.length === 0) return;

      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey) {
        e.preventDefault();
        setSelectedIndex((prev) => {
          if (e.key === 'ArrowDown') {
            return prev < arxivResults.length - 1 ? prev + 1 : 0;
          }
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

  const handleIngestPaper = async (paper: {
    arxivId: string;
    title: string;
    authors: string[] | string;
    abstract: string;
    categories: string[];
    faculty: string;
    publishedAt: string;
    pdfUrl?: string;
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
        err instanceof Error ? err.message : 'Unable to parse and embed PDF (check DB connection in Settings).',
        'error',
        onOpenSettings ? { label: 'Open Database Settings', onClick: onOpenSettings } : undefined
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
      onNotify(
        'Delete failed',
        err instanceof Error ? err.message : 'Unable to delete paper.',
        'error',
        onOpenSettings ? { label: 'Open Database Settings', onClick: onOpenSettings } : undefined
      );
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
        `Indexed ${data.summary.successfulInserts} clean chunks into local PostgreSQL.`,
        'success'
      );
      setNoteTitle('');
      setNoteBody('');
      setSubTab('library');
      await loadLibrary();
      onCorpusChanged();
    } catch (err) {
      onNotify(
        'Indexing failed',
        err instanceof Error ? err.message : 'Unable to index note.',
        'error',
        onOpenSettings ? { label: 'Open Database Settings', onClick: onOpenSettings } : undefined
      );
    } finally {
      setSavingNote(false);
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
      const files = Array.from(fileList).filter((f) => {
        const lower = f.name.toLowerCase();
        return (
          lower.endsWith('.pdf') ||
          lower.endsWith('.md') ||
          lower.endsWith('.markdown') ||
          lower.endsWith('.txt')
        );
      });

      if (files.length === 0) {
        onNotify(
          'Unsupported file format',
          'Drop or select .pdf, .md, .markdown, or .txt files to index locally.',
          'warning'
        );
        return;
      }

      let successCount = 0;
      let totalChunks = 0;
      let lastPdfSummary: IngestionSummary | null = null;

      try {
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const lower = file.name.toLowerCase();
          setUploadingStatus(`Indexing ${i + 1}/${files.length}: ${file.name}…`);

          const payload: {
            fileName: string;
            faculty: string;
            base64Data?: string;
            textContent?: string;
          } = {
            fileName: file.name,
            faculty: uploadFaculty.trim() || 'Local Uploads',
          };

          if (lower.endsWith('.pdf')) {
            if (file.size > 15 * 1024 * 1024) {
              onNotify(
                'PDF exceeds 15 MB limit',
                `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB. Max local PDF size is 15 MB.`,
                'warning'
              );
              continue;
            }
            payload.base64Data = await readFileAsBase64(file);
          } else {
            if (file.size > 2 * 1024 * 1024) {
              onNotify(
                'Text file exceeds 2 MB limit',
                `"${file.name}" is too large. Max Markdown/TXT size is 2 MB.`,
                'warning'
              );
              continue;
            }
            payload.textContent = await file.text();
          }

          const data = await apiJson<{ summary: IngestionSummary }>('/api/papers/ingest-file', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          successCount++;
          totalChunks += data.summary.successfulInserts;
          if (data.summary.arxivId.startsWith('localpdf-')) {
            lastPdfSummary = data.summary;
          }
        }

        if (successCount > 0) {
          onNotify(
            `Indexed ${successCount} local ${successCount === 1 ? 'file' : 'files'}`,
            `${totalChunks} clean chunks stored in local PostgreSQL and ready for RAG & hybrid search.`,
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
              authors: 'Local PDF Upload',
              faculty: uploadFaculty.trim() || 'Local Uploads',
              abstract: '',
              categories: ['local.pdf'],
              publishedAt: new Date().toISOString().slice(0, 10),
              ingested: true,
            });
          }
        }
      } catch (err) {
        onNotify(
          'Local file upload failed',
          err instanceof Error
            ? err.message
            : 'Unable to parse and store file (verify PostgreSQL is connected in Settings).',
          'error',
          onOpenSettings ? { label: 'Open Database Settings', onClick: onOpenSettings } : undefined
        );
      } finally {
        setUploadingStatus(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [loadLibrary, onCorpusChanged, onNotify, onOpenSettings, uploadFaculty]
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
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    void handleUploadFiles(e.dataTransfer.files);
  };

  const handleGoogleScholarLookup = () => {
    const q = query.trim() || 'retrieval augmented generation';
    void openExternalUrl(`https://scholar.google.com/scholar?q=${encodeURIComponent(q)}`);
  };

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
        accept=".pdf,.md,.markdown,.txt"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleUploadFiles(e.target.files);
          }
        }}
        className="hidden"
      />

      {isDragOver && (
        <div className="absolute inset-0 z-30 bg-[#2563EB]/12 dark:bg-[#2563EB]/18 backdrop-blur-[2px] border-2 border-dashed border-[#2563EB] flex items-center justify-center pointer-events-none">
          <div className="px-6 py-4 rounded-xl bg-white/95 dark:bg-[#161922]/95 border border-[#2563EB]/40 shadow-lg text-center space-y-1.5">
            <Upload className="w-7 h-7 text-[#2563EB] dark:text-[#60A5FA] mx-auto" />
            <p className="text-sm font-semibold text-[#181B20] dark:text-[#ECEFF4]">
              Drop PDF, Markdown, or TXT files to ingest offline
            </p>
            <p className="text-xs text-[#6B7280] dark:text-[#8E95A5]">
              Parsed locally, chunked, and embedded directly into PostgreSQL
            </p>
          </div>
        </div>
      )}

      <section className="flex-1 min-w-0 h-full flex flex-col bg-white dark:bg-[#1B1D22] overflow-hidden">
        <header className="px-6 py-3.5 border-b border-black/[0.05] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <h1 className="font-display font-semibold text-base text-[#181B20] dark:text-[#ECEFF4]">
              Free Academic Papers &amp; Offline PDF Library
            </h1>
            <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
              Search online or drop local <span className="font-mono">.pdf</span>, <span className="font-mono">.md</span>, and <span className="font-mono">.txt</span> files anywhere here — press <kbd className="px-1 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.08] font-mono text-[10px]">/</kbd> to search.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={Boolean(uploadingStatus)}
              onClick={() => fileInputRef.current?.click()}
              className="h-8 px-3 rounded-[5px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#23262F] hover:border-[#2563EB] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {uploadingStatus ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
              ) : (
                <Upload className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              )}
              <span>{uploadingStatus ? 'Indexing…' : 'Upload PDF / MD'}</span>
            </button>

            <div className="inline-flex items-center p-0.5 rounded-[5px] bg-[#F1F3F7] dark:bg-[#14161B] border border-black/[0.05] dark:border-white/[0.06]">
              {[
                { id: 'arxiv', label: 'Paper Search' },
                { id: 'library', label: `Offline Library (${libraryPapers.length})` },
                { id: 'graph', label: 'Graph & Matrix' },
                { id: 'note', label: 'Upload & Notes' },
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
          </div>
        </header>

        {uploadingStatus && (
          <div className="px-6 py-2 bg-[#EFF6FF] dark:bg-[#1E293B]/60 border-b border-[#2563EB]/20 flex items-center gap-2 text-xs text-[#1D4ED8] dark:text-[#93C5FD] shrink-0">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span className="truncate">{uploadingStatus}</span>
          </div>
        )}

        {subTab === 'arxiv' && (
          <>
            <form
              onSubmit={handleArxivSearch}
              className="px-6 py-3 border-b border-black/[0.05] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#15171C] space-y-2.5 shrink-0"
            >
              <div className="flex flex-col lg:flex-row gap-2">
                <LuminaSelect
                  ariaLabel="Paper source"
                  value={source}
                  options={SOURCE_OPTIONS}
                  onChange={(nextSrc) => {
                    setSource(nextSrc);
                    void runSearch(query, nextSrc, faculty);
                  }}
                  className="lg:w-48"
                />

                <LuminaSelect
                  ariaLabel="Faculty filter"
                  value={faculty}
                  options={faculties.map((f) => ({ value: f.id, label: f.label }))}
                  onChange={(nextFac) => {
                    setFaculty(nextFac);
                    void runSearch(query, source, nextFac);
                  }}
                  searchable
                  className="lg:w-48"
                />

                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#8E95A5] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search free papers by title, keyword, author, or DOI... (Press /)"
                    className="w-full h-9 pl-9 pr-8 text-sm rounded-[5px] bg-white dark:bg-[#1D2027] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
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
                  type="submit"
                  disabled={searching}
                  className="h-9 px-4 rounded-[5px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {searching ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  <span>Search</span>
                </button>

                <button
                  type="button"
                  onClick={handleGoogleScholarLookup}
                  title="Open this query in Google Scholar"
                  className="h-9 px-3 rounded-[5px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1D2027] text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB] text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <GraduationCap className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Google Scholar</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[#6B7280] dark:text-[#8E95A5] mr-1">Keywords:</span>
                {QUICK_KEYWORDS.map((kw) => {
                  const isActive = query.trim().toLowerCase() === kw.toLowerCase();
                  return (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => {
                        setQuery(kw);
                        void runSearch(kw);
                      }}
                      className={`px-2 py-0.5 rounded-[5px] border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#2563EB]/10 border-[#2563EB]/40 text-[#1D4ED8] dark:text-[#93C5FD]'
                          : 'bg-white dark:bg-[#1D2027] border-black/[0.07] dark:border-white/[0.08] text-[#525A69] dark:text-[#9CA5B8] hover:border-[#2563EB]/40'
                      }`}
                    >
                      {kw}
                    </button>
                  );
                })}
              </div>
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
                <div className="p-10 text-center text-sm text-[#525A69] dark:text-[#8B94A7] space-y-3">
                  <p>No free papers matched this query across the selected source.</p>
                  <button
                    type="button"
                    onClick={handleGoogleScholarLookup}
                    className="px-3 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#2563EB] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    <span>Search on Google Scholar</span>
                  </button>
                </div>
              ) : (
                arxivResults.map((paper, idx) => {
                  const isIngesting = ingestingId === paper.arxivId;
                  const isSelected = idx === selectedIndex;
                  const hasPdf =
                    (!paper.arxivId.startsWith('oa-') && !paper.arxivId.startsWith('s2-')) ||
                    Boolean(paper.pdfUrl);
                  const downloadHref = buildPdfSrc(paper.arxivId, paper.pdfUrl, true);
                  const sourceBadge =
                    paper.source === 'openalex'
                      ? 'OpenAlex'
                      : paper.source === 'semanticscholar'
                        ? 'Semantic Scholar'
                        : 'arXiv';

                  return (
                    <article
                      key={paper.arxivId}
                      onClick={() => setSelectedIndex(idx)}
                      className={`px-6 py-4 transition-colors space-y-2.5 ${
                        isSelected
                          ? 'bg-[#EFF6FF]/60 dark:bg-[#1E293B]/35'
                          : 'hover:bg-[#F8F9FB] dark:hover:bg-[#11141A]/50'
                      }`}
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
                          <span className="px-1.5 py-0.5 rounded-[4px] bg-black/[0.05] dark:bg-white/[0.07] font-sans font-medium text-[#181B20] dark:text-[#ECEFF4]">
                            {sourceBadge}
                          </span>
                          <span>{paper.arxivId}</span>
                          <span>·</span>
                          <span className="font-sans">{paper.faculty}</span>
                          {paper.publishedAt && (
                            <>
                              <span>·</span>
                              <span>{paper.publishedAt}</span>
                            </>
                          )}
                          {typeof paper.citationCount === 'number' && paper.citationCount > 0 && (
                            <>
                              <span>·</span>
                              <span className="font-sans">{paper.citationCount.toLocaleString()} citations</span>
                            </>
                          )}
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
                        {hasPdf && (
                          <>
                            <button
                              type="button"
                              onClick={() => openPaperPreview(paper)}
                              className="px-3 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#1D4ED8] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Read PDF</span>
                            </button>

                            <a
                              href={downloadHref}
                              download={`${paper.arxivId}.pdf`}
                              className="px-3 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#1D4ED8] inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Download PDF</span>
                            </a>
                          </>
                        )}

                        {paper.landingUrl && (
                          <button
                            type="button"
                            onClick={() => void openExternalUrl(paper.landingUrl!)}
                            className="px-3 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#1D4ED8] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Open Source</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            void openExternalUrl(
                              `https://scholar.google.com/scholar?q=${encodeURIComponent(paper.title)}`
                            )
                          }
                          className="px-3 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#1D4ED8] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <GraduationCap className="w-3.5 h-3.5" />
                          <span>Scholar</span>
                        </button>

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
            {dbStatus !== 'ready' ? (
              <div className="p-8 sm:p-12 flex items-center justify-center">
                <div className="w-full max-w-lg rounded-xl border border-black/[0.08] dark:border-white/[0.09] bg-[#F8F9FB] dark:bg-[#13161E] p-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Database className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h2 className="text-sm font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                        {dbStatus === 'unmigrated'
                          ? 'PostgreSQL schema needs migration'
                          : dbStatus === 'auth_required'
                            ? 'PostgreSQL credentials required'
                            : 'Local PostgreSQL is not connected'}
                      </h2>
                      <p className="text-xs leading-relaxed text-[#525A69] dark:text-[#9CA3B4]">
                        {dbReason ||
                          'Connect PostgreSQL to save papers and research notes offline, or keep browsing online papers in Paper Search.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {dbStatus !== 'auth_required' && (
                      <button
                        type="button"
                        disabled={migratingNow}
                        onClick={() => void handleQuickMigrate()}
                        className="h-8 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {migratingNow ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wrench className="w-3.5 h-3.5" />
                        )}
                        <span>{migratingNow ? 'Setting up & migrating…' : 'One-Click Setup & Migrate'}</span>
                      </button>
                    )}
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="h-8 px-3.5 rounded-lg border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1B1F29] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        <span>Open Database Settings</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : libraryPapers.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#525A69] dark:text-[#8B94A7]">
                No papers ingested yet. Search arXiv, OpenAlex, or Semantic Scholar to ingest PDFs locally, or add a research note.
              </div>
            ) : (
              libraryPapers.map((paper) => {
                const isLocalPdf = paper.arxivId.startsWith('localpdf-');
                const isLocalNoteOnly =
                  paper.arxivId.startsWith('local-') || paper.arxivId.startsWith('localdoc-');
                const hasReadablePdf = isLocalPdf || !isLocalNoteOnly || Boolean(paper.hasLocalPdf);
                const downloadHref = buildPdfSrc(paper.arxivId, paper.pdfUrl, true, paper.id);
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

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {hasReadablePdf && (
                        <>
                          <button
                            type="button"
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
                            className="px-3 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#1D4ED8] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Open Offline PDF Reader</span>
                          </button>
                          <a
                            href={downloadHref}
                            download={`${paper.arxivId}.pdf`}
                            className="px-3 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#1D4ED8] inline-flex items-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Save PDF</span>
                          </a>
                        </>
                      )}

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
                          className="px-3 py-1.5 rounded-[5px] border border-[#2563EB]/30 bg-[#2563EB]/[0.07] dark:bg-[#2563EB]/15 text-xs font-medium text-[#1D4ED8] dark:text-[#93C5FD] hover:bg-[#2563EB]/15 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>Send to Canvas</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {subTab === 'note' && (
          <div className="flex-1 overflow-y-auto island-scroll p-6 space-y-6 max-w-3xl">
            <div className="rounded-xl border-2 border-dashed border-black/[0.12] dark:border-white/[0.14] bg-[#F8F9FB] dark:bg-[#14171F] p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-[#111318] dark:text-[#ECEFF4] flex items-center gap-2">
                    <Upload className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span>Upload Local PDF, Markdown, or TXT Files</span>
                  </h2>
                  <p className="text-xs text-[#525A69] dark:text-[#8B94A7]">
                    Drop files anywhere or browse your computer. PDFs are cached offline for the built-in reader and chunked into PostgreSQL for RAG.
                  </p>
                </div>
                <div className="w-44">
                  <input
                    type="text"
                    value={uploadFaculty}
                    onChange={(e) => setUploadFaculty(e.target.value)}
                    placeholder="Collection / Faculty"
                    aria-label="Upload collection name"
                    className="w-full h-8 px-2.5 text-xs rounded-[5px] bg-white dark:bg-[#1B1F29] border border-[#D9DEE6] dark:border-[#262B36] text-[#111318] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={Boolean(uploadingStatus)}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 rounded-[5px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {uploadingStatus ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingStatus || 'Choose .pdf, .md, or .txt Files'}</span>
                </button>
                <span className="text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
                  Up to 15 MB per PDF · 2 MB per Markdown / TXT
                </span>
              </div>
            </div>

            <form onSubmit={handleSaveNote} className="space-y-4">
              <div className="text-xs font-semibold text-[#525A69] dark:text-[#8B94A7] uppercase tracking-wider">
                Or Paste a Research Note Directly
              </div>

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
                  rows={8}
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
          </div>
        )}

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
                    {activePdfPaper.arxivId} · {activePdfPaper.faculty}
                    {activePdfPaper.pageNumber ? ` · p.${activePdfPaper.pageNumber}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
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
                        title="Clip an evidence quote & page number directly onto Lumina Whiteboard"
                        className={`px-2.5 py-1.5 rounded-[5px] border text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                          clipPanelOpen
                            ? 'border-[#2563EB] bg-[#2563EB] text-white'
                            : 'border-[#2563EB]/30 bg-[#2563EB]/[0.07] dark:bg-[#2563EB]/15 text-[#1D4ED8] dark:text-[#93C5FD] hover:bg-[#2563EB]/15'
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
                        title="Place linked knowledge card on Lumina Draw canvas"
                        className="px-2.5 py-1.5 rounded-[5px] border border-[#2563EB]/30 bg-[#2563EB]/[0.07] dark:bg-[#2563EB]/15 text-xs font-medium text-[#1D4ED8] dark:text-[#93C5FD] hover:bg-[#2563EB]/15 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Canvas</span>
                      </button>
                    </>
                  )}

                  <a
                    href={buildPdfSrc(activePdfPaper.arxivId, activePdfPaper.pdfUrl, true, activePdfPaper.paperId)}
                    download={`${activePdfPaper.arxivId}.pdf`}
                    className="px-2.5 py-1.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] text-xs font-medium text-[#111318] dark:text-[#ECEFF4] hover:border-[#1D4ED8] inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save</span>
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
                      className="px-2.5 py-1.5 rounded-[5px] bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      {ingestingId === activePdfPaper.arxivId ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Database className="w-3.5 h-3.5" />
                      )}
                      <span>{activePdfPaper.ingested ? 'Re-Embed' : 'Ingest & Embed'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setClipPanelOpen(false);
                      setActivePdfPaper(null);
                    }}
                    className="p-1.5 rounded-[5px] text-[#8B94A7] hover:text-[#111318] dark:hover:text-[#ECEFF4] cursor-pointer"
                    aria-label="Close PDF reader"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </header>

              {/* PDF Evidence Clipper Bar */}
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
                  className="px-4 py-2.5 border-b border-[#E6EAF0] dark:border-[#222732] bg-[#F8FAFC] dark:bg-[#13161E] space-y-2 shrink-0"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                      <span>Page</span>
                      <input
                        type="number"
                        min={1}
                        max={9999}
                        value={clipPage}
                        onChange={(e) => setClipPage(e.target.value)}
                        className="w-16 h-6 px-1.5 rounded border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1B202C] text-xs font-mono text-[#181B20] dark:text-[#ECEFF4] outline-none focus:border-[#2563EB]"
                      />
                    </label>
                    <div className="inline-flex items-center gap-0.5 p-0.5 rounded bg-black/[0.05] dark:bg-white/[0.07]">
                      {(['claim', 'metric', 'paper', 'code'] as ResearchCardKind[]).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setClipKind(k)}
                          className={`px-2 py-0.5 rounded text-[10.5px] font-medium capitalize cursor-pointer ${
                            clipKind === k
                              ? 'bg-white dark:bg-[#262C3B] text-[#2563EB] dark:text-[#60A5FA] shadow-xs'
                              : 'text-[#64748B] dark:text-[#94A3B8]'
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
                      className="ml-auto text-[11px] text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      Jump to p.{Math.max(1, parseInt(clipPage, 10) || 1)}
                    </button>
                  </div>
                  <div className="flex items-end gap-2">
                    <textarea
                      rows={2}
                      value={clipQuote}
                      onChange={(e) => setClipQuote(e.target.value)}
                      placeholder="Paste key quote, metric, or equation from this page to pin on Whiteboard…"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1B202C] text-xs text-[#181B20] dark:text-[#ECEFF4] placeholder-[#8E95A5] outline-none focus:border-[#2563EB] resize-none"
                    />
                    <button
                      type="submit"
                      className="h-8 px-3 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium whitespace-nowrap cursor-pointer shrink-0"
                    >
                      Pin Evidence
                    </button>
                  </div>
                </form>
              )}

              <div className="flex-1 bg-[#EAECEF] dark:bg-[#0E1014] relative">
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
