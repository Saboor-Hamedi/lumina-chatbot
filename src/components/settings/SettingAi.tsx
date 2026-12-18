import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  PlugZap,
  RefreshCw,
  Sliders,
  User,
} from 'lucide-react';
import { apiJson, keepalivePostJson } from '../../lib/apiClient';
import { LuminaSelect, type LuminaSelectOption } from '../LuminaSelect';
import type {
  AIProviderId,
  JudgeMode,
  ProviderStatusInfo,
  SearchAlgorithm,
} from '../../types/lumina';

export interface SettingAiProps {
  providers: ProviderStatusInfo[];
  selectedProvider: AIProviderId;
  selectedModel: string;
  searchAlgorithm: SearchAlgorithm;
  alpha: number;
  useRag: boolean;
  developMode: boolean;
  resultCount: number;
  judgeMode: JudgeMode;
  onChangeProvider: (provider: AIProviderId, defaultModel: string) => void;
  onChangeModel: (model: string) => void;
  onChangeAlgorithm: (alg: SearchAlgorithm) => void;
  onChangeAlpha: (alpha: number) => void;
  onToggleRag: (enabled: boolean) => void;
  onToggleDevelopMode: (enabled: boolean) => void;
  onChangeResultCount: (count: number) => void;
  onChangeJudgeMode: (mode: JudgeMode) => void;
  onRefreshProviders: () => Promise<unknown>;
  onProvidersUpdated?: (providers: ProviderStatusInfo[]) => void;
  onNotify: (title: string, description: string, variant: 'info' | 'success' | 'warning' | 'error') => void;
}

const ALGORITHM_OPTIONS: LuminaSelectOption<SearchAlgorithm>[] = [
  { value: 'hybrid', label: 'Hybrid', meta: 'α' },
  { value: 'rrf', label: 'RRF', meta: 'k=60' },
  { value: 'semantic', label: 'Semantic', meta: '384-d' },
  { value: 'bm25', label: 'BM25', meta: 'Lexical' },
  { value: 'keyword', label: 'PostgreSQL FTS', meta: 'GIN' },
];

const RESULT_COUNT_OPTIONS: LuminaSelectOption<string>[] = Array.from({ length: 10 }, (_, i) => ({
  value: String(i + 1),
  label: `${i + 1} ${i === 0 ? 'result' : 'results'}`,
}));

const API_KEY_PLACEHOLDERS: Record<string, string> = {
  gemini: 'Paste Gemini API key (AIza…)',
  openai: 'Paste OpenAI API key (sk-…)',
  deepseek: 'Paste DeepSeek API key (sk-…)',
  anthropic: 'Paste Anthropic Claude API key (sk-ant-…)',
  openrouter: 'Or paste OpenRouter API key (sk-or-v1-…)',
};

/**
 * Settings → AI & Retrieval:
 * Clean, single-card provider & model selector with encrypted app-data API key
 * persistence (auto-loads saved key whenever you switch back to a provider,
 * masked with an eye toggle) + one-click OpenRouter system-browser OAuth.
 */
