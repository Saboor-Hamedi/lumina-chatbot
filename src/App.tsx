import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { ShortcutsProvider } from './contexts/ShortcutsContext';
import { UpdaterProvider } from './contexts/UpdaterContext';
import { ArxivLibrary, type LibrarySubTab, type PaperCanvasCardPayload } from './components/ArxivLibrary';
import { ChatWorkspace } from './components/ChatWorkspace';
import { DatabaseExplorer } from './components/DatabaseExplorer';
import { GlobalCommandPalette, type PaletteVaultFileItem } from './components/GlobalCommandPalette';
import { HybridSearchLab } from './components/HybridSearchLab';
import { LuminaDrawWorkspace } from './lumina-draw';
import { SettingContainer, type SettingsSectionId } from './components/settings/SettingContainer';

const Lumina3DWorkspace = lazy(() => import('./lumina-3d/Lumina3DWorkspace'));
const LuminaSlidesWorkspace = lazy(() =>
  import('./lumina-slides').then((m) => ({ default: m.LuminaSlidesWorkspace }))
);
import {
  createStarterSlideDeck,
  makeSlideId,
  sanitizeSlideDeck,
  type SlideDeckDocument,
  type SlideVaultSummary,
} from './lumina-slides';
import { Activitybar, type WorkspaceTab } from './components/activitybar/Activitybar';
import { Sidebar } from './components/sidebar/Sidebar';
import { Statusbar } from './components/statusbar/Statusbar';
import { Titlebar } from './components/titlebar/Titlebar';
import { GlobalErrorModal, type GlobalErrorEntry } from './components/GlobalErrorModal';
import { GlobalTooltipProvider } from './components/LuminaTooltip';
import { VaultMoveDialog, type VaultDialogState } from './components/VaultMoveDialog';
import { useDrawingVault } from './hooks/useDrawingVault';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts';
import { useIslandResize } from './hooks/useIslandResize';
import { API_BASE, apiJson, streamChatMessage } from './lib/apiClient';
import { syncDeckToWorkspace } from './services/slideWorkspaceClient';
import type {
  AIProviderId,
  AlgorithmAccuracySummary,
  AttachedImageInput,
  ChatCitation,
  ChatMessageRecord,
  ChatSessionRecord,
  GeneratedMediaItem,
  JudgeMode,
  JudgeVerdict,
  LocalDownloadJob,
  LocalEngineConfig,
  LocalModelSpec,
  MediaGenerationRequest,
  PaperRecord,
  ProviderStatusInfo,
  ScrapedPageMeta,
  SearchAlgorithm,
} from './types/lumina';

interface BootstrapPayload {
  dbConnected?: boolean;
  activeDatabase?: string | null;
  providers: ProviderStatusInfo[];
  localModels: LocalModelSpec[];
  localConfig: LocalEngineConfig;
  downloads: LocalDownloadJob[];
  faculties: { id: string; label: string }[];
  sessions: ChatSessionRecord[];
  corpusStats: { papers: number; chunks: number };
}

const DEFAULT_LOCAL_CONFIG: LocalEngineConfig = {
  activeEngine: 'llama.cpp',
  activeModelId: 'lumina-offline-rag',
  endpointUrl: 'http://127.0.0.1:11434',
  contextLength: 8192,
  gpuLayers: 32,
  threads: 6,
  offlineRagStrict: true,
};

