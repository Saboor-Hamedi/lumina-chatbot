import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Database,
  ExternalLink,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  Sliders,
  Sparkles,
  Sun,
  User,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { apiJson } from '../lib/apiClient';
import { LocalModelsDashboard } from './LocalModelsDashboard';
import { LuminaSelect, type LuminaSelectOption } from './LuminaSelect';
import type {
  AIProviderId,
  DatabaseMigrationReport,
  JudgeMode,
  LocalDownloadJob,
  LocalEngineConfig,
  LocalModelSpec,
  ProviderStatusInfo,
  SearchAlgorithm,
  ThemeMode,
} from '../types/lumina';

interface SettingsIslandProps {
  providers: ProviderStatusInfo[];
  localModels: LocalModelSpec[];
  localConfig: LocalEngineConfig;
  downloads: LocalDownloadJob[];
  selectedProvider: AIProviderId;
  selectedModel: string;
  searchAlgorithm: SearchAlgorithm;
  alpha: number;
  useRag: boolean;
  resultCount: number;
  judgeMode: JudgeMode;
  onChangeProvider: (provider: AIProviderId, defaultModel: string) => void;
  onChangeModel: (model: string) => void;
  onChangeAlgorithm: (alg: SearchAlgorithm) => void;
  onChangeAlpha: (alpha: number) => void;
  onToggleRag: (enabled: boolean) => void;
  onChangeResultCount: (count: number) => void;
  onChangeJudgeMode: (mode: JudgeMode) => void;
  onRefreshProviders: () => Promise<void>;
  onSelectLocalModelForChat: (modelId: string) => void;
  onCorpusChanged: () => void;
  onNotify: (title: string, description: string, variant: 'info' | 'success' | 'warning' | 'error') => void;
}

const ALGORITHM_OPTIONS: LuminaSelectOption<SearchAlgorithm>[] = [
  {
    value: 'hybrid',
    label: 'Weighted Hybrid',
    description: 'α·Lexical (BM25 + FTS) + (1-α)·Dense Vector cosine',
    meta: 'Balanced',
  },
  {
    value: 'rrf',
    label: 'Reciprocal Rank Fusion (RRF)',
    description: 'Rank-based fusion 1/(60 + rank) across Dense, BM25, and FTS',
    meta: 'k=60',
  },
  {
    value: 'semantic',
    label: 'Dense Vector Semantic',
    description: '384-d fast-local embedding cosine search via pgvector HNSW',
    meta: '384-d',
  },
  {
    value: 'bm25',
    label: 'BM25 Okapi Lexical',
    description: 'Noise-stripped sparse term-frequency saturation (k1=1.5, b=0.75)',
    meta: 'Sparse',
  },
  {
    value: 'keyword',
    label: 'PostgreSQL FTS',
    description: 'Native PostgreSQL GIN content_tsvector full-text ts_rank',
    meta: 'GIN',
  },
];

const RESULT_COUNT_OPTIONS: LuminaSelectOption<string>[] = Array.from({ length: 10 }, (_, i) => ({
  value: String(i + 1),
  label: `${i + 1} ${i === 0 ? 'result' : 'results'} per query`,
  meta: `max ${i + 1}`,
}));

