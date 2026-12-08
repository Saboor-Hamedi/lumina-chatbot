import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ArxivLibraryIsland } from './components/ArxivLibraryIsland';
import { ChatWorkspaceIsland } from './components/ChatWorkspaceIsland';
import { HybridSearchLabIsland } from './components/HybridSearchLabIsland';
import { SettingsIsland } from './components/SettingsIsland';
import { SidebarIsland, type WorkspaceTab } from './components/SidebarIsland';
import { ToastHost, type ToastItem, type ToastVariant } from './components/ToastHost';
import { apiJson, streamChatMessage } from './lib/apiClient';
import type {
  AIProviderId,
  AlgorithmAccuracySummary,
  ChatCitation,
  ChatMessageRecord,
  ChatSessionRecord,
  JudgeMode,
  JudgeVerdict,
  LocalDownloadJob,
  LocalEngineConfig,
  LocalModelSpec,
  ProviderStatusInfo,
  SearchAlgorithm,
} from './types/lumina';

interface BootstrapPayload {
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

function LuminaWorkspace() {
  const { user, loading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('chat');

  const [providers, setProviders] = useState<ProviderStatusInfo[]>([]);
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

  // Chat model, provider, result count (1..10), and AI/Human Judge settings (configured in Settings)
  const [selectedProvider, setSelectedProvider] = useState<AIProviderId>('gemini');
  const [selectedModel, setSelectedModel] = useState('gemini-4-hydrogen');
  const [searchAlgorithm, setSearchAlgorithm] = useState<SearchAlgorithm>('hybrid');
  const [alpha, setAlpha] = useState(0.5);
  const [useRag, setUseRag] = useState(true);
  const [resultCount, setResultCount] = useState(5); // 1 to 10
  const [judgeMode, setJudgeMode] = useState<JudgeMode>('ai');

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingCitations, setStreamingCitations] = useState<ChatCitation[]>([]);
  const [streamingAccuracy, setStreamingAccuracy] = useState<AlgorithmAccuracySummary | null>(null);
  const [streamingJudgeVerdict, setStreamingJudgeVerdict] = useState<JudgeVerdict | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [pendingPdfArxivId, setPendingPdfArxivId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((title: string, description: string, variant: ToastVariant = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, title, description, variant }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await apiJson<BootstrapPayload>('/api/bootstrap');
      setProviders(data.providers);
      setLocalModels(data.localModels);
      if (data.localConfig) setLocalConfig(data.localConfig);
      if (data.downloads) setDownloads(data.downloads);
      setFaculties(data.faculties);
      setSessions(data.sessions);
      setCorpusStats(data.corpusStats);

      const geminiProv = data.providers.find((p) => p.id === 'gemini');
      if (geminiProv && !geminiProv.configured) {
        setSelectedProvider('local');
        setSelectedModel(data.localConfig?.activeModelId || 'lumina-offline-rag');
      }
    } catch (err) {
      notify(
        'Workspace load issue',
        err instanceof Error ? err.message : 'Unable to initialize lumina-chatbot.',
        'error'
      );
    }
  }, [notify]);