// Always-available fallback provider catalog so Settings → AI & Retrieval
// is never empty even before PostgreSQL is migrated or the API responds.
const DEFAULT_PROVIDERS: ProviderStatusInfo[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    description: 'Gemini 4 Hydrogen & Flash Lite models via @google/genai + Visual & Motion Studio.',
    configured: false,
    isOfflineCapable: false,
    models: [
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', contextWindow: '1M tokens' },
      { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', contextWindow: '1M tokens' },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    description: 'GPT-4.1, GPT-4o & o4-mini with native images, Sora video & Motion Studio.',
    configured: false,
    isOfflineCapable: false,
    models: [
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini (Fast & Smart)', contextWindow: '1M tokens' },
      { id: 'gpt-4.1', label: 'GPT-4.1 (Flagship)', contextWindow: '1M tokens' },
      { id: 'gpt-4o', label: 'GPT-4o', contextWindow: '128K' },
      { id: 'o4-mini', label: 'o4-mini (Reasoning)', contextWindow: '200K' },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    description: 'Cheapest cloud option: DeepSeek V4.1 Flash ($0.15/1M in, $0.003 cache hit) & V4 Pro.',
    configured: false,
    isOfflineCapable: false,
    models: [
      { id: 'deepseek-flash', label: 'DeepSeek V4.1 Flash (Cheapest)', contextWindow: '$0.15/1M' },
      { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', contextWindow: '$0.66/1M' },
      { id: 'deepseek-chat', label: 'DeepSeek V3 Chat', contextWindow: '64K' },
      { id: 'deepseek-reasoner', label: 'DeepSeek R1 Reasoner', contextWindow: '64K' },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    description: 'Claude 3.7 Sonnet & 3.5 Haiku academic writing models.',
    configured: false,
    isOfflineCapable: false,
    models: [
      { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet', contextWindow: '200K tokens' },
      { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku', contextWindow: '200K tokens' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    description: 'One-click OAuth connect with live Free Models (:free) — no manual API key needed.',
    configured: false,
    isOfflineCapable: false,
    oauthConnectUrl: 'https://openrouter.ai/auth?callback_url=http%3A%2F%2F127.0.0.1%3A3000%2Fapi%2Fproviders%2Fopenrouter%2Fcallback',
    models: [
      { id: 'openrouter/free', label: 'OpenRouter Free Router (Auto)', contextWindow: 'FREE · Auto' },
      { id: 'deepseek/deepseek-r1-0528:free', label: 'DeepSeek R1 (Free)', contextWindow: 'FREE · 128K' },
      { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B Instruct (Free)', contextWindow: 'FREE · 128K' },
      { id: 'google/gemma-3-27b-it:free', label: 'Gemma 3 27B (Free)', contextWindow: 'FREE · 128K' },
      { id: 'qwen/qwen3-235b-a22b:free', label: 'Qwen 3 235B (Free)', contextWindow: 'FREE · 128K' },
    ],
  },
  {
    id: 'local',
    name: 'Local Engine (llama.cpp)',
    description: '100% offline GGUF inference via llama.cpp, Ollama, or built-in extractive RAG.',
    configured: true,
    isOfflineCapable: true,
    models: [
      { id: 'lumina-offline-rag', label: 'Lumina Extractive RAG (Native)', contextWindow: 'PostgreSQL Corpus' },
    ],
  },
];

type NotifyVariant = 'info' | 'success' | 'warning' | 'error';

function isBenignWebSocketNoise(msg: string): boolean {
  return /websocket\s+closed\s+without\s+opened|failed\s+to\s+construct\s+'websocket'|@vite\/client|hmr|ws:\/\/|wss:\/\//i.test(
    msg
  );
}

function LuminaWorkspace() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('chat');
  const [visitedTabs, setVisitedTabs] = useState<Set<WorkspaceTab>>(() => new Set(['chat']));

  const markTabVisited = useCallback((tab: WorkspaceTab) => {
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  }, []);

  const selectTab = useCallback(
    (tab: WorkspaceTab) => {
      setActiveTab(tab);
      markTabVisited(tab);
    },
    [markTabVisited]
  );

  const [activeDatabaseName, setActiveDatabaseName] = useState<string | null>(null);
  const activeDbRef = useRef<string | null | undefined>(undefined);
  const [dbGeneration, setDbGeneration] = useState(0);

  const [providers, setProviders] = useState<ProviderStatusInfo[]>(DEFAULT_PROVIDERS);
  const [localModels, setLocalModels] = useState<LocalModelSpec[]>([]);
  const [localConfig, setLocalConfig] = useState<LocalEngineConfig>(DEFAULT_LOCAL_CONFIG);
  const [downloads, setDownloads] = useState<LocalDownloadJob[]>([]);
  const [faculties, setFaculties] = useState<{ id: string; label: string }[]>([
    { id: 'all', label: 'All Faculties' },
    { id: 'cs_ir', label: 'Information Retrieval' },
    { id: 'cs_ai', label: 'AI, ML & NLP' },
    { id: 'cs', label: 'Computer Science' },
  ]);
  const [corpusStats, setCorpusStats] = useState({ papers: 0, chunks: 0 });

  const [sessions, setSessions] = useState<ChatSessionRecord[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);

  // Default to the cheapest cloud model (DeepSeek V4.1 Flash); hydrated from app-data settings.json on load
  const [selectedProvider, setSelectedProvider] = useState<AIProviderId>('deepseek');
  const [selectedModel, setSelectedModel] = useState('deepseek-flash');
  const [searchAlgorithm, setSearchAlgorithm] = useState<SearchAlgorithm>('hybrid');
  const [alpha, setAlpha] = useState(0.5);
  const [useRag, setUseRag] = useState(true);
  const [developMode, setDevelopMode] = useState(false);
  const [resultCount, setResultCount] = useState(5); // 1 to 10
  const [judgeMode, setJudgeMode] = useState<JudgeMode>('ai');

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingStatus, setStreamingStatus] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [streamingCitations, setStreamingCitations] = useState<ChatCitation[]>([]);
  const [streamingAccuracy, setStreamingAccuracy] = useState<AlgorithmAccuracySummary | null>(null);
  const [streamingJudgeVerdict, setStreamingJudgeVerdict] = useState<JudgeVerdict | null>(null);
  const [streamingScrapedPages, setStreamingScrapedPages] = useState<ScrapedPageMeta[]>([]);
  const [streamingMedia, setStreamingMedia] = useState<GeneratedMediaItem[]>([]);
  const [streamingSlideDeck, setStreamingSlideDeck] = useState<SlideDeckDocument | null>(null);
  const [activeSlideDeck, setActiveSlideDeck] = useState<SlideDeckDocument | null>(null);
  const [slideDeckSourceMsgId, setSlideDeckSourceMsgId] = useState<number | null>(null);
  const [slideOverlayOpen, setSlideOverlayOpen] = useState(false);
  const [slideOverlayFullscreen, setSlideOverlayFullscreen] = useState(false);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [slideVaultDecks, setSlideVaultDecks] = useState<SlideVaultSummary[]>([]);

  useEffect(() => {
    if (!slideOverlayOpen) setSlideOverlayFullscreen(false);
  }, [slideOverlayOpen]);
  const [memoryBadge, setMemoryBadge] = useState<{
    action: 'saved' | 'updated' | 'deleted';
    summary: string;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [libraryPapers, setLibraryPapers] = useState<PaperRecord[]>([]);
  const [activeLibraryPaperId, setActiveLibraryPaperId] = useState<string | null>(null);
  const [pendingPdfArxivId, setPendingPdfArxivId] = useState<string | null>(null);
  const [pendingPdfPageNumber, setPendingPdfPageNumber] = useState<number | null>(null);
  const [pendingLibrarySubTab, setPendingLibrarySubTab] = useState<LibrarySubTab | null>(null);
  const [pendingMermaidImport, setPendingMermaidImport] = useState<{ code: string; id: number } | null>(null);
  const [pendingPaperCardImport, setPendingPaperCardImport] = useState<{
    paper: PaperCanvasCardPayload;
    id: number;
  } | null>(null);
  const [pendingElementsImport, setPendingElementsImport] = useState<{
    elements: import('./lumina-draw/types/draw').DrawElement[];
    label: string;
    id: number;
  } | null>(null);
  const [pendingImageImport, setPendingImageImport] = useState<{
    blob: Blob;
    label: string;
    id: number;
  } | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [commandPaletteMode, setCommandPaletteMode] = useState<'data' | 'commands'>('data');
  // Global error log (shown as a single small pill on the Statusbar; click to open modal & copy error code).
  const [globalErrors, setGlobalErrors] = useState<GlobalErrorEntry[]>([]);
  const [showErrorModal, setShowErrorModal] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const errorSeqRef = useRef(1000);
  const noticeTimerRef = useRef<number | null>(null);

  // Left history island visibility + smooth pointer-capture resize.
  const [showLeftSidebar, setShowLeftSidebar] = useState(true);
  const leftResize = useIslandResize({
    storageKey: 'lumina:left-island-width',
    defaultWidth: 248,
    minWidth: 180,
    maxWidth: 380,
    side: 'left',
    collapseThreshold: 130,
    onCollapse: () => setShowLeftSidebar(false),
  });
  // Right sidebar (Retrieval Analytics in Develop Mode, toggled via Ctrl+B).
  const [showRightSidebar, setShowRightSidebar] = useState(false);
  // Settings modal (titlebar = main titlebar), opened from the activity bar / chat header.
  const [showSettings, setShowSettings] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<SettingsSectionId>('ai');
  const { theme, setTheme } = useTheme();

  const openSettings = useCallback(() => {
    setSettingsInitialSection('ai');
    setShowSettings(true);
  }, []);
  const closeSettings = useCallback(() => setShowSettings(false), []);
  const clearPendingPdf = useCallback(() => {
    setPendingPdfArxivId(null);
    setPendingPdfPageNumber(null);
  }, []);
  const clearPendingLibrarySubTab = useCallback(() => setPendingLibrarySubTab(null), []);
  const clearPendingMermaid = useCallback(() => setPendingMermaidImport(null), []);
  const clearPendingPaperCard = useCallback(() => setPendingPaperCardImport(null), []);
  const clearPendingElementsImport = useCallback(() => setPendingElementsImport(null), []);
  const clearPendingImageImport = useCallback(() => setPendingImageImport(null), []);
  const openShortcutsSettings = useCallback(() => {
    setSettingsInitialSection('shortcuts');
    setShowSettings(true);
  }, []);
  const openDatabaseSettings = useCallback(() => {
    setSettingsInitialSection('migration');
    setShowSettings(true);
  }, []);
  const toggleErrorMenu = useCallback(() => setShowErrorModal((v) => !v), []);
  const closeErrorModal = useCallback(() => setShowErrorModal(false), []);
  const clearAllErrors = useCallback(() => {
    setGlobalErrors([]);
    setShowErrorModal(false);
  }, []);
  const dismissOneError = useCallback((id: string) => {
    setGlobalErrors((prev) => prev.filter((e) => e.id !== id));
  }, []);
  const [zenMode, setZenMode] = useState(false);
  const toggleLeftSidebar = useCallback(() => setShowLeftSidebar((v) => !v), []);
  const toggleZenMode = useCallback(() => setZenMode((v) => !v), []);
  const openLibraryTab = useCallback(() => selectTab('library'), [selectTab]);

  const notify = useCallback(
    (
      title: string,
      description: string,
      variant: NotifyVariant = 'info',
      action?: { label: string; onClick: () => void; autoOpen?: boolean }
    ) => {
      if (variant === 'error' || variant === 'warning') {
        errorSeqRef.current += 1;
        const code = `ERR-${errorSeqRef.current}`;
        const entry: GlobalErrorEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          code,
          title,
          message: description || title,
          variant,
          timestamp: new Date().toLocaleTimeString(),
          actionLabel: action?.label,
          onAction: action?.onClick,
        };
        setGlobalErrors((prev) => [entry, ...prev].slice(0, 30));
        if (action?.autoOpen) setShowErrorModal(true);
        return;
      }

      setStatusNotice(description ? `${title} · ${description}` : title);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = window.setTimeout(() => {
        setStatusNotice(null);
      }, 4500);
    },
    []
  );

  // Local Drawing Vault (persisted on Documents path by default, movable anywhere on disk)
  const handleVaultError = useCallback(
    (msg: string) => notify('Drawing Vault', msg, 'error'),
    [notify]
  );
  const vault = useDrawingVault(handleVaultError);
  const [vaultDialog, setVaultDialog] = useState<VaultDialogState>({ open: false });
  const flushVaultSaveRef = useRef<(() => Promise<void>) | null>(null);
  const flushVault3DSaveRef = useRef<(() => Promise<void>) | null>(null);

  const flushPendingVaultEdit = useCallback(async () => {
    if (flushVaultSaveRef.current) {
      try {
        await flushVaultSaveRef.current();
      } catch {
        // Non-blocking flush safeguard
      }
    }
  }, []);

  const flushPending3DEdit = useCallback(async () => {
    if (flushVault3DSaveRef.current) {
      try {
        await flushVault3DSaveRef.current();
      } catch {
        // Non-blocking flush safeguard
      }
    }
  }, []);

  const handleOpenVault3DFileFromUi = useCallback(
    (target: { relativePath?: string; absPath?: string }) => {
      setShowSettings(false);
      selectTab('studio3d');
      void flushPending3DEdit().then(() => vault.open3DFile(target));
    },
    [flushPending3DEdit, selectTab, vault]
  );

  const handleOpenVaultFileFromUi = useCallback(
    (target: { relativePath?: string; absPath?: string }) => {
      const targetPath = (target.relativePath || target.absPath || '').toLowerCase();
      if (targetPath.endsWith('.lumina3d.json')) {
        handleOpenVault3DFileFromUi(target);
        return;
      }
      setShowSettings(false);
      selectTab('draw');
      void flushPendingVaultEdit().then(() => vault.openFile(target));
    },
    [flushPendingVaultEdit, handleOpenVault3DFileFromUi, selectTab, vault]
  );

  const handleCreateVault3DSceneFromUi = useCallback(
    async (options?: { name?: string; initialContent?: string }) => {
      const name = options?.name?.trim() || 'Untitled 3D Scene';
      setShowSettings(false);
      selectTab('studio3d');
      await flushPending3DEdit();
      const res = await vault.createNew3DScene(name, '3D Studio', options?.initialContent);
      if (res) {
        notify('Created 3D project', `${res.file.displayName} saved in vault`, 'info');
      }
    },
    [flushPending3DEdit, notify, selectTab, vault]
  );

  const handleImport3DFileFromUi = useCallback(
    async (fileName: string, rawContent: string) => {
      setShowSettings(false);
      selectTab('studio3d');
      await flushPending3DEdit();
      const res = await vault.import3DContent(fileName, rawContent, '3D Studio');
      if (res) {
        notify('3D project imported', `${res.file.displayName} saved to vault`, 'info');
      }
    },
    [flushPending3DEdit, notify, selectTab, vault]
  );

  const handleSave3DToVault = useCallback(
    async (content: string, fallbackName?: string, targetAbsPath?: string) => {
      const absToSave = targetAbsPath ?? vault.active3DFile?.absPath;
      if (absToSave) {
        await vault.save3DFile({
          absPath: absToSave,
          content,
          overwrite: true,
        });
      } else {
        await vault.save3DFile({
          name: fallbackName || 'Untitled 3D Scene',
          folder: '3D Studio',
          content,
          overwrite: false,
        });
      }
    },
    [vault]
  );

  const handleCreateVaultDrawingFromUi = useCallback(
    async (
      folderOrOptions:
        | string
        | { name?: string; folder?: string; initialContent?: string } = ''
    ) => {
      const opts =
        typeof folderOrOptions === 'string'
          ? { folder: folderOrOptions }
          : folderOrOptions ?? {};
      const name = opts.name?.trim() || 'Untitled Project';
      const folder = opts.folder ?? '';
      setShowSettings(false);
      selectTab('draw');
      await flushPendingVaultEdit();
      const res = await vault.createNewDrawing(name, folder, opts.initialContent);
      if (res) {
        notify('Created project', `${res.file.displayName} saved in vault`, 'info');
      }
    },
    [flushPendingVaultEdit, notify, selectTab, vault]
  );

  const handleImportExcalidrawFromUi = useCallback(
    async (fileName: string, rawContent: string, folder = '') => {
      setShowSettings(false);
      selectTab('draw');
      await flushPendingVaultEdit();
      await vault.importExcalidrawContent(fileName, rawContent, folder);
    },
    [flushPendingVaultEdit, selectTab, vault]
  );

  const handleSaveCanvasToVault = useCallback(
    async (content: string, fallbackName?: string, targetAbsPath?: string) => {
      const absToSave = targetAbsPath ?? vault.activeFile?.absPath;
      if (absToSave) {
        await vault.saveFile({
          absPath: absToSave,
          content,
          overwrite: true,
        });
      } else {
        await vault.saveFile({
          name: fallbackName || 'Untitled Diagram',
          content,
          overwrite: false,
        });
      }
    },
    [vault]
  );

  // Capture uncaught runtime errors / promise rejections into the single Statusbar error indicator,
  // disable default WebView2 browser context menu and accidental pinch-zoom.
  useEffect(() => {
    const formatCompactLocation = (filename?: string, lineno?: number, colno?: number) => {
      if (!filename) return '';
      const shortFile = filename.split(/[\\/]/).pop()?.split('?')[0] ?? filename;
      return lineno ? ` (${shortFile}:${lineno}${colno ? `:${colno}` : ''})` : ` (${shortFile})`;
    };
    const extractStackHint = (err: unknown) => {
      if (!(err instanceof Error) || !err.stack) return '';
      const lines = err.stack.split('\n').slice(1);
      const appLine = lines.find((l) => l.includes('/src/') || l.includes('\\src\\')) ?? lines[0];
      if (!appLine) return '';
      const cleaned = appLine.trim().replace(/^at\s+/, '').slice(0, 96);
      return cleaned ? ` — ${cleaned}` : '';
    };
    const onWindowError = (event: ErrorEvent) => {
      const msg = event.message || 'An unexpected error occurred.';
      if (isBenignWebSocketNoise(msg)) return;
      const loc = formatCompactLocation(event.filename, event.lineno, event.colno);
      const hint = loc || extractStackHint(event.error);
      notify('Runtime error', `${msg}${hint}`, 'error');
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason instanceof Error ? event.reason.message : String(event.reason ?? 'Unhandled rejection');
      if (isBenignWebSocketNoise(reason)) return;
      notify('Async error', `${reason}${extractStackHint(event.reason)}`, 'error');
    };
    const onContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };
    const onWheel = (event: WheelEvent) => {
      // Prevent accidental whole-window pinch-zoom while still letting zoom modals capture it first
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
      }
    };
    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    document.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('wheel', onWheel, { passive: false });
    const onOpenMermaidInCanvas = (event: Event) => {
      const code = (event as CustomEvent<{ code?: string }>).detail?.code;
      if (!code || !code.trim()) return;
      setShowSettings(false);
      setPendingMermaidImport({ code, id: Date.now() });
      selectTab('draw');
    };
    window.addEventListener('lumina:open-mermaid-in-canvas', onOpenMermaidInCanvas);
    return () => {
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      document.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('lumina:open-mermaid-in-canvas', onOpenMermaidInCanvas);
    };
  }, [notify, selectTab]);

  const persistSettingsPatch = useCallback((patch: Record<string, unknown>) => {
    void apiJson('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }).catch(() => {});
  }, []);

  const handleChangeProvider = useCallback(
    (prov: AIProviderId, model: string) => {
      setSelectedProvider(prov);
      setSelectedModel(model);
      persistSettingsPatch({ selectedProvider: prov, selectedModel: model });
    },
    [persistSettingsPatch]
  );

  const handleChangeModel = useCallback(
    (model: string) => {
      setSelectedModel(model);
      persistSettingsPatch({ selectedModel: model });
    },
    [persistSettingsPatch]
  );

  const handleChangeAlgorithm = useCallback(
    (alg: SearchAlgorithm) => {
      setSearchAlgorithm(alg);
      persistSettingsPatch({ searchAlgorithm: alg });
    },
    [persistSettingsPatch]
  );

  const handleChangeAlpha = useCallback(
    (val: number) => {
      setAlpha(val);
      persistSettingsPatch({ alpha: val });
    },
    [persistSettingsPatch]
  );

  const handleToggleRag = useCallback(
    (enabled: boolean) => {
      setUseRag(enabled);
      persistSettingsPatch({ useRag: enabled });
    },
    [persistSettingsPatch]
  );

  const handleToggleDevelopMode = useCallback(
    (enabled: boolean) => {
      setDevelopMode(enabled);
      if (!enabled) {
        // Develop Mode OFF = clean ChatGPT-style RAG interacting with database automatically
        setUseRag(true);
        setActiveTab((prev) => (prev === 'search' ? 'chat' : prev));
        persistSettingsPatch({ developMode: false, useRag: true });
      } else {
        persistSettingsPatch({ developMode: true });
      }
    },
    [persistSettingsPatch]
  );

  const handleChangeResultCount = useCallback(
    (count: number) => {
      setResultCount(count);
      persistSettingsPatch({ resultCount: count });
    },
    [persistSettingsPatch]
  );

  const handleChangeJudgeMode = useCallback(
    (mode: JudgeMode) => {
      setJudgeMode(mode);
      persistSettingsPatch({ judgeMode: mode });
    },
    [persistSettingsPatch]
  );

  // Hydrate saved provider, model, retrieval, and judge settings from app-data settings.json
  useEffect(() => {
    void (async () => {
      try {
        const res = await apiJson<{
          settings: {
            selectedProvider?: AIProviderId;
            selectedModel?: string;
            searchAlgorithm?: SearchAlgorithm;
            alpha?: number;
            useRag?: boolean;
            developMode?: boolean;
            resultCount?: number;
            judgeMode?: JudgeMode;
          };
          providers?: ProviderStatusInfo[];
        }>('/api/settings');
        const s = res.settings;
        if (s?.selectedProvider) setSelectedProvider(s.selectedProvider);
        if (s?.selectedModel) setSelectedModel(s.selectedModel);
        if (s?.searchAlgorithm) setSearchAlgorithm(s.searchAlgorithm);
        if (typeof s?.alpha === 'number') setAlpha(s.alpha);
        if (typeof s?.developMode === 'boolean') {
          setDevelopMode(s.developMode);
        }
        if (typeof s?.useRag === 'boolean') {
          setUseRag(s.useRag);
        }
        if (typeof s?.resultCount === 'number') setResultCount(s.resultCount);
        if (s?.judgeMode) setJudgeMode(s.judgeMode);
        if (res.providers?.length) setProviders(res.providers);
      } catch {
        // Fallback defaults remain active
      }
    })();
  }, []);

  const refreshProviders = useCallback(async (): Promise<ProviderStatusInfo[] | null> => {
    try {
      const data = await apiJson<{
        providers: ProviderStatusInfo[];
        localModels: LocalModelSpec[];
        localConfig: LocalEngineConfig;
        downloads: LocalDownloadJob[];
      }>('/api/providers');
      if (data.providers?.length) setProviders(data.providers);
      if (data.localModels) setLocalModels(data.localModels);
      if (data.localConfig) setLocalConfig(data.localConfig);
      if (data.downloads) setDownloads(data.downloads);
      return data.providers?.length ? data.providers : null;
    } catch {
      // Keep DEFAULT_PROVIDERS so Settings → AI & Retrieval is never empty
      return null;
    }
  }, []);

  const loadBootstrap = useCallback(async (opts?: { silent?: boolean }): Promise<boolean> => {
    // Always load provider catalog independently of PostgreSQL state
    if (!opts?.silent) void refreshProviders();
    try {
      const data = await apiJson<BootstrapPayload>('/api/bootstrap');
      const nextDb = data.activeDatabase ?? null;
      const dbSwitched = activeDbRef.current !== undefined && activeDbRef.current !== nextDb;
      activeDbRef.current = nextDb;
      setActiveDatabaseName(nextDb);
      if (!opts?.silent || dbSwitched || Boolean(data.dbConnected)) {
        setDbGeneration((g) => g + 1);
      }

      if (dbSwitched) {
        setActiveSessionId(null);
        setMessages([]);
        setStreamingStatus(null);
        setStreamingText('');
        setStreamingCitations([]);
        setStreamingAccuracy(null);
        setStreamingJudgeVerdict(null);
        setStreamingScrapedPages([]);
        setMemoryBadge(null);
      }

      if (data.providers?.length) setProviders(data.providers);
      setLocalModels(data.localModels);
      if (data.localConfig) setLocalConfig(data.localConfig);
      if (data.downloads) setDownloads(data.downloads);
      setFaculties(data.faculties);
      setSessions(data.sessions);
      setCorpusStats(data.corpusStats);
      return Boolean(data.dbConnected);
    } catch (err) {
      if (!opts?.silent) {
        const message = err instanceof Error ? err.message : 'Unable to initialize lumina-chatbot.';
        notify('Workspace load issue', message, 'error', {
          label: 'Open Settings',
          onClick: openDatabaseSettings,
        });
      }
      return false;
    }
  }, [notify, openDatabaseSettings, refreshProviders]);

  const loadLibraryPapers = useCallback(async () => {
    try {
      const data = await apiJson<{ papers: PaperRecord[] }>('/api/papers');
      if (Array.isArray(data.papers)) {
        setLibraryPapers(data.papers);
      }
    } catch {
      // Optional when PostgreSQL is not connected
    }
  }, []);

  useEffect(() => {
    void loadLibraryPapers();
  }, [loadLibraryPapers, dbGeneration, activeDatabaseName]);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: number | null = null;
    const retryDelaysMs = [4000, 8000, 15000, 30000];
    let attempt = 0;

    const scheduleRetry = () => {
      if (cancelled || attempt >= retryDelaysMs.length) return;
      const delay = retryDelaysMs[attempt++];
      retryTimer = window.setTimeout(async () => {
        if (cancelled || activeDbRef.current) return;
        const connected = await loadBootstrap({ silent: true });
        if (!connected) scheduleRetry();
      }, delay);
    };

    void loadBootstrap().then((connected) => {
      if (!connected) scheduleRetry();
    });

    const onWindowFocus = () => {
      if (!activeDbRef.current) {
        void loadBootstrap({ silent: true });
      }
    };
    window.addEventListener('focus', onWindowFocus);

    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener('focus', onWindowFocus);
    };
  }, [loadBootstrap]);

  const refreshSlideVault = useCallback(async () => {
    try {
      const resp = await apiJson<{ decks: SlideVaultSummary[] }>('/api/slides/vault');
      if (Array.isArray(resp?.decks)) {
        setSlideVaultDecks(resp.decks);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void refreshSlideVault();
  }, [refreshSlideVault]);

  const activeSlideDeckIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeSlideDeckIdRef.current = activeSlideDeck?.id ?? null;
  }, [activeSlideDeck?.id]);

  // Live SSE sync: refresh Presentations sidebar & open slide canvas immediately when an external MCP tool edits a deck
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    let source: EventSource | null = null;
    try {
      source = new EventSource(`${API_BASE}/api/mcp/events`);
      source.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            deckId?: string;
            title?: string;
            tool?: string;
          };
          if (msg.type === 'deck-updated' || msg.type === 'deck-deleted') {
            void refreshSlideVault();
            if (
              msg.type === 'deck-updated' &&
              msg.deckId &&
              activeSlideDeckIdRef.current === msg.deckId
            ) {
              void apiJson<{ deck: SlideDeckDocument }>(
                `/api/slides/vault/${encodeURIComponent(msg.deckId)}`
              )
                .then((res) => {
                  if (res?.deck) {
                    const next = sanitizeSlideDeck(res.deck, res.deck.title);
                    setActiveSlideDeck(next);
                    setActiveSlideIndex((prev) =>
                      Math.min(prev, Math.max(0, next.slides.length - 1))
                    );
                  }
                })
                .catch(() => {});
            }
            if (msg.type === 'deck-deleted' && msg.deckId && activeSlideDeckIdRef.current === msg.deckId) {
              setActiveSlideDeck(null);
            }
          }
        } catch {
          // Ignore malformed SSE event
        }
      };
    } catch {
      // Non-fatal if SSE unavailable
    }
    return () => {
      source?.close();
    };
  }, [refreshSlideVault]);

  const handleOpenSlideDeckFromSidebar = useCallback(
    async (deckId: string) => {
      try {
        const res = await apiJson<{ deck: SlideDeckDocument }>(
          `/api/slides/vault/${encodeURIComponent(deckId)}`
        );
        if (res?.deck) {
          setActiveSlideDeck(sanitizeSlideDeck(res.deck, res.deck.title));
          setActiveSlideIndex(0);
          setSlideDeckSourceMsgId(null);
          setSlideOverlayOpen(false);
          selectTab('slides');
        }
      } catch (err) {
        notify(
          'Unable to open presentation',
          err instanceof Error ? err.message : 'Could not load presentation from local vault.',
          'error'
        );
      }
    },
    [notify, selectTab]
  );

  const handleCreateNewSlideDeck = useCallback(async () => {
    const fresh = createStarterSlideDeck('Untitled Presentation', 'nordic-frost');
    setActiveSlideDeck(fresh);
    setActiveSlideIndex(0);
    setSlideDeckSourceMsgId(null);
    setSlideOverlayOpen(false);
    selectTab('slides');
    try {
      await apiJson(`/api/slides/vault/${encodeURIComponent(fresh.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ deck: fresh }),
      });
      await refreshSlideVault();
    } catch {
      // Auto-save in workspace will retry
    }
  }, [refreshSlideVault, selectTab]);

  const handleRenameSlideDeck = useCallback(
    async (deckId: string, newTitle: string) => {
      try {
        const res = await apiJson<{ deck: SlideDeckDocument }>(
          `/api/slides/vault/${encodeURIComponent(deckId)}`
        );
        if (!res?.deck) return;
        const updated: SlideDeckDocument = {
          ...res.deck,
          title: newTitle,
          updatedAt: new Date().toISOString(),
        };
        await apiJson(`/api/slides/vault/${encodeURIComponent(deckId)}`, {
          method: 'PUT',
          body: JSON.stringify({ deck: updated }),
        });
        setActiveSlideDeck((prev) => (prev && prev.id === deckId ? updated : prev));
        await refreshSlideVault();
      } catch (err) {
        notify(
          'Rename failed',
          err instanceof Error ? err.message : 'Unable to rename presentation.',
          'error'
        );
      }
    },
    [notify, refreshSlideVault]
  );

  const handleDuplicateSlideDeck = useCallback(
    async (deckId: string) => {
      try {
        const res = await apiJson<{ deck: SlideDeckDocument }>(
          `/api/slides/vault/${encodeURIComponent(deckId)}`
        );
        if (!res?.deck) return;
        const now = new Date().toISOString();
        const cloned: SlideDeckDocument = {
          ...JSON.parse(JSON.stringify(res.deck)),
          id: makeSlideId('deck'),
          title: `${res.deck.title} (Copy)`,
          createdAt: now,
          updatedAt: now,
        };
        await apiJson(`/api/slides/vault/${encodeURIComponent(cloned.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ deck: cloned }),
        });
        await refreshSlideVault();
        setActiveSlideDeck(cloned);
        setSlideDeckSourceMsgId(null);
        selectTab('slides');
        notify('Presentation duplicated', cloned.title, 'info');
      } catch (err) {
        notify(
          'Duplicate failed',
          err instanceof Error ? err.message : 'Unable to duplicate presentation.',
          'error'
        );
      }
    },
    [notify, refreshSlideVault, selectTab]
  );

  const handleDeleteSlideDeck = useCallback(
    async (deckId: string) => {
      try {
        await apiJson(`/api/slides/vault/${encodeURIComponent(deckId)}`, {
          method: 'DELETE',
        });
        await refreshSlideVault();
        notify('Presentation removed', 'Deleted from Presentations sidebar.', 'info');
      } catch (err) {
        notify(
          'Delete failed',
          err instanceof Error ? err.message : 'Unable to delete presentation.',
          'error'
        );
      }
    },
    [notify, refreshSlideVault]
  );

  const handleImportSlideFileFromSidebar = useCallback(
    async (file: File) => {
      const lower = file.name.toLowerCase();
      try {
        if (lower.endsWith('.json')) {
          const text = await file.text();
          const loaded = sanitizeSlideDeck(JSON.parse(text), file.name.replace(/\.json$/i, ''));
          await apiJson(`/api/slides/vault/${encodeURIComponent(loaded.id)}`, {
            method: 'PUT',
            body: JSON.stringify({ deck: loaded }),
          });
          setActiveSlideDeck(loaded);
          setSlideDeckSourceMsgId(null);
          selectTab('slides');
          await refreshSlideVault();
          notify('Presentation imported', `Loaded "${loaded.title}" (${loaded.slides.length} slides).`, 'success');
          return;
        }

        if (lower.endsWith('.pptx')) {
          if (file.size > 12 * 1024 * 1024) {
            notify('File too large', 'Imported .pptx files must be 12 MB or smaller.', 'warning');
            return;
          }
          const buf = await file.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = '';
          const chunkSize = 0x8000;
          for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
          }
          const contentBase64 = btoa(binary);
          const resp = await apiJson<{ deck: SlideDeckDocument }>('/api/slides/import', {
            method: 'POST',
            body: JSON.stringify({
              fileName: file.name,
              contentBase64,
              restyleWithAi: false,
              provider: selectedProvider,
              model: selectedModel,
            }),
          });
          if (resp?.deck) {
            const loaded = sanitizeSlideDeck(resp.deck, file.name);
            setActiveSlideDeck(loaded);
            setSlideDeckSourceMsgId(null);
            selectTab('slides');
            await refreshSlideVault();
            notify('PowerPoint imported', `Imported "${loaded.title}" (${loaded.slides.length} slides).`, 'success');
          }
          return;
        }

        const rawText = await file.text();
        const resp = await apiJson<{ deck: SlideDeckDocument }>('/api/slides/import', {
          method: 'POST',
          body: JSON.stringify({
            fileName: file.name,
            rawText,
            restyleWithAi: true,
            provider: selectedProvider,
            model: selectedModel,
          }),
        });
        if (resp?.deck) {
          const loaded = sanitizeSlideDeck(resp.deck, file.name);
          setActiveSlideDeck(loaded);
          setSlideDeckSourceMsgId(null);
          selectTab('slides');
          await refreshSlideVault();
          notify('Presentation imported', `Built "${loaded.title}" (${loaded.slides.length} slides).`, 'success');
        }
      } catch (err) {
        notify(
          'Import failed',
          err instanceof Error ? err.message : 'Unable to import presentation file.',
          'error'
        );
      }
    },
    [notify, refreshSlideVault, selectTab, selectedModel, selectedProvider]
  );

  const loadSessionMessages = useCallback(
    async (sessionId: number) => {
      try {
        const data = await apiJson<{ messages: ChatMessageRecord[] }>(
          `/api/sessions/${sessionId}/messages`
        );
        setMessages(data.messages);
      } catch (err) {
        notify(
          'Unable to load thread',
          err instanceof Error ? err.message : 'Could not fetch conversation history.',
          'error'
        );
      }
    },
    [notify]
  );

  const handleSelectSession = (session: ChatSessionRecord) => {
    setActiveSessionId(session.id);
    setSelectedProvider(session.provider);
    setSelectedModel(session.model);
    setSearchAlgorithm(session.searchAlgorithm);
    setAlpha(session.alpha);
    void loadSessionMessages(session.id);
  };

  const handleCreateSession = () => {
    setActiveSessionId(null);
    setMessages([]);
    setStreamingStatus(null);
    setStreamingText('');
    setStreamingCitations([]);
    setStreamingAccuracy(null);
    setStreamingJudgeVerdict(null);
    setStreamingScrapedPages([]);
    setMemoryBadge(null);
  };

  const handleRenameSession = useCallback(
    async (sessionId: number, newTitle: string) => {
      const trimmed = newTitle.trim().slice(0, 140);
      if (!trimmed) return;
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? { ...s, title: trimmed } : s)));
      try {
        const data = await apiJson<{ session: ChatSessionRecord }>(`/api/sessions/${sessionId}`, {
          method: 'PATCH',
          body: JSON.stringify({ title: trimmed }),
        });
        setSessions((prev) => prev.map((s) => (s.id === sessionId ? data.session : s)));
      } catch {
        notify('Unable to rename thread', 'Try again in a moment.', 'error');
      }
    },
    [notify]
  );

  const handleTogglePin = async (session: ChatSessionRecord) => {
    try {
      const data = await apiJson<{ session: ChatSessionRecord }>(`/api/sessions/${session.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ pinned: !session.pinned }),
      });
      setSessions((prev) =>
        prev
          .map((s) => (s.id === session.id ? data.session : s))
          .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt))
      );
    } catch {
      notify('Unable to pin thread', 'Try again in a moment.', 'error');
    }
  };

  const handleDeleteSession = async (sessionId: number) => {
    try {
      await apiJson(`/api/sessions/${sessionId}`, { method: 'DELETE' });
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        setActiveSessionId(null);
        setMessages([]);
      }
    } catch {
      notify('Unable to delete thread', 'Try again in a moment.', 'error');
    }
  };

  const handleSendPrompt = async (
    prompt: string,
    quotedText?: string,
    mediaRequest?: MediaGenerationRequest,
    attachedImages?: AttachedImageInput[],
    historyOverride?: ChatMessageRecord[]
  ) => {
    // Only require a configured AI provider key when RAG (AI generation) is ON.
    // When RAG is OFF, Lumina queries your local PostgreSQL database directly with zero AI.
    let activeProv = providers.find((p) => p.id === selectedProvider);
    if (useRag && activeProv && activeProv.id !== 'local' && !activeProv.configured) {
      const fresh = await refreshProviders();
      const freshProv = fresh?.find((p) => p.id === selectedProvider);
      if (freshProv) activeProv = freshProv;
    }
    if (useRag && activeProv && activeProv.id !== 'local' && !activeProv.configured) {
      notify(
        `${activeProv.name} API key required`,
        `Add your ${activeProv.name} key or switch provider in Settings → AI & Retrieval, or turn RAG OFF for pure local database search.`,
        'warning',
        { label: 'Open Settings', onClick: openSettings, autoOpen: true }
      );
      return;
    }

    const optimisticUserMsg: ChatMessageRecord = {
      id: Date.now(),
      sessionId: activeSessionId ?? 0,
      role: 'user',
      content: prompt,
      quotedText: quotedText || undefined,
      provider: selectedProvider,
      model: selectedModel,
      searchAlgorithm,
      tokenCount: 0,
      latencyMs: 0,
      citations: [],
      createdAt: new Date().toISOString(),
    };

    const baseMessages = historyOverride ?? messages;
    setMessages([...baseMessages, optimisticUserMsg]);
    setIsStreaming(true);
    setStreamingStatus('Thinking…');
    setStreamingText('');
    setStreamingCitations([]);
    setStreamingAccuracy(null);
    setStreamingJudgeVerdict(null);
    setStreamingScrapedPages([]);
    setStreamingMedia([]);
    setStreamingSlideDeck(null);
    setMemoryBadge(null);

    const controller = new AbortController();
    abortRef.current = controller;

    let resolvedSessionId: number | null = activeSessionId;
    let accText = '';
    let accCitations: ChatCitation[] = [];
    let accAccuracy: AlgorithmAccuracySummary | null = null;
    let accJudge: JudgeVerdict | null = null;
    let accScraped: ScrapedPageMeta[] = [];
    const accMedia: GeneratedMediaItem[] = [];
    let accSlideDeck: SlideDeckDocument | null = null;
    let accTokens = 0;
    let accLatency = 0;
    const clientHistory = baseMessages.slice(-15).map((m) => ({
      role: m.role,
      content: m.content,
      generatedMedia: m.generatedMedia?.map((gm) => ({
        ...gm,
        motionScript: undefined,
      })),
    }));

    try {
      await streamChatMessage(
        {
          sessionId: activeSessionId,
          prompt,
          history: clientHistory,
          quotedText: quotedText || undefined,
          mediaRequest,
          attachedImages: attachedImages && attachedImages.length > 0 ? attachedImages : undefined,
          provider: selectedProvider,
          model: selectedModel,
          searchAlgorithm,
          alpha,
          useRag,
          topK: resultCount,
          judgeMode,
          localBaseUrl: localConfig.endpointUrl,
          activeSlideDeck: activeSlideDeck ?? undefined,
          activeSlideIndex,
        },
        {
          onSession: (sid) => {
            resolvedSessionId = sid;
            if (sid != null) setActiveSessionId(sid);
          },
          onSessionTitle: (sid, title) => {
            setSessions((prev) => prev.map((s) => (s.id === sid ? { ...s, title } : s)));
          },
          onCitations: (cits, _latency, _alg, acc) => {
            accCitations = cits;
            setStreamingCitations(cits);
            if (acc) {
              accAccuracy = acc;
              setStreamingAccuracy(acc);
            }
          },
          onStatus: (label) => {
            setStreamingStatus(label);
          },
          onScraped: (pages) => {
            accScraped = pages;
            setStreamingScrapedPages(pages);
          },
          onMedia: (item) => {
            accMedia.push(item);
            setStreamingMedia((prev) => [...prev, item]);
          },
          onSlideDeck: (deck) => {
            accSlideDeck = deck;
            setStreamingSlideDeck(deck);
            setActiveSlideDeck(deck);
            setActiveSlideIndex(0);
            void refreshSlideVault();
            void syncDeckToWorkspace(deck).catch(() => {
              // Non-fatal workspace mirror fallback
            });
          },
          onDelta: (delta) => {
            accText += delta;
            setStreamingText((prev) => prev + delta);
          },
          onJudge: (verdict) => {
            accJudge = verdict;
            setStreamingJudgeVerdict(verdict);
          },
          onMemory: (ev) => {
            setMemoryBadge(ev);
          },
          onUsage: (usage) => {
            accTokens = usage.totalTokens ?? 0;
          },
          onDone: (meta) => {
            accLatency = meta.latencyMs ?? 0;
          },
          onError: (msg) => {
            if (/API key|not configured|401|unauthorized|invalid.*key/i.test(msg)) {
              notify('Model needs configuration', msg, 'warning', {
                label: 'Open Settings',
                onClick: openSettings,
                autoOpen: true,
              });
            } else if (/postgres|database|pgvector|migration|ECONNREFUSED/i.test(msg)) {
              notify('Database connection issue', msg, 'error', {
                label: 'Open Database Settings',
                onClick: openDatabaseSettings,
              });
            } else {
              notify('Provider response error', msg, 'error', {
                label: 'Open Settings',
                onClick: openSettings,
              });
            }
          },
        },
        controller.signal
      );

      if (resolvedSessionId != null) {
        const sessionsResp = await apiJson<{
          sessions: ChatSessionRecord[];
          activeDatabase?: string | null;
        }>('/api/sessions');
        setSessions(sessionsResp.sessions);
        if (sessionsResp.activeDatabase !== undefined) {
          activeDbRef.current = sessionsResp.activeDatabase;
          setActiveDatabaseName(sessionsResp.activeDatabase);
        }
        await loadSessionMessages(resolvedSessionId);
      } else if (
        accText.trim() ||
        accCitations.length > 0 ||
        accScraped.length > 0 ||
        accMedia.length > 0 ||
        accSlideDeck
      ) {
        const localAssistantMsg: ChatMessageRecord = {
          id: Date.now() + 1,
          sessionId: 0,
          role: 'assistant',
          content: accText,
          provider: selectedProvider,
          model: selectedModel,
          searchAlgorithm,
          tokenCount: accTokens,
          latencyMs: accLatency,
          citations: accCitations,
          accuracySummary: accAccuracy,
          judgeVerdict: accJudge,
          scrapedPages: accScraped.length > 0 ? accScraped : undefined,
          generatedMedia: accMedia.length > 0 ? accMedia : undefined,
          slideDeck: accSlideDeck ?? undefined,
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, localAssistantMsg]);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const errMsg = err instanceof Error ? err.message : 'Unable to stream AI response.';
        const isDbErr = /postgres|database|pgvector|migration|ECONNREFUSED/i.test(errMsg);
        notify('Generation interrupted', errMsg, 'error', {
          label: isDbErr ? 'Open Database Settings' : 'Open Settings',
          onClick: isDbErr ? openDatabaseSettings : openSettings,
        });
      }
    } finally {
      setIsStreaming(false);
      setStreamingStatus(null);
      setStreamingText('');
      setStreamingCitations([]);
      setStreamingAccuracy(null);
      setStreamingJudgeVerdict(null);
      setStreamingScrapedPages([]);
      setStreamingMedia([]);
      setStreamingSlideDeck(null);
      abortRef.current = null;
    }
  };

  const handleScrapedPageSaved = useCallback(
    (messageId: number | undefined, url: string, paperId: number) => {
      if (messageId) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId && m.scrapedPages?.length
              ? {
                  ...m,
                  scrapedPages: m.scrapedPages.map((p) =>
                    p.url === url || p.finalUrl === url ? { ...p, savedPaperId: paperId } : p
                  ),
                }
              : m
          )
        );
      }
      void loadBootstrap();
    },
    [loadBootstrap]
  );

  const handleSaveMessageJudgeVerdict = async (messageId: number, verdict: JudgeVerdict) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, judgeVerdict: verdict } : m))
    );
    try {
      await apiJson(`/api/chat/messages/${messageId}/judge`, {
        method: 'POST',
        body: JSON.stringify({ verdict }),
      });
    } catch {
      // Verdict remains in local view even if transient save fails
    }
  };

  const handleStopStreaming = () => {
    abortRef.current?.abort();
  };

  const truncateMessagesFromIndex = async (startIdx: number) => {
    const kept = messages.slice(0, startIdx);
    const targetMsg = messages[startIdx];
    if (activeSessionId && activeSessionId > 0 && targetMsg && targetMsg.id > 0) {
      await apiJson(`/api/sessions/${activeSessionId}/messages-from/${targetMsg.id}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
    return kept;
  };

  const handleEditMessage = async (messageId: number, newPrompt: string, quotedText?: string) => {
    if (isStreaming) return;
    const idx = messages.findIndex((m) => m.id === messageId);
    if (idx < 0) return;
    const kept = await truncateMessagesFromIndex(idx);
    void handleSendPrompt(newPrompt, quotedText, undefined, undefined, kept);
  };

  const handleRegenerateMessage = async (
    assistantMessageId: number,
    prompt: string,
    quotedText?: string
  ) => {
    if (isStreaming) return;
    const idx = messages.findIndex((m) => m.id === assistantMessageId);
    if (idx < 0) return;
    const startIdx = idx > 0 && messages[idx - 1].role === 'user' ? idx - 1 : idx;
    const kept = await truncateMessagesFromIndex(startIdx);
    void handleSendPrompt(prompt, quotedText, undefined, undefined, kept);
  };

  // Dedicated VS Code-style Ctrl+Shift+P / Cmd+Shift+P listener (commands & settings with `>` prefix).
  useEffect(() => {
    const onShiftP = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        e.stopPropagation();
        setCommandPaletteMode('commands');
        setCommandPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onShiftP, true);
    return () => window.removeEventListener('keydown', onShiftP, true);
  }, []);

  useGlobalShortcuts({
    openCommandPalette: () => {
      setCommandPaletteMode('data');
      setCommandPaletteOpen(true);
    },
    openSettings: () => setShowSettings((prev) => {
      if (!prev) setSettingsInitialSection('ai');
      return !prev;
    }),
    openShortcuts: openShortcutsSettings,
    newThread: () => {
      setShowSettings(false);
      selectTab('chat');
      handleCreateSession();
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('lumina:focus-composer')), 0);
    },
    focusComposer: () => {
      setShowSettings(false);
      selectTab('chat');
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('lumina:focus-composer')), 0);
    },
    toggleLeftSidebar,
    toggleRightSidebar: () => {
      if (!developMode) return;
      selectTab('chat');
      setShowRightSidebar((v) => !v);
    },
    switchTabChat: () => {
      setShowSettings(false);
      selectTab('chat');
    },
    switchTabLibrary: () => {
      setShowSettings(false);
      selectTab('library');
    },
    switchTabDatabase: () => {
      setShowSettings(false);
      selectTab('database');
    },
    switchTabSearch: () => {
      if (!developMode) return;
      setShowSettings(false);
      selectTab('search');
    },
    switchTabDraw: () => {
      setShowSettings(false);
      selectTab('draw');
    },
    switchTabStudio3d: () => {
      setShowSettings(false);
      selectTab('studio3d');
    },
    switchTabSlides: () => {
      setShowSettings(false);
      setSlideOverlayOpen(false);
      selectTab('slides');
    },
    cycleTheme: () => {
      const next = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system';
      setTheme(next);
      notify('Theme updated', `Switched to ${next} theme`, 'info');
    },
    toggleVoiceInput: () => {
      setShowSettings(false);
      selectTab('chat');
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('lumina:toggle-voice')), 0);
    },
    stopGeneration: () => {
      if (isStreaming) handleStopStreaming();
    },
    toggleRag: () => {
      if (!developMode) return;
      const next = !useRag;
      handleToggleRag(next);
      notify('RAG Mode', next ? 'RAG ON (AI synthesis)' : 'RAG OFF (pure local DB search)', 'info');
    },
    toggleDevelopMode: () => {
      const next = !developMode;
      handleToggleDevelopMode(next);
      notify('Develop Mode', next ? 'Develop Mode enabled' : 'Clean Smart Mode enabled', 'info');
    },
    toggleZenMode,
  });

  const handleOpenPaperPdf = (arxivId: string, pageNumber?: number) => {
    setActiveLibraryPaperId(arxivId);
    setPendingPdfArxivId(arxivId);
    setPendingPdfPageNumber(pageNumber && pageNumber > 0 ? Math.round(pageNumber) : null);
    selectTab('library');
  };

  const handleOpenLibraryBrowse = useCallback(() => {
    setPendingLibrarySubTab('arxiv');
    selectTab('library');
  }, [selectTab]);

  const handleSendPaperToCanvas = useCallback(
    (paper: PaperCanvasCardPayload) => {
      setPendingPaperCardImport({ paper, id: Date.now() });
      selectTab('draw');
    },
    [selectTab]
  );

  const handleSendElementsToCanvas = useCallback(
    (elements: import('./lumina-draw/types/draw').DrawElement[], label: string) => {
      setPendingElementsImport({ elements, label, id: Date.now() });
      selectTab('draw');
    },
    [selectTab]
  );

  const handleSend3DImageToDraw = useCallback(
    (blob: Blob, label: string) => {
      setPendingImageImport({ blob, label, id: Date.now() });
      selectTab('draw');
    },
    [selectTab]
  );

  const handleSend3DToChat = useCallback(
    (payload: {
      label: string;
      content: string;
      promptHint: string;
      imageDataUrl?: string;
      imageName?: string;
    }) => {
      selectTab('chat');
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('lumina:attach-diagram', { detail: payload }));
      }, 60);
    },
    [selectTab]
  );

  const handleSend3DImageToSlide = useCallback(
    (imageDataUrl: string, label: string) => {
      const cleanLabel = label.trim() || '3D Studio Visual';
      const now = new Date().toISOString();
      const baseDeck = activeSlideDeck ?? createStarterSlideDeck(cleanLabel, 'nordic-frost');
      const targetIdx = Math.max(0, Math.min(baseDeck.slides.length - 1, activeSlideIndex));
      const nextSlides = baseDeck.slides.map((slide, idx) => {
        if (idx !== targetIdx) return slide;
        const supportsSplit =
          slide.layout === 'title' ||
          slide.layout === 'visual' ||
          slide.layout === 'bullets' ||
          slide.layout === 'closing';
        return {
          ...slide,
          layout: supportsSplit ? slide.layout : ('visual' as const),
          image: {
            url: imageDataUrl,
            alt: cleanLabel,
            position: slide.image?.position ?? ('right' as const),
            fit: 'contain' as const,
            focalX: 50,
            focalY: 50,
            radius: slide.image?.radius ?? ('md' as const),
          },
        };
      });
      setActiveSlideDeck({
        ...baseDeck,
        slides: nextSlides,
        updatedAt: now,
      });
      selectTab('slides');
      notify('Placed on Slide', `Added "${cleanLabel}" 3D render to Slide ${targetIdx + 1}.`, 'success');
    },
    [activeSlideDeck, activeSlideIndex, notify, selectTab]
  );

  const paletteVaultFiles = useMemo<PaletteVaultFileItem[]>(() => {
    return (vault.vaultTree?.files ?? []).map((f) => ({
      path: f.relativePath,
      name: f.displayName || f.name,
      folder: f.folder,
    }));
  }, [vault.vaultTree]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;

  const tabTitles: Record<WorkspaceTab, string> = {
    chat: activeSession?.title ?? 'Chat',
    search: 'Search Lab',
    library: 'Library',
    database: 'Database Explorer',
    draw: 'Whiteboard',
    studio3d: '3D Logo Studio',
    slides: 'Slides & PDF Studio',
  };

  const handlePickVaultDirectory = useCallback(() => {
    void vault.pickVaultFolder(vault.vaultTree?.vaultRoot).then((picked) => {
      if (!picked) return;
      void flushPendingVaultEdit()
        .then(() => vault.switchVaultRoot(picked, true))
        .then((tree) => {
          if (tree) notify('Vault directory switched', tree.displayRoot, 'info');
        });
    });
  }, [flushPendingVaultEdit, notify, vault]);

  // Island window shell: unified atmospheric gradient canvas behind
  // Titlebar, Activity bars, and Statusbar, with floating rounded
  // islands separated by 8px smooth-resize gaps.
  return (
    <div className="lumina-shell h-screen w-screen overflow-hidden flex flex-col text-[#181B20] dark:text-[#ECEFF4]">
      {!zenMode && (
        <Titlebar
          title={tabTitles[activeTab]}
          sidebarOpen={showLeftSidebar}
          onToggleSidebar={toggleLeftSidebar}
          vaultTree={vault.vaultTree}
          onSwitchVaultRoot={(dir) => {
            void flushPendingVaultEdit()
              .then(() => vault.switchVaultRoot(dir))
              .then((tree) => {
                if (tree) notify('Vault directory switched', tree.displayRoot, 'info');
              });
          }}
          onOpenChangeVaultDir={handlePickVaultDirectory}
          onOpenVaultFile={handleOpenVaultFileFromUi}
          onOpenCommandPalette={() => {
            setCommandPaletteMode('data');
            setCommandPaletteOpen(true);
          }}
        />
      )}

      <div className={`flex-1 min-h-0 flex ${zenMode ? 'px-0 pb-0' : 'pl-1 pr-2 pb-0.5'}`}>
        {!zenMode && (
          <Activitybar
            activeTab={activeTab}
            onSelectTab={selectTab}
            onOpenSettings={openSettings}
            onToggleZenMode={toggleZenMode}
            developMode={developMode}
          />
        )}

        {!zenMode && showLeftSidebar && (
          <>
            <Sidebar
              activeTab={activeTab}
              onSelectTab={selectTab}
              sessions={sessions}
              activeSessionId={activeSessionId}
              width={leftResize.width}
              isDragging={leftResize.isDragging}
              onSelectSession={handleSelectSession}
              onCreateSession={handleCreateSession}
              onRenameSession={handleRenameSession}
              onTogglePinSession={handleTogglePin}
              onDeleteSession={handleDeleteSession}
              libraryPapers={libraryPapers}
              activeLibraryPaperId={activeLibraryPaperId}
              onOpenLibraryPdf={handleOpenPaperPdf}
              onOpenLibraryBrowse={handleOpenLibraryBrowse}
              vaultTree={vault.vaultTree}
              activeVaultFile={vault.activeFile}
              onOpenVaultFile={handleOpenVaultFileFromUi}
              onCreateVaultDrawing={handleCreateVaultDrawingFromUi}
              onCreateVaultFolder={(folderPath) => {
                void vault.createFolder(folderPath).then((rel) => {
                  if (rel) notify('Folder created', rel, 'info');
                });
              }}
              onRenameVaultEntry={(fromPath, newName) => {
                void vault.renameEntry(fromPath, newName);
              }}
              onMoveVaultEntryDirect={(fromPath, targetFolder) => {
                void vault
                  .moveEntry({ fromPath, targetFolder, mode: 'move' })
                  .then((res) => {
                    if (res) {
                      notify(
                        res.isDirectory ? 'Folder moved' : 'Canvas moved',
                        targetFolder ? `Moved into ${targetFolder}` : 'Moved to vault root',
                        'info'
                      );
                    }
                  });
              }}
              onRequestMoveVaultFile={(file) => setVaultDialog({ open: true, mode: 'move', file })}
              onDeleteVaultEntry={(relativePath) => {
                void vault.deleteEntry(relativePath).then((ok) => {
                  if (ok) notify('Removed from vault', relativePath, 'info');
                });
              }}
              onImportExcalidrawFile={(fileName, rawContent, folder) => {
                void handleImportExcalidrawFromUi(fileName, rawContent, folder).then(() => {
                  notify('Excalidraw imported', `${fileName} saved to vault`, 'info');
                });
              }}
              active3DVaultFile={vault.active3DFile}
              onOpenVault3DFile={handleOpenVault3DFileFromUi}
              onCreateVault3DScene={() => void handleCreateVault3DSceneFromUi()}
              onDuplicateVault3DFile={(file) => {
                void vault
                  .moveEntry({
                    fromPath: file.relativePath,
                    targetFolder: file.folder || '3D Studio',
                    mode: 'copy',
                  })
                  .then((res) => {
                    if (res) notify('3D project duplicated', file.displayName, 'info');
                  });
              }}
              onImport3DFile={(fileName, rawContent) => {
                void handleImport3DFileFromUi(fileName, rawContent);
              }}
              slideVaultDecks={slideVaultDecks}
              activeSlideDeckId={activeSlideDeck?.id ?? null}
              onOpenSlideDeckFromSidebar={(deckId) => void handleOpenSlideDeckFromSidebar(deckId)}
              onCreateNewSlideDeck={() => void handleCreateNewSlideDeck()}
              onRenameSlideDeck={(deckId, newTitle) => void handleRenameSlideDeck(deckId, newTitle)}
              onDuplicateSlideDeck={(deckId) => void handleDuplicateSlideDeck(deckId)}
              onDeleteSlideDeck={(deckId) => void handleDeleteSlideDeck(deckId)}
              onImportSlideFile={(file) => void handleImportSlideFileFromSidebar(file)}
            />
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize history sidebar"
              title="Drag to resize · Double-click to reset"
              className="island-resizer"
              {...leftResize.handleProps}
            />
          </>
        )}

        <main className="relative flex-1 min-w-0 min-h-0 flex overflow-hidden">
          <div className={activeTab === 'chat' ? 'flex-1 min-w-0 min-h-0 flex overflow-hidden' : 'hidden'}>
            <ChatWorkspace
              session={activeSession}
              messages={messages}
              streamingStatus={streamingStatus}
              streamingText={streamingText}
              streamingCitations={streamingCitations}
              streamingAccuracy={streamingAccuracy}
              streamingJudgeVerdict={streamingJudgeVerdict}
              streamingScrapedPages={streamingScrapedPages}
              streamingMedia={streamingMedia}
              streamingSlideDeck={streamingSlideDeck}
              memoryBadge={memoryBadge}
              isStreaming={isStreaming}
              selectedProvider={selectedProvider}
              selectedModel={selectedModel}
              searchAlgorithm={searchAlgorithm}
              alpha={alpha}
              useRag={useRag}
              developMode={developMode}
              resultCount={resultCount}
              judgeMode={judgeMode}
              onChangeAlgorithm={handleChangeAlgorithm}
              onChangeAlpha={handleChangeAlpha}
              onToggleRag={handleToggleRag}
              onChangeResultCount={handleChangeResultCount}
              onChangeJudgeMode={handleChangeJudgeMode}
              onSaveMessageJudge={handleSaveMessageJudgeVerdict}
              onOpenSettings={openSettings}
              onSendPrompt={handleSendPrompt}
              onEditMessage={handleEditMessage}
              onRegenerateMessage={handleRegenerateMessage}
              onStopStreaming={handleStopStreaming}
              onOpenCitationPaper={handleOpenPaperPdf}
              onOpenSlideStudio={(deck, messageId) => {
                setActiveSlideDeck(deck);
                setActiveSlideIndex(0);
                setSlideDeckSourceMsgId(messageId ?? null);
                setSlideOverlayOpen(true);
                void refreshSlideVault();
                void syncDeckToWorkspace(deck).catch(() => {
                  // Non-fatal workspace mirror fallback
                });
              }}
              onScrapedPageSaved={handleScrapedPageSaved}
              onNotify={notify}
              showAnalytics={showRightSidebar}
              onShowAnalyticsChange={setShowRightSidebar}
              vaultFiles={vault.vaultTree?.files ?? []}
              slideVaultDecks={slideVaultDecks}
              onSelectMentionDeck={(deckId) => {
                void apiJson<{ deck: SlideDeckDocument }>(
                  `/api/slides/vault/${encodeURIComponent(deckId)}`
                )
                  .then((resp) => {
                    if (resp?.deck) {
                      setActiveSlideDeck(sanitizeSlideDeck(resp.deck, resp.deck.title));
                      setActiveSlideIndex(0);
                    }
                  })
                  .catch(() => {
                    // Non-fatal
                  });
              }}
              libraryPapers={libraryPapers}
            />
          </div>

          {visitedTabs.has('search') && (
            <div
              className={
                activeTab === 'search'
                  ? 'lumina-island flex-1 min-w-0 h-full flex overflow-hidden'
                  : 'hidden'
              }
            >
              <HybridSearchLab
                activeDatabaseName={activeDatabaseName}
                refreshToken={dbGeneration}
                onOpenPaperPdf={handleOpenPaperPdf}
                onCorpusChanged={() => void loadBootstrap()}
                onOpenSettings={openDatabaseSettings}
                onNotify={notify}
              />
            </div>
          )}

          {visitedTabs.has('library') && (
            <div
              className={
                activeTab === 'library'
                  ? 'lumina-island flex-1 min-w-0 h-full flex overflow-hidden'
                  : 'hidden'
              }
            >
              <ArxivLibrary
                faculties={faculties}
                activeDatabaseName={activeDatabaseName}
                refreshToken={dbGeneration}
                initialPdfArxivId={pendingPdfArxivId}
                initialPdfPageNumber={pendingPdfPageNumber}
                initialSubTab={pendingLibrarySubTab}
                onClearInitialPdf={clearPendingPdf}
                onClearInitialSubTab={clearPendingLibrarySubTab}
                onCorpusChanged={() => {
                  void loadBootstrap();
                  void loadLibraryPapers();
                }}
                onOpenSettings={openDatabaseSettings}
                onSendPaperToCanvas={handleSendPaperToCanvas}
                onSendElementsToCanvas={handleSendElementsToCanvas}
                onNotify={notify}
              />
            </div>
          )}

          {visitedTabs.has('database') && (
            <div
              className={
                activeTab === 'database'
                  ? 'lumina-island flex-1 min-w-0 h-full flex overflow-hidden'
                  : 'hidden'
              }
            >
              <DatabaseExplorer
                activeDatabaseName={activeDatabaseName}
                refreshToken={dbGeneration}
                onCorpusChanged={() => void loadBootstrap()}
                onOpenSettings={openDatabaseSettings}
                onNotify={notify}
              />
            </div>
          )}

          {visitedTabs.has('draw') && (
            <div
              className={
                activeTab === 'draw'
                  ? zenMode
                    ? 'flex-1 min-w-0 h-full flex overflow-hidden'
                    : 'lumina-island flex-1 min-w-0 h-full flex overflow-hidden'
                  : 'hidden'
              }
            >
              <LuminaDrawWorkspace
                isActive={
                  activeTab === 'draw' &&
                  !showSettings &&
                  !showErrorModal &&
                  !vaultDialog.open &&
                  !commandPaletteOpen
                }
                zenMode={zenMode}
                onToggleZenMode={toggleZenMode}
                pendingMermaidImport={pendingMermaidImport}
                onClearPendingMermaid={clearPendingMermaid}
                pendingPaperCardImport={pendingPaperCardImport}
                onClearPendingPaperCard={clearPendingPaperCard}
                pendingElementsImport={pendingElementsImport}
                onClearPendingElementsImport={clearPendingElementsImport}
                pendingImageImport={pendingImageImport}
                onClearPendingImageImport={clearPendingImageImport}
                onOpenPaperPdf={handleOpenPaperPdf}
                vaultTree={vault.vaultTree}
                activeVaultFile={vault.activeFile}
                vaultSaveStatus={vault.saveStatus}
                loadedVaultScene={vault.loadedScene}
                onMarkVaultDirty={vault.markDirty}
                onOpenVaultFile={handleOpenVaultFileFromUi}
                onSaveToVault={handleSaveCanvasToVault}
                flushVaultSaveRef={flushVaultSaveRef}
                onCreateVaultDrawing={(options) => handleCreateVaultDrawingFromUi(options)}
                onCreateVaultFolder={async (folderPath) => {
                  const rel = await vault.createFolder(folderPath);
                  if (rel) notify('Project created', rel, 'info');
                  return rel;
                }}
                onRenameActiveVaultFile={(newName) => {
                  if (vault.activeFile) {
                    void vault.renameEntry(vault.activeFile.relativePath, newName);
                  }
                }}
                onRenameVaultFile={(fromPath, newName) => {
                  void vault.renameEntry(fromPath, newName);
                }}
                onDuplicateVaultFile={(file) => {
                  void vault
                    .moveEntry({
                      fromPath: file.relativePath,
                      targetFolder: file.folder,
                      mode: 'copy',
                    })
                    .then((res) => {
                      if (res) notify('Drawing duplicated', file.displayName, 'info');
                    });
                }}
                onMoveVaultFileToFolder={(file, targetFolder) => {
                  void vault
                    .moveEntry({
                      fromPath: file.relativePath,
                      targetFolder,
                      mode: 'move',
                    })
                    .then((res) => {
                      if (res) {
                        notify(
                          'Drawing moved',
                          targetFolder ? `Moved to ${targetFolder}` : 'Moved to General',
                          'info'
                        );
                      }
                    });
                }}
                onMoveVaultFolder={(fromFolderPath, targetFolder) => {
                  void vault
                    .moveEntry({
                      fromPath: fromFolderPath,
                      targetFolder,
                      mode: 'move',
                    })
                    .then((res) => {
                      if (res) {
                        notify(
                          'Project moved',
                          targetFolder ? `Nested inside ${targetFolder}` : 'Moved to top level',
                          'info'
                        );
                      }
                    });
                }}
                onDeleteVaultFile={(relativePath) => {
                  void vault.deleteEntry(relativePath).then((ok) => {
                    if (ok) notify('Removed', relativePath, 'info');
                  });
                }}
                onBulkDeleteVaultEntries={async (paths) => {
                  const count = await vault.bulkDeleteEntries(paths);
                  if (count > 0) {
                    notify(
                      'Drawings deleted',
                      `Removed ${count} ${count === 1 ? 'drawing' : 'drawings'}`,
                      'info'
                    );
                  }
                  return count;
                }}
                onBulkMoveVaultEntries={async (paths, targetFolder, mode = 'move') => {
                  const count = await vault.bulkMoveEntries({
                    paths,
                    targetFolder,
                    mode,
                  });
                  if (count > 0) {
                    notify(
                      mode === 'copy' ? 'Drawings duplicated' : 'Drawings moved',
                      mode === 'copy'
                        ? `Created ${count} ${count === 1 ? 'copy' : 'copies'}`
                        : `Moved ${count} ${count === 1 ? 'drawing' : 'drawings'} to ${targetFolder || 'General'}`,
                      'info'
                    );
                  }
                  return count;
                }}
                onRequestMoveVaultFile={(file) => setVaultDialog({ open: true, mode: 'move', file })}
                onSwitchVaultRoot={(dir) => {
                  void flushPendingVaultEdit()
                    .then(() => vault.switchVaultRoot(dir))
                    .then((tree) => {
                      if (tree) notify('Vault directory changed', tree.displayRoot, 'info');
                    });
                }}
                onOpenChangeVaultDir={handlePickVaultDirectory}
                onImportExcalidrawToVault={handleImportExcalidrawFromUi}
                onSendToChat={({ boardName, summary, promptHint }) => {
                  setShowSettings(false);
                  selectTab('chat');
                  window.setTimeout(() => {
                    window.dispatchEvent(
                      new CustomEvent('lumina:attach-diagram', {
                        detail: {
                          label: `Lumina Canvas: ${boardName}`,
                          content: summary,
                          promptHint: promptHint ?? 'Explain or review this diagram:',
                        },
                      })
                    );
                  }, 30);
                }}
                onNotify={notify}
              />
            </div>
          )}

          {visitedTabs.has('studio3d') && (
            <div
              className={
                activeTab === 'studio3d'
                  ? zenMode
                    ? 'flex-1 min-w-0 h-full flex overflow-hidden'
                    : 'lumina-island flex-1 min-w-0 h-full flex overflow-hidden'
                  : 'hidden'
              }
            >
              <Suspense
                fallback={
                  <div className="flex-1 flex items-center justify-center bg-[#F4F6FA] dark:bg-[#131620] text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Loading 3D Canvas…
                  </div>
                }
              >
                <Lumina3DWorkspace
                  isActive={
                    activeTab === 'studio3d' &&
                    !showSettings &&
                    !showErrorModal &&
                    !vaultDialog.open &&
                    !commandPaletteOpen
                  }
                  activeVaultFile={vault.active3DFile}
                  loadedVaultScene={vault.loaded3DScene}
                  vaultSaveStatus={vault.save3DStatus}
                  onMarkVaultDirty={vault.mark3DDirty}
                  onSaveToVault={handleSave3DToVault}
                  flushVaultSaveRef={flushVault3DSaveRef}
                  onCreateVault3DScene={(options) => handleCreateVault3DSceneFromUi(options)}
                  onRenameActiveVaultFile={(newName) => {
                    if (vault.active3DFile) {
                      void vault.renameEntry(vault.active3DFile.relativePath, newName);
                    }
                  }}
                  onSendToDraw={handleSend3DImageToDraw}
                  onSendToChat={handleSend3DToChat}
                  onSendToSlide={handleSend3DImageToSlide}
                  onNotify={notify}
                />
              </Suspense>
            </div>
          )}

          {visitedTabs.has('slides') && (
            <div
              className={
                activeTab === 'slides'
                  ? zenMode
                    ? 'flex-1 min-w-0 h-full flex overflow-hidden'
                    : 'lumina-island flex-1 min-w-0 h-full flex overflow-hidden'
                  : 'hidden'
              }
            >
              <Suspense
                fallback={
                  <div className="flex-1 flex items-center justify-center bg-[#F4F6FA] dark:bg-[#131620] text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Loading Slides Studio…
                  </div>
                }
              >
                <LuminaSlidesWorkspace
                  deck={activeSlideDeck}
                  onActiveSlideChange={setActiveSlideIndex}
                  onDeckChange={(updated) => {
                    setActiveSlideDeck(updated);
                    if (slideDeckSourceMsgId != null) {
                      setMessages((prev) =>
                        prev.map((m) => (m.id === slideDeckSourceMsgId ? { ...m, slideDeck: updated } : m))
                      );
                    }
                  }}
                  onVaultSaved={refreshSlideVault}
                  activeProvider={selectedProvider}
                  activeModel={selectedModel}
                  onOpen3DScene={(vaultPath) => {
                    void handleOpenVault3DFileFromUi({ relativePath: vaultPath });
                  }}
                  onOpenCanvasScene={(vaultPath) => {
                    void handleOpenVaultFileFromUi({ relativePath: vaultPath });
                  }}
                  onNotify={notify}
                />
              </Suspense>
            </div>
          )}
          {slideOverlayOpen && (
            <div
              className={`${
                slideOverlayFullscreen
                  ? 'fixed inset-0 z-[110]'
                  : 'absolute inset-2 z-[40] rounded-[14px] border border-white/10 shadow-2xl'
              } bg-[#0F131B] flex flex-col overflow-hidden`}
              role="dialog"
              aria-modal="true"
              aria-label="Lumina Slide & PDF Studio"
            >
              <Suspense
                fallback={
                  <div className="flex-1 flex items-center justify-center bg-[#F4F6FA] dark:bg-[#131620] text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Loading Slides Studio…
                  </div>
                }
              >
                <LuminaSlidesWorkspace
                  deck={activeSlideDeck}
                  onActiveSlideChange={setActiveSlideIndex}
                  onDeckChange={(updated) => {
                    setActiveSlideDeck(updated);
                    if (slideDeckSourceMsgId != null) {
                      setMessages((prev) =>
                        prev.map((m) => (m.id === slideDeckSourceMsgId ? { ...m, slideDeck: updated } : m))
                      );
                    }
                  }}
                  onVaultSaved={refreshSlideVault}
                  onClose={() => {
                    setSlideOverlayFullscreen(false);
                    setSlideOverlayOpen(false);
                  }}
                  isFullscreen={slideOverlayFullscreen}
                  onToggleFullscreen={() => setSlideOverlayFullscreen((v) => !v)}
                  activeProvider={selectedProvider}
                  activeModel={selectedModel}
                  onOpen3DScene={(vaultPath) => {
                    setSlideOverlayFullscreen(false);
                    setSlideOverlayOpen(false);
                    void handleOpenVault3DFileFromUi({ relativePath: vaultPath });
                  }}
                  onOpenCanvasScene={(vaultPath) => {
                    setSlideOverlayFullscreen(false);
                    setSlideOverlayOpen(false);
                    void handleOpenVaultFileFromUi({ relativePath: vaultPath });
                  }}
                  onNotify={notify}
                />
              </Suspense>
            </div>
          )}
        </main>
      </div>

      {statusNotice && (
        <div
          role="status"
          aria-live="polite"
          onClick={() => setStatusNotice(null)}
          title="Click to dismiss"
          className="fixed right-4 bottom-9 z-[160] max-w-[380px] px-3.5 py-2.5 rounded-[12px] bg-white/95 dark:bg-[#171C28]/95 backdrop-blur-md text-[12px] font-medium text-[#0F172A] dark:text-[#F1F5F9] shadow-[0_12px_32px_rgba(15,23,42,0.16)] dark:shadow-[0_14px_36px_rgba(0,0,0,0.48)] ring-1 ring-black/[0.08] dark:ring-white/[0.12] flex items-center gap-2.5 cursor-pointer transition-all"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
          <span className="leading-snug">{statusNotice}</span>
        </div>
      )}

      {!zenMode && (
        <Statusbar
          activeTab={activeTab}
          searchAlgorithm={searchAlgorithm}
          developMode={developMode}
          isStreaming={isStreaming}
          corpusPapersCount={corpusStats.papers}
          corpusChunksCount={corpusStats.chunks}
          providers={providers}
          selectedProvider={selectedProvider}
          selectedModel={selectedModel}
          useRag={useRag}
          onChangeProvider={handleChangeProvider}
          onChangeModel={handleChangeModel}
          onToggleRag={handleToggleRag}
          onOpenSettings={openSettings}
          activeDrawingName={
            activeTab === 'studio3d'
              ? (vault.active3DFile?.displayName ?? vault.active3DFile?.name ?? null)
              : (vault.activeFile?.displayName ?? vault.activeFile?.name ?? null)
          }
          vaultSaveStatus={activeTab === 'studio3d' ? vault.save3DStatus : vault.saveStatus}
          errors={globalErrors}
          statusNotice={statusNotice}
          onOpenErrorModal={toggleErrorMenu}
          onOpenLibrary={openLibraryTab}
        />
      )}

      <VaultMoveDialog
        dialog={vaultDialog}
        vaultRoot={vault.vaultTree?.vaultRoot ?? ''}
        vaultDisplayRoot={vault.vaultTree?.displayRoot ?? '~/Documents/Lumina Chatbot'}
        folders={vault.vaultTree?.folders ?? []}
        onClose={() => setVaultDialog({ open: false })}
        onBrowseDirs={vault.browseDirectories}
        onMoveFile={async (params) => {
          const res = await vault.moveEntry(params);
          if (!res) return false;
          notify(
            params.mode === 'copy' ? 'Drawing copied' : 'Drawing moved',
            res.newAbsPath,
            'info'
          );
          return true;
        }}
      />

      <GlobalCommandPalette
        open={commandPaletteOpen}
        initialMode={commandPaletteMode}
        onClose={() => setCommandPaletteOpen(false)}
        sessions={sessions}
        activeSessionId={activeSessionId}
        vaultFiles={paletteVaultFiles}
        activeTab={activeTab}
        developMode={developMode}
        zenMode={zenMode}
        onSelectTab={selectTab}
        onSelectSession={handleSelectSession}
        onNewThread={() => {
          selectTab('chat');
          handleCreateSession();
          window.setTimeout(() => window.dispatchEvent(new CustomEvent('lumina:focus-composer')), 0);
        }}
        onOpenVaultFile={(relativePath) => handleOpenVaultFileFromUi({ relativePath })}
        onNewVaultFile={() => handleCreateVaultDrawingFromUi('')}
        onOpenPaperPdf={handleOpenPaperPdf}
        onSendPaperToCanvas={handleSendPaperToCanvas}
        onToggleZenMode={toggleZenMode}
        onCycleTheme={() => {
          const next = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system';
          setTheme(next);
          notify('Theme updated', `Switched to ${next} theme`, 'info');
        }}
        onToggleLeftSidebar={toggleLeftSidebar}
        onToggleDevelopMode={() => {
          const next = !developMode;
          handleToggleDevelopMode(next);
          notify('Develop Mode', next ? 'Develop Mode enabled' : 'Clean Smart Mode enabled', 'info');
        }}
        onOpenSettings={(section) => {
          if (section === 'database' || section === 'migration') openDatabaseSettings();
          else if (section === 'shortcuts') openShortcutsSettings();
          else if (section === 'apps') {
            setSettingsInitialSection('apps');
            setShowSettings(true);
          } else if (section === 'localModels' || section === 'account' || section === 'updates' || section === 'ai') {
            setSettingsInitialSection(section);
            setShowSettings(true);
          } else openSettings();
        }}
      />

      <GlobalErrorModal
        open={showErrorModal}
        errors={globalErrors}
        onClose={closeErrorModal}
        onClearAll={clearAllErrors}
        onDismissOne={dismissOneError}
      />

      <SettingContainer
        open={showSettings}
        initialSection={settingsInitialSection}
        onClose={closeSettings}
        providers={providers}
        localModels={localModels}
        localConfig={localConfig}
        downloads={downloads}
        selectedProvider={selectedProvider}
        selectedModel={selectedModel}
        searchAlgorithm={searchAlgorithm}
        alpha={alpha}
        useRag={useRag}
        developMode={developMode}
        resultCount={resultCount}
        judgeMode={judgeMode}
        onChangeProvider={handleChangeProvider}
        onChangeModel={handleChangeModel}
        onChangeAlgorithm={handleChangeAlgorithm}
        onChangeAlpha={handleChangeAlpha}
        onToggleRag={handleToggleRag}
        onToggleDevelopMode={handleToggleDevelopMode}
        onChangeResultCount={handleChangeResultCount}
        onChangeJudgeMode={handleChangeJudgeMode}
        onRefreshProviders={refreshProviders}
        onProvidersUpdated={(next) => {
          if (next.length) setProviders(next);
        }}
        onSelectLocalModelForChat={(modelId) => {
          handleChangeProvider('local', modelId);
        }}
        onCorpusChanged={() => void loadBootstrap()}
        onNotify={notify}
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ShortcutsProvider>
        <UpdaterProvider>
          <LuminaWorkspace />
          <GlobalTooltipProvider />
        </UpdaterProvider>
      </ShortcutsProvider>
    </ThemeProvider>
  );
}