export function SettingsIsland({
  providers,
  localModels,
  localConfig,
  downloads,
  selectedProvider,
  selectedModel,
  searchAlgorithm,
  alpha,
  useRag,
  resultCount,
  judgeMode,
  onChangeProvider,
  onChangeModel,
  onChangeAlgorithm,
  onChangeAlpha,
  onToggleRag,
  onChangeResultCount,
  onChangeJudgeMode,
  onRefreshProviders,
  onSelectLocalModelForChat,
  onCorpusChanged,
  onNotify,
}: SettingsIslandProps) {
  const { user, signInWithGoogle, signOutUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [section, setSection] = useState<'chat-models' | 'database' | 'local-models' | 'account'>('chat-models');

  // Local PostgreSQL One-Click Migration state
  const [pgHost, setPgHost] = useState('127.0.0.1');
  const [pgPort, setPgPort] = useState('5432');
  const [pgUser, setPgUser] = useState('postgres');
  const [pgPassword, setPgPassword] = useState('');
  const [dbNameInput, setDbNameInput] = useState('lumina_research');
  const [migrating, setMigrating] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [dbReport, setDbReport] = useState<DatabaseMigrationReport | null>(null);

  const activeProviderObj = providers.find((p) => p.id === selectedProvider) ?? providers[0];

  const providerOptions: LuminaSelectOption<AIProviderId>[] = useMemo(
    () =>
      providers.map((p) => ({
        value: p.id,
        label: p.name,
        description: p.description,
        meta: p.configured ? (p.isOfflineCapable ? 'Offline' : 'Ready') : 'Server Env',
      })),
    [providers]
  );

  const modelOptions: LuminaSelectOption<string>[] = useMemo(
    () =>
      (activeProviderObj?.models ?? []).map((m) => ({
        value: m.id,
        label: m.label,
        meta: m.contextWindow,
      })),
    [activeProviderObj]
  );

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiJson<{ report: DatabaseMigrationReport }>('/api/db/status');
        setDbReport(res.report);
      } catch {
        // Triggered on Connect & Migrate
      }
    })();
  }, []);

  const handleConnectAndMigrate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMigrating(true);
    try {
      const res = await apiJson<{ report: DatabaseMigrationReport }>('/api/db/migrate', {
        method: 'POST',
        body: JSON.stringify({
          host: pgHost.trim() || '127.0.0.1',
          port: Number(pgPort) || 5432,
          user: pgUser.trim() || 'postgres',
          password: pgPassword || undefined,
          databaseName: dbNameInput.trim() || 'lumina_research',
          preferLocal: true,
        }),
      });
      setDbReport(res.report);
      onCorpusChanged();

      if (res.report.missingRequiredExtensions.length > 0) {
        const missingList = res.report.missingRequiredExtensions.join(', ');
        onNotify(
          `Missing PostgreSQL Extension: ${missingList}`,
          `Install ${missingList} on your local PostgreSQL host (CREATE EXTENSION IF NOT EXISTS vector;) to enable 384-d HNSW dense search.`,
          'warning'
        );
      } else {
        onNotify(
          'PostgreSQL Migrated & Verified',
          res.report.notice ||
            `Applied ${res.report.migrationsApplied.length} scripts in migration/ on "${res.report.databaseName}".`,
          'success'
        );
      }
    } catch (err) {
      onNotify(
        'Local PostgreSQL migration failed',
        err instanceof Error ? err.message : 'Unable to connect to local PostgreSQL.',
        'error'
      );
    } finally {
      setMigrating(false);
    }
  };

  const handleReindexFastLocal = async () => {
    setReindexing(true);
    try {
      const res = await apiJson<{ reembedded: number; elapsedMs: number }>('/api/db/reindex', {
        method: 'POST',
      });
      onNotify(
        'Noise Cleaned & Re-Embedded',
        `Cleaned and re-embedded ${res.reembedded} chunks with fast-local-384 in ${res.elapsedMs} ms.`,
        'success'
      );
      onCorpusChanged();
    } catch (err) {
      onNotify(
        'Re-index failed',
        err instanceof Error ? err.message : 'Unable to re-embed local corpus.',
        'error'
      );
    } finally {
      setReindexing(false);
    }
  };

  const themeOptions: { id: ThemeMode; label: string; desc: string; icon: React.ReactNode }[] = [
    {
      id: 'system',
      label: 'System',
      desc: 'Follows your operating system light or dark appearance automatically.',
      icon: <Monitor className="w-4 h-4" />,
    },
    {
      id: 'light',
      label: 'Light (White)',
      desc: 'Serene floating islands on a quiet cool-neutral canvas.',
      icon: <Sun className="w-4 h-4" />,
    },
    {
      id: 'dark',
      label: 'Dark',
      desc: 'JetBrains Island dark obsidian canvas with soft slate planes.',
      icon: <Moon className="w-4 h-4" />,
    },
  ];

  return (
    <section className="flex-1 min-w-0 h-full flex flex-col island-panel overflow-hidden">
      <header className="px-6 py-3.5 border-b border-black/[0.05] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="font-display font-semibold text-base text-[#181B20] dark:text-[#ECEFF4]">
            Settings
          </h1>
          <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
            Configure lumina-chatbot AI provider, retrieval defaults, local PostgreSQL migrations, and local GGUF models.
          </p>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-[5px] bg-[#F1F3F7] dark:bg-[#14161B] border border-black/[0.05] dark:border-white/[0.06]">
          {[
            { id: 'chat-models', label: 'Chat & Retrieval' },
            { id: 'database', label: 'Local PostgreSQL' },
            { id: 'local-models', label: 'Local Models' },
            { id: 'account', label: 'Account & Theme' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id as typeof section)}
              className={`px-3 py-1.5 rounded-[4px] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                section === tab.id
                  ? 'bg-white dark:bg-[#23262F] text-[#181B20] dark:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                  : 'text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto island-scroll p-6">
        <div className="max-w-4xl space-y-8">
          {/* 1. Chat Provider, Model, Retrieval & Judge Settings (moved out of Chat top bar) */}
          {section === 'chat-models' && (
            <div className="space-y-8">
              <div className="space-y-4">
                <div>
                  <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4] flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span>Active AI Provider &amp; Model</span>
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
                    Select which provider and model powers lumina-chatbot conversations without cluttering the chat header.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-[5px] bg-[#F8F9FB] dark:bg-[#15171C] border border-black/[0.06] dark:border-white/[0.06]">
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#374151] dark:text-[#C5CBD8]">
                      AI Provider
                    </span>
                    <LuminaSelect
                      ariaLabel="Select AI Provider"
                      value={selectedProvider}
                      options={providerOptions}
                      onChange={(nextId) => {
                        const nextProv = providers.find((p) => p.id === nextId);
                        onChangeProvider(nextId, nextProv?.models[0]?.id ?? 'gemini-4-hydrogen');
                      }}
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#374151] dark:text-[#C5CBD8]">
                      Active Model
                    </span>
                    <LuminaSelect
                      ariaLabel="Select AI Model"
                      value={selectedModel}
                      options={modelOptions}
                      searchable={modelOptions.length > 5}
                      onChange={onChangeModel}
                      className="w-full"
                    />
                  </div>
                </div>
              </div>

              {/* Retrieval Defaults, 1–10 Result Cap & Judge Mode */}
              <div className="space-y-4 pt-6 border-t border-black/[0.06] dark:border-white/[0.06]">
                <div>
                  <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
                    Hybrid Retrieval, Result Limit (1–10) &amp; Judge Mode
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
                    Control how many results appear in chat (1–10), your default ranking algorithm, and whether AI or Human judges the closest result.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-[5px] bg-[#F8F9FB] dark:bg-[#15171C] border border-black/[0.06] dark:border-white/[0.06]">
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#374151] dark:text-[#C5CBD8]">
                      Default Search Algorithm
                    </span>
                    <LuminaSelect
                      ariaLabel="Default Search Algorithm"
                      value={searchAlgorithm}
                      options={ALGORITHM_OPTIONS}
                      onChange={onChangeAlgorithm}
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#374151] dark:text-[#C5CBD8]">
                      Results Shown in Chat (Max 1–10)
                    </span>
                    <LuminaSelect
                      ariaLabel="Results Shown in Chat"
                      value={String(resultCount)}
                      options={RESULT_COUNT_OPTIONS}
                      onChange={(val) => onChangeResultCount(Number(val))}
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-[#374151] dark:text-[#C5CBD8]">
                      Closeness Judge Mode
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onChangeJudgeMode('ai')}
                        className={`px-3 py-2 rounded-[5px] border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          judgeMode === 'ai'
                            ? 'bg-white dark:bg-[#23262F] border-[#2563EB]/60 text-[#1D4ED8] dark:text-[#93C5FD]'
                            : 'border-black/[0.07] dark:border-white/[0.08] text-[#525A69] dark:text-[#9CA3B4]'
                        }`}
                      >
                        <Bot className="w-3.5 h-3.5" />
                        <span>AI Judge</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeJudgeMode('human')}
                        className={`px-3 py-2 rounded-[5px] border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          judgeMode === 'human'
                            ? 'bg-white dark:bg-[#23262F] border-emerald-600/60 text-emerald-700 dark:text-emerald-400'
                            : 'border-black/[0.07] dark:border-white/[0.08] text-[#525A69] dark:text-[#9CA3B4]'
                        }`}
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>Human Judge</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#374151] dark:text-[#C5CBD8]">
                        Hybrid Lexical Weight (α)
                      </span>
                      <span className="font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
                        α={alpha.toFixed(2)} · Vec={(1 - alpha).toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={alpha}
                      onChange={(e) => onChangeAlpha(Number(e.target.value))}
                      className="w-full accent-[#2563EB] dark:accent-[#60A5FA]"
                    />
                    <label className="inline-flex items-center gap-2 text-xs text-[#525A69] dark:text-[#9CA3B4] cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={useRag}
                        onChange={(e) => onToggleRag(e.target.checked)}
                        className="rounded-[3px] accent-[#2563EB]"
                      />
                      <span>Ground answers using Local PostgreSQL RAG</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Cloud Provider Status */}
              <div className="space-y-3 pt-6 border-t border-black/[0.06] dark:border-white/[0.06]">
                <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
                  Connected Cloud Providers
                </h2>
                <div className="rounded-[5px] border border-black/[0.07] dark:border-white/[0.07] divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {providers
                    .filter((p) => p.id !== 'local')
                    .map((p) => (
                      <div key={p.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5 min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                              {p.name}
                            </span>
                            <span className="text-[#8E95A5]">·</span>
                            <span
                              className={
                                p.configured
                                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                  : 'text-[#6B7280] dark:text-[#8E95A5]'
                              }
                            >
                              {p.configured ? 'Configured' : 'Set server env secret'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5]">{p.description}</p>
                        </div>

                        {p.oauthConnectUrl && (
                          <a
                            href={p.oauthConnectUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 rounded-[5px] border border-black/[0.09] dark:border-white/[0.1] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB] inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <span>Connect OpenRouter</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* 2. Local PostgreSQL One-Click Setup, Migrations & Fast-Local-384 Re-Index */}
          {section === 'database' && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
                  One-Click Local PostgreSQL Setup &amp; Migration Runner
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] leading-relaxed">
                  Point lumina-chatbot at your local PostgreSQL server. Clicking <strong>Connect &amp; Migrate</strong> creates the database if missing, runs all SQL files in <code className="font-mono">migration/</code>, and validates <code className="font-mono">pgvector</code> and <code className="font-mono">pg_trgm</code>.
                </p>
              </div>

              <form
                onSubmit={handleConnectAndMigrate}
                className="p-4 rounded-[5px] border border-black/[0.07] dark:border-white/[0.07] bg-[#F8F9FB] dark:bg-[#15171C] space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <label className="space-y-1">
                    <span className="block text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
                      Local Host
                    </span>
                    <input
                      type="text"
                      value={pgHost}
                      onChange={(e) => setPgHost(e.target.value)}
                      placeholder="127.0.0.1"
                      className="w-full px-3 py-1.5 text-xs font-mono rounded-[5px] bg-white dark:bg-[#1D2027] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="block text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
                      Port
                    </span>
                    <input
                      type="text"
                      value={pgPort}
                      onChange={(e) => setPgPort(e.target.value)}
                      placeholder="5432"
                      className="w-full px-3 py-1.5 text-xs font-mono rounded-[5px] bg-white dark:bg-[#1D2027] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="block text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
                      PostgreSQL User
                    </span>
                    <input
                      type="text"
                      value={pgUser}
                      onChange={(e) => setPgUser(e.target.value)}
                      placeholder="postgres"
                      className="w-full px-3 py-1.5 text-xs font-mono rounded-[5px] bg-white dark:bg-[#1D2027] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="block text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
                      Local Password (Optional)
                    </span>
                    <input
                      type="password"
                      value={pgPassword}
                      onChange={(e) => setPgPassword(e.target.value)}
                      placeholder="Local trust/password"
                      className="w-full px-3 py-1.5 text-xs font-mono rounded-[5px] bg-white dark:bg-[#1D2027] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                    />
                  </label>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                  <label className="flex-1 space-y-1">
                    <span className="block text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
                      Target Database Name (auto-created if missing)
                    </span>
                    <input
                      type="text"
                      value={dbNameInput}
                      onChange={(e) => setDbNameInput(e.target.value)}
                      placeholder="lumina_research"
                      className="w-full px-3 py-2 text-xs font-mono rounded-[5px] bg-white dark:bg-[#1D2027] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={migrating}
                    className="px-4 py-2 rounded-[5px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-40 inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    {migrating ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Database className="w-3.5 h-3.5" />
                    )}
                    <span>Connect &amp; Migrate</span>
                  </button>

                  <button
                    type="button"
                    disabled={reindexing}
                    onClick={() => void handleReindexFastLocal()}
                    className="px-3.5 py-2 rounded-[5px] border border-black/[0.1] dark:border-white/[0.1] bg-white dark:bg-[#1D2027] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    {reindexing ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                    )}
                    <span>Clean Noise &amp; Re-Embed (384-d)</span>
                  </button>
                </div>
              </form>

              {dbReport && (
                <div className="space-y-4">
                  {dbReport.notice && (
                    <div className="p-3.5 rounded-[5px] border border-black/[0.07] dark:border-white/[0.07] bg-[#F8F9FB] dark:bg-[#15171C] text-xs text-[#525A69] dark:text-[#9CA3B4] leading-relaxed">
                      {dbReport.notice}
                    </div>
                  )}

                  <div className="rounded-[5px] border border-black/[0.07] dark:border-white/[0.07] divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                    <div className="px-4 py-2.5 bg-[#F8F9FB] dark:bg-[#15171C] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                        {dbReport.hostLabel} · db: <code className="font-mono">{dbReport.databaseName}</code>
                      </span>
                      <span className="font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
                        {dbReport.tablesVerified.length} tables · {dbReport.paperCount} papers · {dbReport.embeddingCount} vectors
                      </span>
                    </div>

                    {dbReport.extensions.map((ext) => (
                      <div key={ext.name} className="px-4 py-3 space-y-1">
                        <div className="flex items-center gap-2 text-xs">
                          {ext.installed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          )}
                          <span className="font-mono font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                            {ext.name}
                          </span>
                          <span className="text-[#6B7280] dark:text-[#8E95A5]">
                            {ext.installed
                              ? `Installed (v${ext.version})`
                              : ext.required
                                ? 'Missing — Required'
                                : 'Optional — Not installed'}
                          </span>
                        </div>
                        {!ext.installed && (
                          <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] pl-6">
                            {ext.installHint}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="rounded-[5px] border border-black/[0.07] dark:border-white/[0.07] divide-y divide-black/[0.05] dark:divide-white/[0.06] font-mono text-xs">
                    {dbReport.migrationsApplied.map((file) => (
                      <div
                        key={file}
                        className="px-4 py-2.5 flex items-center justify-between text-[#181B20] dark:text-[#ECEFF4]"
                      >
                        <span>migration/{file}</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-sans">
                          Verified
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. Local Models Management Dashboard */}
          {section === 'local-models' && (
            <LocalModelsDashboard
              localModels={localModels}
              localConfig={localConfig}
              downloads={downloads}
              onUpdated={onRefreshProviders}
              onSelectLocalModelForChat={onSelectLocalModelForChat}
              onNotify={onNotify}
            />
          )}

          {/* 4. Optional Account & Theme Engine */}
          {section === 'account' && (
            <div className="space-y-8">
              <div className="space-y-4">
                <div>
                  <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
                    Optional Account Isolation
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
                    Use lumina-chatbot offline with zero sign-in, or sign in with Google to isolate threads and saved papers per profile.
                  </p>
                </div>

                {user ? (
                  <div className="p-4 rounded-[5px] border border-black/[0.07] dark:border-white/[0.07] flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-[5px] bg-[#2563EB]/10 dark:bg-[#3B82F6]/20 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                        <UserCheck className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#181B20] dark:text-[#ECEFF4] truncate">
                          {user.displayName || 'Authenticated Researcher'}
                        </p>
                        <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] truncate">
                          {user.email} · Isolated workspace active
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void signOutUser()}
                      className="px-3 py-1.5 rounded-[5px] border border-black/[0.09] dark:border-white/[0.1] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-rose-500 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                ) : (
                  <div className="p-4 rounded-[5px] border border-black/[0.07] dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                        Local Offline Mode
                      </p>
                      <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
                        All data persists locally in PostgreSQL without requiring an account.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void signInWithGoogle()}
                      className="px-3.5 py-2 rounded-[5px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Sign in with Google</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-4 pt-4 border-t border-black/[0.06] dark:border-white/[0.06]">
                <div>
                  <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
                    Appearance
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
                    Animated transitions across System, Light (White), and Dark themes.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {themeOptions.map((opt) => {
                    const active = theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTheme(opt.id)}
                        className={`p-3.5 rounded-[5px] border text-left space-y-2 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 bg-[#2563EB]/[0.06] dark:bg-[#3B82F6]/[0.14]'
                            : 'border-black/[0.07] dark:border-white/[0.07] hover:bg-[#F8F9FB] dark:hover:bg-[#15171C]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[#181B20] dark:text-[#ECEFF4]">{opt.icon}</span>
                          {active && (
                            <span className="text-[11px] font-mono text-[#2563EB] dark:text-[#60A5FA]">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                          {opt.label}
                        </p>
                        <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] leading-relaxed">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
