import React, { useState } from 'react';
import {
  Check,
  Cpu,
  Download,
  ExternalLink,
  HardDrive,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { LuminaSelect } from './LuminaSelect';
import type {
  HuggingFaceModelResult,
  LocalDownloadJob,
  LocalEngineConfig,
  LocalInferenceEngine,
  LocalModelSpec,
} from '../types/lumina';

interface LocalModelsDashboardProps {
  localModels: LocalModelSpec[];
  localConfig: LocalEngineConfig;
  downloads: LocalDownloadJob[];
  onUpdated: () => Promise<unknown>;
  onSelectLocalModelForChat: (modelId: string) => void;
  onNotify: (title: string, description: string, variant: 'info' | 'success' | 'warning' | 'error') => void;
}

const ENGINES: { id: LocalInferenceEngine; label: string; detail: string }[] = [
  { id: 'llama.cpp', label: 'llama.cpp', detail: 'Native GGUF server (/v1/chat)' },
  { id: 'ollama', label: 'Ollama', detail: 'Local daemon (127.0.0.1:11434)' },
  { id: 'candle', label: 'Candle (Rust)', detail: 'Embedded Tauri sidecar' },
  { id: 'lumina-extractive', label: 'Extractive RAG', detail: 'Zero-RAM offline Postgres' },
];

const CONTEXT_OPTIONS = [
  { value: '4096', label: '4,096 tokens', meta: 'Fast' },
  { value: '8192', label: '8,192 tokens', meta: 'Balanced' },
  { value: '16384', label: '16,384 tokens', meta: 'Long' },
  { value: '32768', label: '32,768 tokens', meta: 'Max' },
];

export function LocalModelsDashboard({
  localModels,
  localConfig,
  downloads,
  onUpdated,
  onSelectLocalModelForChat,
  onNotify,
}: LocalModelsDashboardProps) {
  const [endpointInput, setEndpointInput] = useState(localConfig.endpointUrl);
  const [savingEngine, setSavingEngine] = useState(false);
  const [probing, setProbing] = useState(false);
  const [daemonStatus, setDaemonStatus] = useState<string | null>(null);

  const [hfQuery, setHfQuery] = useState('qwen2.5 instruct gguf');
  const [hfSearching, setHfSearching] = useState(false);
  const [hfResults, setHfResults] = useState<HuggingFaceModelResult[]>([]);
  const [quantPicks, setQuantPicks] = useState<Record<string, string>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const saveEngineConfig = async (patch: Partial<LocalEngineConfig>) => {
    setSavingEngine(true);
    try {
      await apiJson('/api/providers/local/config', {
        method: 'POST',
        body: JSON.stringify(patch),
      });
      await onUpdated();
      if (patch.activeEngine) {
        onNotify(
          `Active Offline Engine: ${patch.activeEngine}`,
          'Offline RAG tasks will route through this inference runtime.',
          'success'
        );
      }
    } catch (err) {
      onNotify(
        'Engine update failed',
        err instanceof Error ? err.message : 'Unable to save engine configuration.',
        'error'
      );
    } finally {
      setSavingEngine(false);
    }
  };

  const handleProbeDaemon = async () => {
    setProbing(true);
    try {
      const res = await apiJson<{ reachable: boolean; endpoint: string; daemonModels: string[] }>(
        '/api/providers/local/probe',
        {
          method: 'POST',
          body: JSON.stringify({ baseUrl: endpointInput }),
        }
      );
      await saveEngineConfig({ endpointUrl: endpointInput });
      if (res.reachable) {
        setDaemonStatus(`Connected to ${res.endpoint} (${res.daemonModels.length} daemon models found)`);
        onNotify('Local Runtime Connected', `Detected ${res.daemonModels.length} model(s) at ${res.endpoint}.`, 'success');
      } else {
        setDaemonStatus(`No local server detected at ${res.endpoint} — Extractive RAG fallback ready`);
        onNotify('Daemon Not Detected', `No local server responded at ${res.endpoint}.`, 'info');
      }
    } catch (err) {
      onNotify('Probe failed', err instanceof Error ? err.message : 'Unable to probe localhost.', 'error');
    } finally {
      setProbing(false);
    }
  };

  const handleSearchHuggingFace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hfQuery.trim()) return;
    setHfSearching(true);
    try {
      const data = await apiJson<{ models: HuggingFaceModelResult[] }>(
        `/api/providers/huggingface/search?q=${encodeURIComponent(hfQuery.trim())}`
      );
      setHfResults(data.models);
      if (data.models.length === 0) {
        onNotify('No GGUF repositories found', 'Try a broader HuggingFace query such as "llama gguf" or "mistral".', 'info');
      }
    } catch (err) {
      onNotify(
        'HuggingFace search failed',
        err instanceof Error ? err.message : 'Unable to query HuggingFace Hub.',
        'warning'
      );
    } finally {
      setHfSearching(false);
    }
  };

  const handleDownloadModel = async (repoId: string, modelName: string, defaultQuant = 'Q4_K_M') => {
    const quantization = quantPicks[repoId] ?? defaultQuant;
    setDownloadingId(repoId);
    try {
      const res = await apiJson<{ job: LocalDownloadJob }>('/api/providers/local/download', {
        method: 'POST',
        body: JSON.stringify({ repoId, modelName, quantization }),
      });
      await onUpdated();
      onSelectLocalModelForChat(repoId);
      onNotify(
        `Model Ready: ${res.job.modelName}`,
        `Resolved ${res.job.filename} (${res.job.sizeLabel}, ${res.job.quantization}) into local cache and set active for offline RAG.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Download failed',
        err instanceof Error ? err.message : 'Unable to pull model metadata from HuggingFace.',
        'error'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleRemoveModel = async (modelId: string) => {
    try {
      await apiJson(`/api/providers/local/models/${encodeURIComponent(modelId)}`, {
        method: 'DELETE',
      });
      await onUpdated();
      onNotify('Removed local model', `Deleted cached manifest for ${modelId}.`, 'info');
    } catch (err) {
      onNotify('Remove failed', err instanceof Error ? err.message : 'Unable to remove model.', 'error');
    }
  };

  return (
    <div className="space-y-7">
      {/* 1. Active Offline Inference Engine Selector */}
      <div className="space-y-3">
        <div>
          <h2 className="font-display font-semibold text-[14px] text-[#111318] dark:text-[#F1F3F8] flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>Active Offline Inference Engine</span>
          </h2>
          <p className="text-[12px] text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
            Select the runtime executing offline RAG synthesis over your local PostgreSQL corpus.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {ENGINES.map((eng) => {
            const active = localConfig.activeEngine === eng.id;
            return (
              <button
                key={eng.id}
                type="button"
                disabled={savingEngine}
                onClick={() => void saveEngineConfig({ activeEngine: eng.id })}
                className={`p-3 rounded-[12px] border text-left transition-all duration-150 cursor-pointer ${
                  active
                    ? 'border-[#2563EB]/45 dark:border-[#60A5FA]/45 bg-white dark:bg-[#1D212D] shadow-[0_1px_3px_rgba(37,99,235,0.08)] dark:shadow-[0_1px_4px_rgba(0,0,0,0.3)]'
                    : 'border-black/[0.07] dark:border-white/[0.07] bg-[#F7F8FB] dark:bg-[#11131A] hover:bg-white dark:hover:bg-[#181C26] hover:border-black/[0.12] dark:hover:border-white/[0.13]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-[#111318] dark:text-[#F1F3F8]">
                    {eng.label}
                  </span>
                  {active && (
                    <span className="text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA]">
                      Active
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] mt-1 leading-snug">
                  {eng.detail}
                </p>
              </button>
            );
          })}
        </div>

        {/* Runtime Endpoint + Context + GPU Layers */}
        <div className="p-4 rounded-[12px] border border-black/[0.07] dark:border-white/[0.08] bg-[#F7F8FB] dark:bg-[#11131A] space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={endpointInput}
              onChange={(e) => setEndpointInput(e.target.value)}
              placeholder="http://127.0.0.1:11434"
              className="flex-1 h-[34px] px-3 text-[12px] font-mono rounded-[9px] bg-white dark:bg-[#181C26] border border-black/[0.09] dark:border-white/[0.1] text-[#111318] dark:text-[#F1F3F8] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 transition-colors"
            />
            <button
              type="button"
              disabled={probing}
              onClick={() => void handleProbeDaemon()}
              className="h-[34px] px-3.5 rounded-[9px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#181C26] text-[12px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              {probing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <HardDrive className="w-3.5 h-3.5" />}
              <span>Probe Local Runtime</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-[12px]">
            <LuminaSelect
              ariaLabel="Context window"
              prefix="Context"
              size="sm"
              value={String(localConfig.contextLength)}
              options={CONTEXT_OPTIONS}
              onChange={(v) => void saveEngineConfig({ contextLength: Number(v) })}
              className="w-48"
            />

            <label className="flex items-center gap-2 text-[#6B7280] dark:text-[#8E95A5] font-mono tabular-nums">
              <span>GPU Layers: {localConfig.gpuLayers}</span>
              <input
                type="range"
                min={0}
                max={64}
                step={4}
                value={localConfig.gpuLayers}
                onChange={(e) => void saveEngineConfig({ gpuLayers: Number(e.target.value) })}
                className="w-24 accent-[#2563EB] dark:accent-[#60A5FA]"
              />
            </label>

            {daemonStatus && (
              <span className="text-[11.5px] text-[#6B7280] dark:text-[#8E95A5]">{daemonStatus}</span>
            )}
          </div>
        </div>
      </div>

      {/* 2. Local Installed & Curated Models */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-semibold text-[14px] text-[#111318] dark:text-[#F1F3F8]">
            Available Local Models ({localModels.filter((m) => m.installed).length} ready)
          </h2>
          <span className="text-[11.5px] font-mono text-[#6B7280] dark:text-[#8E95A5]">
            Active: {localConfig.activeModelId}
          </span>
        </div>

        <div className="rounded-[12px] border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#151820] overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          {localModels.map((model) => {
            const isActive = localConfig.activeModelId === model.id;
            const isBusy = downloadingId === model.repoId;
            return (
              <div
                key={model.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F7F8FB] dark:hover:bg-white/[0.025] transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px]">
                    <span className="font-semibold text-[#111318] dark:text-[#F1F3F8]">
                      {model.name}
                    </span>
                    <span className="text-[#8E95A5] opacity-50">·</span>
                    <span className="font-mono text-[11.5px] tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
                      {model.parameters} · {model.sizeGb}
                    </span>
                    {isActive && (
                      <>
                        <span className="text-[#8E95A5] opacity-50">·</span>
                        <span className="text-[11.5px] font-medium text-[#2563EB] dark:text-[#60A5FA]">
                          Active for Offline RAG
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-[11.5px] text-[#6B7280] dark:text-[#8E95A5]">
                    {model.description}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <LuminaSelect
                    ariaLabel={`Quantization for ${model.name}`}
                    size="sm"
                    align="right"
                    value={quantPicks[model.repoId] ?? model.selectedQuantization}
                    options={model.quantizations.map((q) => ({ value: q, label: q }))}
                    onChange={(q) => setQuantPicks((prev) => ({ ...prev, [model.repoId]: q }))}
                    className="w-28"
                    menuClassName="min-w-[140px]"
                  />

                  {model.installed ? (
                    <button
                      type="button"
                      onClick={() => {
                        void saveEngineConfig({ activeModelId: model.id });
                        onSelectLocalModelForChat(model.id);
                      }}
                      className={`h-[30px] px-3 rounded-[8px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white dark:bg-[#181C26] border border-black/[0.09] dark:border-white/[0.1] text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB]'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isActive ? 'Selected' : 'Use Model'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleDownloadModel(model.repoId, model.name, model.selectedQuantization)
                      }
                      className="h-[30px] px-3 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {isBusy ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{isBusy ? 'Pulling…' : 'Pull GGUF'}</span>
                    </button>
                  )}

                  {model.installed && model.id !== 'lumina-offline-rag' && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveModel(model.id)}
                      className="w-[30px] h-[30px] rounded-[8px] inline-flex items-center justify-center text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-colors"
                      title="Remove local model"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. HuggingFace Hub GGUF Downloader */}
      <div className="space-y-3 pt-5 border-t border-black/[0.06] dark:border-white/[0.07]">
        <div>
          <h2 className="font-display font-semibold text-[14px] text-[#111318] dark:text-[#F1F3F8]">
            Download Models from HuggingFace Hub (GGUF)
          </h2>
          <p className="text-[12px] text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
            Search live GGUF repositories on HuggingFace, pick a quantization, and register them into your local cache.
          </p>
        </div>

        <form onSubmit={handleSearchHuggingFace} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={hfQuery}
              onChange={(e) => setHfQuery(e.target.value)}
              placeholder="Search HuggingFace GGUF (e.g., deepseek-r1, qwen2.5, llama-3.3, gemma)..."
              className="w-full h-[34px] pl-9 pr-3 text-[12.5px] rounded-[9px] bg-white dark:bg-[#181C26] border border-black/[0.09] dark:border-white/[0.1] text-[#111318] dark:text-[#F1F3F8] placeholder:text-[#8E95A5] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={hfSearching}
            className="h-[34px] px-4 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shadow-[0_1px_2px_rgba(37,99,235,0.22)] transition-colors"
          >
            {hfSearching ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            <span>Search HuggingFace</span>
          </button>
        </form>

        {hfResults.length > 0 && (
          <div className="rounded-[12px] border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#151820] overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            {hfResults.map((repo) => {
              const isPulling = downloadingId === repo.repoId;
              return (
                <div
                  key={repo.repoId}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F7F8FB] dark:hover:bg-white/[0.025] transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 text-[12.5px]">
                      <a
                        href={`https://huggingface.co/${repo.repoId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono font-semibold text-[#111318] dark:text-[#F1F3F8] hover:text-[#2563EB] dark:hover:text-[#60A5FA] inline-flex items-center gap-1 truncate"
                      >
                        <span className="truncate">{repo.repoId}</span>
                        <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                      </a>
                    </div>
                    <p className="text-[11px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
                      {repo.downloads.toLocaleString()} downloads · {repo.likes.toLocaleString()} likes
                      {repo.lastModified ? ` · updated ${repo.lastModified}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <LuminaSelect
                      ariaLabel={`Quantization for ${repo.repoId}`}
                      size="sm"
                      align="right"
                      value={quantPicks[repo.repoId] ?? 'Q4_K_M'}
                      options={repo.quantizations.map((q) => ({ value: q, label: q }))}
                      onChange={(q) => setQuantPicks((prev) => ({ ...prev, [repo.repoId]: q }))}
                      className="w-28"
                      menuClassName="min-w-[140px]"
                    />

                    <button
                      type="button"
                      disabled={isPulling}
                      onClick={() => void handleDownloadModel(repo.repoId, repo.name, 'Q4_K_M')}
                      className="h-[30px] px-3 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {isPulling ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{isPulling ? 'Downloading…' : 'Download'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {downloads.length > 0 && (
          <div className="space-y-2 pt-2">
            <h3 className="text-[12px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
              Recent Local Model Pulls
            </h3>
            <div className="rounded-[12px] border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#151820] overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.06] text-[12px] font-mono">
              {downloads.slice(0, 5).map((job) => (
                <div key={job.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0 truncate text-[#111318] dark:text-[#F1F3F8]">
                    {job.filename}{' '}
                    <span className="text-[#6B7280] dark:text-[#8E95A5]">({job.sizeLabel})</span>
                  </div>
                  <span className="text-emerald-600 dark:text-emerald-400 shrink-0">
                    {job.status} ({job.progress}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