  useEffect(() => {
    if (!authLoading) {
      setActiveSessionId(null);
      setMessages([]);
      void loadBootstrap();
    }
  }, [authLoading, user?.uid, loadBootstrap]);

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
    setStreamingText('');
    setStreamingCitations([]);
    setStreamingAccuracy(null);
    setStreamingJudgeVerdict(null);
  };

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

  const handleSendPrompt = async (prompt: string) => {
    const optimisticUserMsg: ChatMessageRecord = {
      id: Date.now(),
      sessionId: activeSessionId ?? 0,
      role: 'user',
      content: prompt,
      provider: selectedProvider,
      model: selectedModel,
      searchAlgorithm,
      tokenCount: 0,
      latencyMs: 0,
      citations: [],
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    setIsStreaming(true);
    setStreamingText('');
    setStreamingCitations([]);
    setStreamingAccuracy(null);
    setStreamingJudgeVerdict(null);

    const controller = new AbortController();
    abortRef.current = controller;

    let resolvedSessionId = activeSessionId;

    try {
      await streamChatMessage(
        {
          sessionId: activeSessionId,
          prompt,
          provider: selectedProvider,
          model: selectedModel,
          searchAlgorithm,
          alpha,
          useRag,
          topK: resultCount,
          judgeMode,
          localBaseUrl: localConfig.endpointUrl,
        },
        {
          onSession: (sid) => {
            resolvedSessionId = sid;
            setActiveSessionId(sid);
          },
          onCitations: (cits, _latency, _alg, acc) => {
            setStreamingCitations(cits);
            if (acc) setStreamingAccuracy(acc);
          },
          onDelta: (delta) => {
            setStreamingText((prev) => prev + delta);
          },
          onJudge: (verdict) => {
            setStreamingJudgeVerdict(verdict);
          },
          onError: (msg) => {
            notify('Provider response error', msg, 'error');
          },
        },
        controller.signal
      );

      const sessionsResp = await apiJson<{ sessions: ChatSessionRecord[] }>('/api/sessions');
      setSessions(sessionsResp.sessions);
      if (resolvedSessionId) {
        await loadSessionMessages(resolvedSessionId);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        notify(
          'Generation interrupted',
          err instanceof Error ? err.message : 'Unable to stream AI response.',
          'error'
        );
      }
    } finally {
      setIsStreaming(false);
      setStreamingText('');
      setStreamingCitations([]);
      setStreamingAccuracy(null);
      setStreamingJudgeVerdict(null);
      abortRef.current = null;
    }
  };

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

  const handleOpenPaperPdf = (arxivId: string) => {
    setPendingPdfArxivId(arxivId);
    setActiveTab('library');
  };

  const refreshProviders = async () => {
    const data = await apiJson<{
      providers: ProviderStatusInfo[];
      localModels: LocalModelSpec[];
      localConfig: LocalEngineConfig;
      downloads: LocalDownloadJob[];
    }>('/api/providers');
    setProviders(data.providers);
    setLocalModels(data.localModels);
    if (data.localConfig) setLocalConfig(data.localConfig);
    if (data.downloads) setDownloads(data.downloads);
  };

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#EDEEF2] dark:bg-[#111216] text-[#181B20] dark:text-[#ECEFF4] p-3 flex gap-3">
      <SidebarIsland
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
        onCreateSession={handleCreateSession}
        onTogglePinSession={handleTogglePin}
        onDeleteSession={handleDeleteSession}
        corpusPapersCount={corpusStats.papers}
        corpusChunksCount={corpusStats.chunks}
      />

      <main className="flex-1 min-w-0 h-full flex overflow-hidden">
        {activeTab === 'chat' && (
          <ChatWorkspaceIsland
            session={activeSession}
            messages={messages}
            streamingText={streamingText}
            streamingCitations={streamingCitations}
            streamingAccuracy={streamingAccuracy}
            streamingJudgeVerdict={streamingJudgeVerdict}
            isStreaming={isStreaming}
            selectedProvider={selectedProvider}
            selectedModel={selectedModel}
            searchAlgorithm={searchAlgorithm}
            alpha={alpha}
            useRag={useRag}
            resultCount={resultCount}
            judgeMode={judgeMode}
            onChangeAlgorithm={setSearchAlgorithm}
            onChangeAlpha={setAlpha}
            onChangeResultCount={setResultCount}
            onChangeJudgeMode={setJudgeMode}
            onSaveMessageJudge={handleSaveMessageJudgeVerdict}
            onOpenSettings={() => setActiveTab('settings')}
            onSendPrompt={handleSendPrompt}
            onStopStreaming={handleStopStreaming}
            onOpenCitationPaper={handleOpenPaperPdf}
          />
        )}

        {activeTab === 'search' && (
          <HybridSearchLabIsland onOpenPaperPdf={handleOpenPaperPdf} onNotify={notify} />
        )}

        {activeTab === 'library' && (
          <ArxivLibraryIsland
            faculties={faculties}
            initialPdfArxivId={pendingPdfArxivId}
            onClearInitialPdf={() => setPendingPdfArxivId(null)}
            onCorpusChanged={() => void loadBootstrap()}
            onNotify={notify}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsIsland
            providers={providers}
            localModels={localModels}
            localConfig={localConfig}
            downloads={downloads}
            selectedProvider={selectedProvider}
            selectedModel={selectedModel}
            searchAlgorithm={searchAlgorithm}
            alpha={alpha}
            useRag={useRag}
            resultCount={resultCount}
            judgeMode={judgeMode}
            onChangeProvider={(prov, model) => {
              setSelectedProvider(prov);
              setSelectedModel(model);
            }}
            onChangeModel={setSelectedModel}
            onChangeAlgorithm={setSearchAlgorithm}
            onChangeAlpha={setAlpha}
            onToggleRag={setUseRag}
            onChangeResultCount={setResultCount}
            onChangeJudgeMode={setJudgeMode}
            onRefreshProviders={refreshProviders}
            onSelectLocalModelForChat={(modelId) => {
              setSelectedProvider('local');
              setSelectedModel(modelId);
            }}
            onCorpusChanged={() => void loadBootstrap()}
            onNotify={notify}
          />
        )}
      </main>

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <LuminaWorkspace />
      </AuthProvider>
    </ThemeProvider>
  );
}