export function SettingAi({
  providers,
  selectedProvider,
  selectedModel,
  searchAlgorithm,
  alpha,
  useRag,
  developMode,
  resultCount,
  judgeMode,
  onChangeProvider,
  onChangeModel,
  onChangeAlgorithm,
  onChangeAlpha,
  onToggleRag,
  onToggleDevelopMode,
  onChangeResultCount,
  onChangeJudgeMode,
  onRefreshProviders,
  onProvidersUpdated,
  onNotify,
}: SettingAiProps) {
  const [savedKeys, setSavedKeys] = useState<Record<string, string>>({});
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [showKey, setShowKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<{ provider: string; ok: boolean; message: string } | null>(null);
  const [justSavedProvider, setJustSavedProvider] = useState<string | null>(null);
  const [connectingOpenRouter, setConnectingOpenRouter] = useState(false);
  const [loadingFreeModels, setLoadingFreeModels] = useState(false);
  const pollTimerRef = useRef<number | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const latestDraftsRef = useRef<Record<string, string>>({});
  const latestSavedRef = useRef<Record<string, string>>({});
  const selectedProviderRef = useRef<AIProviderId>(selectedProvider);
  selectedProviderRef.current = selectedProvider;

  const loadSavedSettings = async () => {
    try {
      const res = await apiJson<{
        settings: { apiKeys: Record<string, string> };
        providers?: ProviderStatusInfo[];
      }>('/api/settings');
      const keys = res.settings?.apiKeys ?? {};
      latestSavedRef.current = keys;
      setSavedKeys(keys);
      setKeyDrafts((prev) => {
        const merged: Record<string, string> = { ...keys };
        for (const [k, v] of Object.entries(prev)) {
          if (v !== undefined) merged[k] = v;
        }
        latestDraftsRef.current = merged;
        return merged;
      });
      if (res.providers?.length) onProvidersUpdated?.(res.providers);
    } catch {
      // ignore if backend starting
    }
  };

  useEffect(() => {
    void loadSavedSettings();
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
      // Flush any unsaved non-empty API key draft if the user closes Settings right after pasting
      const prov = selectedProviderRef.current;
      if (prov !== 'local') {
        const draft = (latestDraftsRef.current[prov] ?? '').trim();
        const saved = (latestSavedRef.current[prov] ?? '').trim();
        if (draft && draft !== saved) {
          void keepalivePostJson('/api/providers/keys', { provider: prov, apiKey: draft })
            .then(() => onRefreshProviders())
            .catch(() => {});
        }
      }
    };
  }, []);

  // Reset key visibility & sync saved key whenever user switches provider
  useEffect(() => {
    setShowKey(false);
    setJustSavedProvider(null);
    setTestResult(null);
    if (selectedProvider !== 'local' && savedKeys[selectedProvider] !== undefined) {
      setKeyDrafts((prev) => {
        if (prev[selectedProvider] !== undefined) return prev;
        const next = { ...prev, [selectedProvider]: savedKeys[selectedProvider] };
        latestDraftsRef.current = next;
        return next;
      });
    }
  }, [selectedProvider, savedKeys]);

  const activeProviderObj = providers.find((p) => p.id === selectedProvider) ?? providers[0];
  const currentDraft = keyDrafts[selectedProvider] ?? savedKeys[selectedProvider] ?? '';
  const currentSaved = savedKeys[selectedProvider] ?? '';
  const isDirty = currentDraft.trim() !== currentSaved.trim();

  const providerOptions: LuminaSelectOption<AIProviderId>[] = useMemo(
    () =>
      providers.map((p) => ({
        value: p.id,
        label: p.name,
        meta: p.configured ? (p.isOfflineCapable ? 'Offline' : 'Ready') : undefined,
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

  const saveApiKeyValue = async (
    providerId: AIProviderId,
    rawKey: string,
    silent = false
  ) => {
    if (providerId === 'local') return;
    const trimmed = rawKey.trim();
    if (trimmed === (latestSavedRef.current[providerId] ?? '').trim()) return;

    setSavingKey(true);
    try {
      const res = await apiJson<{
        settings: { apiKeys: Record<string, string> };
        providers?: ProviderStatusInfo[];
      }>('/api/providers/keys', {
        method: 'POST',
        body: JSON.stringify({ provider: providerId, apiKey: trimmed }),
      });
      const nextKeys = res.settings?.apiKeys ?? {
        ...latestSavedRef.current,
        [providerId]: trimmed,
      };
      latestSavedRef.current = nextKeys;
      setSavedKeys(nextKeys);
      setKeyDrafts((prev) => {
        const next = { ...prev, [providerId]: nextKeys[providerId] ?? '' };
        latestDraftsRef.current = next;
        return next;
      });
      if (res.providers?.length) {
        onProvidersUpdated?.(res.providers);
      } else {
        await onRefreshProviders();
      }
      setJustSavedProvider(trimmed ? providerId : null);
      if (!silent) {
        onNotify(
          trimmed ? 'API key saved' : 'API key cleared',
          trimmed
            ? `${activeProviderObj?.name ?? providerId} key encrypted and saved in app data.`
            : `${activeProviderObj?.name ?? providerId} key removed.`,
          'success'
        );
      }
    } catch (err) {
      onNotify(
        'Could not save API key',
        err instanceof Error ? err.message : 'Unable to save provider API key.',
        'error'
      );
    } finally {
      setSavingKey(false);
    }
  };

  const handleSaveApiKey = async () => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    await saveApiKeyValue(selectedProvider, currentDraft, false);
  };

  const handleTestApiKey = async () => {
    if (selectedProvider === 'local') return;
    setTestingKey(true);
    setTestResult(null);
    try {
      const res = await apiJson<{ ok: boolean; latencyMs?: number; message: string }>('/api/providers/test', {
        method: 'POST',
        body: JSON.stringify({
          provider: selectedProvider,
          apiKey: currentDraft.trim() || undefined,
        }),
      });
      setTestResult({
        provider: selectedProvider,
        ok: Boolean(res.ok),
        message: res.message || (res.ok ? 'Connected' : 'Verification failed'),
      });
    } catch (err) {
      setTestResult({
        provider: selectedProvider,
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to verify API key.',
      });
    } finally {
      setTestingKey(false);
    }
  };

  // Auto-save non-empty API keys shortly after typing/pasting so closing Settings never discards them
  useEffect(() => {
    if (selectedProvider === 'local') return;
    const trimmed = currentDraft.trim();
    if (!trimmed || trimmed === currentSaved.trim()) return;
    if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    const targetProvider = selectedProvider;
    autoSaveTimerRef.current = window.setTimeout(() => {
      void saveApiKeyValue(targetProvider, trimmed, true);
    }, 350);
    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [selectedProvider, currentDraft, currentSaved]);

  const autoFetchedOpenRouterRef = useRef(false);

  useEffect(() => {
    if (selectedProvider !== 'openrouter' || autoFetchedOpenRouterRef.current) return;
    autoFetchedOpenRouterRef.current = true;
    setLoadingFreeModels(true);
    apiJson<{ models: { id: string; label: string; contextWindow: string }[] }>(
      '/api/providers/openrouter/free-models'
    )
      .then(() => onRefreshProviders())
      .catch(() => {})
      .finally(() => setLoadingFreeModels(false));
  }, [selectedProvider, onRefreshProviders]);

  const handleLoadOpenRouterFreeModels = async () => {
    setLoadingFreeModels(true);
    try {
      const res = await apiJson<{
        models: { id: string; label: string; contextWindow: string }[];
      }>('/api/providers/openrouter/free-models');
      await onRefreshProviders();
      if (selectedProvider === 'openrouter' && res.models.length > 0) {
        onChangeModel(res.models[0].id);
      }
      onNotify('Free models loaded', `Loaded ${res.models.length} free OpenRouter models.`, 'success');
    } catch (err) {
      onNotify(
        'Could not load free models',
        err instanceof Error ? err.message : 'Unable to reach OpenRouter.',
        'error'
      );
    } finally {
      setLoadingFreeModels(false);
    }
  };

  const handleConnectOpenRouter = async () => {
    setConnectingOpenRouter(true);
    try {
      const { url } = await apiJson<{ url: string }>('/api/providers/openrouter/auth-url');
      // Open in the user's real system browser (works reliably inside Tauri WebView2)
      await apiJson('/api/system/open-url', {
        method: 'POST',
        body: JSON.stringify({ url }),
      });

      const previousKey = savedKeys.openrouter || '';
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      const startedAt = Date.now();
      pollTimerRef.current = window.setInterval(() => {
        void (async () => {
          if (Date.now() - startedAt > 120_000) {
            if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
            setConnectingOpenRouter(false);
            return;
          }
          try {
            const data = await apiJson<{
              settings: { apiKeys: Record<string, string> };
              providers: ProviderStatusInfo[];
            }>('/api/settings');
            const orProv = data.providers.find((p) => p.id === 'openrouter');
            const nextKey = data.settings.apiKeys.openrouter || '';
            const keyUpdated = previousKey ? nextKey !== '' && nextKey !== previousKey : Boolean(orProv?.configured);
            if (keyUpdated) {
              if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
              setConnectingOpenRouter(false);
              setSavedKeys(data.settings.apiKeys);
              setKeyDrafts((prev) => ({ ...prev, openrouter: nextKey }));
              await onRefreshProviders();
              onChangeProvider('openrouter', orProv?.models[0]?.id ?? 'openrouter/free');
              onNotify('OpenRouter connected', `${orProv?.models.length ?? 0} free models ready.`, 'success');
            }
          } catch {
            // keep polling
          }
        })();
      }, 2000);
    } catch (err) {
      setConnectingOpenRouter(false);
      onNotify(
        'OpenRouter connect failed',
        err instanceof Error ? err.message : 'Unable to start OpenRouter sign-in.',
        'error'
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Single clean AI Provider, Model & Encrypted Key card */}
      <section className="space-y-3">
        <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4] flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
          <span>AI Provider &amp; Model</span>
        </h2>

        <div className="p-4 rounded-[12px] bg-[#F7F8FB] dark:bg-[#11131A] border border-black/[0.06] dark:border-white/[0.07] space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <span className="block text-[11px] font-medium text-[#525A69] dark:text-[#9CA3B4]">
                Provider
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

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="block text-[11px] font-medium text-[#525A69] dark:text-[#9CA3B4]">
                  Model
                </span>
                {selectedProvider === 'openrouter' && (
                  <button
                    type="button"
                    disabled={loadingFreeModels}
                    onClick={() => void handleLoadOpenRouterFreeModels()}
                    className="text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingFreeModels ? 'animate-spin' : ''}`} />
                    <span>Refresh Free</span>
                  </button>
                )}
              </div>
              <LuminaSelect
                ariaLabel="Select AI Model"
                value={selectedModel}
                options={modelOptions}
                searchable={modelOptions.length > 6}
                onChange={onChangeModel}
                className="w-full"
              />
            </div>
          </div>

          {selectedProvider === 'local' ? (
            <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
              100% offline local engine — no API key required.
            </p>
          ) : (
            <div className="pt-2.5 border-t border-black/[0.06] dark:border-white/[0.06] space-y-2.5">
              {selectedProvider === 'openrouter' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
                    {activeProviderObj?.configured
                      ? 'OpenRouter connected (encrypted in app data).'
                      : 'Sign in with OpenRouter in your browser — no manual key needed.'}
                  </span>
                  <button
                    type="button"
                    disabled={connectingOpenRouter}
                    onClick={() => void handleConnectOpenRouter()}
                    className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    {connectingOpenRouter ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ExternalLink className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {connectingOpenRouter
                        ? 'Authorizing…'
                        : activeProviderObj?.configured
                          ? 'Reconnect'
                          : 'Connect OpenRouter'}
                    </span>
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <KeyRound className="w-3.5 h-3.5 text-[#8E95A5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={currentDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setKeyDrafts((prev) => {
                        const next = { ...prev, [selectedProvider]: val };
                        latestDraftsRef.current = next;
                        return next;
                      });
                    }}
                    onBlur={() => {
                      if (currentDraft.trim() && currentDraft.trim() !== currentSaved.trim()) {
                        void saveApiKeyValue(selectedProvider, currentDraft, true);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSaveApiKey();
                      }
                    }}
                    placeholder={API_KEY_PLACEHOLDERS[selectedProvider] ?? 'Paste API key'}
                    aria-label={`${activeProviderObj?.name ?? selectedProvider} API key`}
                    className="w-full h-[34px] pl-8 pr-8 text-xs font-mono rounded-[9px] bg-white dark:bg-[#181C26] border border-black/[0.09] dark:border-white/[0.1] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none focus:border-[#2563EB]/50 dark:focus:border-[#60A5FA]/50 focus:ring-2 focus:ring-[#2563EB]/15 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    title={showKey ? 'Hide API key' : 'Show API key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                  >
                    {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={savingKey || !isDirty}
                  onClick={() => void handleSaveApiKey()}
                  className="h-[34px] px-3.5 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium shadow-2xs disabled:opacity-35 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                >
                  {savingKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>{savingKey ? 'Saving…' : !isDirty && (currentSaved.trim() || activeProviderObj?.configured) ? 'Saved' : 'Save'}</span>
                </button>

                <button
                  type="button"
                  disabled={testingKey || (!currentDraft.trim() && !activeProviderObj?.configured)}
                  onClick={() => void handleTestApiKey()}
                  title="Verify API key connection"
                  className="h-[34px] px-3 rounded-[9px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#181C26] hover:border-black/[0.18] dark:hover:border-white/[0.2] text-[#181B20] dark:text-[#ECEFF4] text-xs font-medium disabled:opacity-35 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  {testingKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlugZap className="w-3.5 h-3.5" />}
                  <span>{testingKey ? 'Testing…' : 'Test'}</span>
                </button>
              </div>
              {testResult && testResult.provider === selectedProvider ? (
                <p
                  className={`text-[11px] font-mono tabular-nums ${
                    testResult.ok
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {testResult.message}
                </p>
              ) : (
                (savingKey || justSavedProvider === selectedProvider || (!isDirty && activeProviderObj?.configured)) && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    {savingKey
                      ? 'Encrypting and saving key…'
                      : `${activeProviderObj?.name ?? selectedProvider} key saved and ready.`}
                  </p>
                )
              )}
            </div>
          )}
        </div>
      </section>

      {/* 2. Develop Mode & Retrieval / Judge Settings */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3 p-4 rounded-[12px] bg-[#F7F8FB] dark:bg-[#11131A] border border-black/[0.06] dark:border-white/[0.07]">
          <div className="space-y-0.5">
            <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
              Develop Mode
            </h2>
            <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
              {developMode
                ? 'ON — Shows algorithm switcher, RAG toggle, retrieval scores, AI/Human Judge, and Analytics.'
                : 'OFF — Clean ChatGPT-style RAG workspace. AI reads your database automatically with all scoring and analytics hidden.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={developMode}
            onClick={() => onToggleDevelopMode(!developMode)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              developMode ? 'bg-[#2563EB]' : 'bg-black/[0.15] dark:bg-white/[0.18]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                developMode ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {developMode && (
          <>
            <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
              Retrieval &amp; Judge
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 p-4 rounded-[12px] bg-[#F7F8FB] dark:bg-[#11131A] border border-black/[0.06] dark:border-white/[0.07]">
          <div className="space-y-1">
            <span className="block text-[11px] font-medium text-[#525A69] dark:text-[#9CA3B4]">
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

          <div className="space-y-1">
            <span className="block text-[11px] font-medium text-[#525A69] dark:text-[#9CA3B4]">
              Max Results (1–10)
            </span>
            <LuminaSelect
              ariaLabel="Max Results"
              value={String(resultCount)}
              options={RESULT_COUNT_OPTIONS}
              onChange={(val) => onChangeResultCount(Number(val))}
              className="w-full"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium text-[#525A69] dark:text-[#9CA3B4]">
              Judge Mode
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeJudgeMode('ai')}
                className={`h-[34px] rounded-[9px] border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  judgeMode === 'ai'
                    ? 'bg-white dark:bg-[#1E2230] border-[#2563EB]/55 text-[#1D4ED8] dark:text-[#93C5FD] shadow-2xs'
                    : 'border-black/[0.08] dark:border-white/[0.09] text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                }`}
              >
                <Bot className="w-3.5 h-3.5" />
                <span>AI Judge</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeJudgeMode('human')}
                className={`h-[34px] rounded-[9px] border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  judgeMode === 'human'
                    ? 'bg-white dark:bg-[#1E2230] border-emerald-600/55 text-emerald-700 dark:text-emerald-400 shadow-2xs'
                    : 'border-black/[0.08] dark:border-white/[0.09] text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Human</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#525A69] dark:text-[#9CA3B4]">
                Hybrid Weight (α)
              </span>
              <span className="font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
                α={alpha.toFixed(2)} · Sem={(1 - alpha).toFixed(2)}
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
            <label className="inline-flex items-center gap-2 text-xs text-[#525A69] dark:text-[#9CA3B4] cursor-pointer">
              <input
                type="checkbox"
                checked={useRag}
                onChange={(e) => onToggleRag(e.target.checked)}
                className="rounded-[3px] accent-[#2563EB]"
              />
              <span>Enable RAG evaluation</span>
            </label>
          </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
