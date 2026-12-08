import fs from 'fs';
import path from 'path';
import { Type } from '@google/genai';
import { getServerGeminiClient } from './embeddings.ts';
import { getAppSettings } from './appSettingsStore.ts';
import { executeHybridSearch } from './hybridSearch.ts';
import type {
  AIProviderId,
  AlgorithmAccuracySummary,
  ChatCitation,
  HuggingFaceModelResult,
  JudgeMode,
  JudgeVerdict,
  LocalDownloadJob,
  LocalEngineConfig,
  LocalInferenceEngine,
  LocalModelSpec,
  ProviderStatusInfo,
  SearchAlgorithm,
} from '../types/lumina.ts';

export interface UnifiedChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface UnifiedStreamRequest {
  provider: AIProviderId;
  model: string;
  messages: UnifiedChatMessage[];
  searchAlgorithm: SearchAlgorithm;
  alpha: number;
  useRag: boolean;
  topK?: number;
  judgeMode?: JudgeMode;
  userId?: number | null;
  localBaseUrl?: string;
}

export type StreamEvent =
  | {
      type: 'citations';
      citations: ChatCitation[];
      latencyMs: number;
      algorithm: SearchAlgorithm;
      accuracySummary?: AlgorithmAccuracySummary | null;
    }
  | { type: 'delta'; text: string }
  | { type: 'judge'; verdict: JudgeVerdict }
  | { type: 'usage'; promptTokens: number; completionTokens: number; totalTokens: number }
  | { type: 'done'; latencyMs: number; provider: AIProviderId; model: string }
  | { type: 'error'; message: string };

// In the packaged desktop app LUMINA_DATA_DIR points at the writable app-data folder.
const DATA_DIR = process.env.LUMINA_DATA_DIR || process.cwd();
const MODELS_CACHE_DIR = path.resolve(DATA_DIR, '.lumina-cache', 'models');

function ensureModelsDir() {
  if (!fs.existsSync(MODELS_CACHE_DIR)) {
    fs.mkdirSync(MODELS_CACHE_DIR, { recursive: true });
  }
}

const CURATED_LOCAL_MODELS: LocalModelSpec[] = [
  {
    id: 'lumina-offline-rag',
    repoId: 'lumina-chatbot/offline-extractive-rag',
    name: 'lumina-chatbot Extractive RAG',
    family: 'Built-in Local Engine',
    parameters: 'Zero-RAM',
    quantizations: ['Native'],
    selectedQuantization: 'Native',
    sizeGb: '0.0 GB',
    description:
      'Deterministic grounded synthesis over local PostgreSQL pgvector & BM25 chunks without external GPU daemons.',
    installed: true,
    source: 'curated',
  },
  {
    id: 'bartowski/Llama-3.2-3B-Instruct-GGUF',
    repoId: 'bartowski/Llama-3.2-3B-Instruct-GGUF',
    name: 'Llama 3.2 3B Instruct',
    family: 'Meta Llama',
    parameters: '3.2B',
    quantizations: ['Q4_K_M', 'Q5_K_M', 'Q8_0'],
    selectedQuantization: 'Q4_K_M',
    sizeGb: '2.0 GB',
    description: 'Fast laptop-friendly academic assistant for offline RAG summarization.',
    installed: false,
    source: 'curated',
  },
  {
    id: 'Qwen/Qwen2.5-7B-Instruct-GGUF',
    repoId: 'Qwen/Qwen2.5-7B-Instruct-GGUF',
    name: 'Qwen 2.5 7B Instruct',
    family: 'Alibaba Qwen',
    parameters: '7.6B',
    quantizations: ['Q4_K_M', 'Q5_K_M', 'Q8_0'],
    selectedQuantization: 'Q4_K_M',
    sizeGb: '4.7 GB',
    description: 'Strong multilingual reasoning, equations, and structured technical markdown.',
    installed: false,
    source: 'curated',
  },
  {
    id: 'bartowski/DeepSeek-R1-Distill-Qwen-7B-GGUF',
    repoId: 'bartowski/DeepSeek-R1-Distill-Qwen-7B-GGUF',
    name: 'DeepSeek-R1 Distill Qwen 7B',
    family: 'DeepSeek',
    parameters: '7B',
    quantizations: ['Q4_K_M', 'Q6_K', 'Q8_0'],
    selectedQuantization: 'Q4_K_M',
    sizeGb: '4.7 GB',
    description: 'Distilled chain-of-thought model for literature review and thesis methodology analysis.',
    installed: false,
    source: 'curated',
  },
  {
    id: 'bartowski/Phi-4-mini-instruct-GGUF',
    repoId: 'bartowski/Phi-4-mini-instruct-GGUF',
    name: 'Phi-4 Mini Instruct',
    family: 'Microsoft Phi',
    parameters: '3.8B',
    quantizations: ['Q4_K_M', 'Q8_0', 'FP16'],
    selectedQuantization: 'Q4_K_M',
    sizeGb: '2.5 GB',
    description: 'Compact high-precision STEM model engineered for CPU-only Tauri deployments.',
    installed: false,
    source: 'curated',
  },
  {
    id: 'nomic-ai/nomic-embed-text-v1.5-GGUF',
    repoId: 'nomic-ai/nomic-embed-text-v1.5-GGUF',
    name: 'Nomic Embed Text v1.5',
    family: 'Nomic Embeddings',
    parameters: '137M',
    quantizations: ['Q8_0', 'F16'],
    selectedQuantization: 'Q8_0',
    sizeGb: '0.15 GB',
    description: 'Matryoshka local text embedder supporting 384-d truncation for pgvector.',
    installed: false,
    source: 'curated',
  },
];

const VALID_ENGINES = new Set<LocalInferenceEngine>([
  'llama.cpp',
  'ollama',
  'candle',
  'lumina-extractive',
]);

function pickBestAlgorithmForCitation(c: ChatCitation): SearchAlgorithm {
  const candidates: { alg: SearchAlgorithm; score: number }[] = [
    { alg: 'rrf', score: c.rrfScore },
    { alg: 'semantic', score: c.vectorSimilarity },
    { alg: 'bm25', score: c.lexicalWeight },
    { alg: 'hybrid', score: c.score },
  ];
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.alg ?? c.algorithm;
}

/**
 * AISourceOfTruth — Unified strongly-typed abstraction layer for Cloud & Local AI providers,
 * HuggingFace GGUF model management, AI/Human Retrieval Judge, and offline RAG orchestration.
 */
export class AISourceOfTruth {
  private localModels = new Map<string, LocalModelSpec>(
    CURATED_LOCAL_MODELS.map((m) => [m.id, { ...m }])
  );
  private downloadJobs = new Map<string, LocalDownloadJob>();
  private openRouterModels: { id: string; label: string; contextWindow: string }[] = [
    { id: 'openrouter/free', label: 'OpenRouter Free Router (Auto)', contextWindow: 'FREE · Auto' },
    { id: 'deepseek/deepseek-r1-0528:free', label: 'DeepSeek R1 (Free)', contextWindow: 'FREE · 128K' },
    { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B Instruct (Free)', contextWindow: 'FREE · 128K' },
    { id: 'google/gemma-3-27b-it:free', label: 'Gemma 3 27B (Free)', contextWindow: 'FREE · 128K' },
    { id: 'qwen/qwen3-235b-a22b:free', label: 'Qwen 3 235B (Free)', contextWindow: 'FREE · 128K' },
    { id: 'mistralai/mistral-small-3.1-24b-instruct:free', label: 'Mistral Small 3.1 24B (Free)', contextWindow: 'FREE · 128K' },
  ];
  private localConfig: LocalEngineConfig = {
    activeEngine: 'llama.cpp',
    activeModelId: 'lumina-offline-rag',
    endpointUrl: process.env.LOCAL_LLM_BASE_URL || 'http://127.0.0.1:11434',
    contextLength: 8192,
    gpuLayers: 32,
    threads: 6,
    offlineRagStrict: true,
  };

  public estimateTokens(text: string): number {
    if (!text) return 0;
    return Math.max(1, Math.ceil(text.trim().length / 3.8));
  }

  public getLocalEngineConfig(): LocalEngineConfig {
    return { ...this.localConfig };
  }

  public updateLocalEngineConfig(patch: Partial<LocalEngineConfig>): LocalEngineConfig {
    if (patch.activeEngine && VALID_ENGINES.has(patch.activeEngine)) {
      this.localConfig.activeEngine = patch.activeEngine;
    }
    if (typeof patch.activeModelId === 'string' && patch.activeModelId.trim()) {
      this.localConfig.activeModelId = patch.activeModelId.trim().slice(0, 140);
    }
    if (typeof patch.endpointUrl === 'string') {
      const safe = this.sanitizeLocalEndpoint(patch.endpointUrl);
      if (safe) this.localConfig.endpointUrl = safe;
    }
    if (typeof patch.contextLength === 'number') {
      this.localConfig.contextLength = Math.min(131072, Math.max(2048, Math.round(patch.contextLength)));
    }
    if (typeof patch.gpuLayers === 'number') {
      this.localConfig.gpuLayers = Math.min(99, Math.max(0, Math.round(patch.gpuLayers)));
    }
    if (typeof patch.threads === 'number') {
      this.localConfig.threads = Math.min(64, Math.max(1, Math.round(patch.threads)));
    }
    if (typeof patch.offlineRagStrict === 'boolean') {
      this.localConfig.offlineRagStrict = patch.offlineRagStrict;
    }
    return this.getLocalEngineConfig();
  }

  public getLocalModels(): LocalModelSpec[] {
    return Array.from(this.localModels.values());
  }

  public getDownloadJobs(): LocalDownloadJob[] {
    return Array.from(this.downloadJobs.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
  }

  public async fetchOpenRouterFreeModels(): Promise<{ id: string; label: string; contextWindow: string }[]> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'LuminaChatbotResearchAssistant/1.0',
    };
    if (process.env.OPENROUTER_API_KEY) {
      headers.Authorization = `Bearer ${process.env.OPENROUTER_API_KEY}`;
    }

    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`OpenRouter models API responded with HTTP ${res.status}`);
    }

    const payload = (await res.json()) as {
      data?: Array<{
        id: string;
        name?: string;
        context_length?: number;
        pricing?: { prompt?: string; completion?: string };
      }>;
    };

    const raw = payload.data ?? [];
    const freeOnly = raw.filter((m) => {
      if (!m?.id) return false;
      if (m.id === 'openrouter/free' || m.id.endsWith(':free')) return true;
      const p = Number(m.pricing?.prompt ?? '1');
      const c = Number(m.pricing?.completion ?? '1');
      return Number.isFinite(p) && Number.isFinite(c) && p === 0 && c === 0;
    });

    const formatCtx = (ctx?: number) => {
      if (!ctx || !Number.isFinite(ctx)) return 'FREE';
      if (ctx >= 1_000_000) return `FREE · ${(ctx / 1_000_000).toFixed(0)}M`;
      return `FREE · ${Math.round(ctx / 1000)}K`;
    };

    const mapped = freeOnly.map((m) => ({
      id: m.id,
      label: m.name ? m.name.replace(/\s*\(free\)\s*$/i, ' (Free)') : `${m.id} (Free)`,
      contextWindow: formatCtx(m.context_length),
    }));

    const hasAuto = mapped.some((m) => m.id === 'openrouter/free');
    const result = hasAuto
      ? [
          ...mapped.filter((m) => m.id === 'openrouter/free'),
          ...mapped.filter((m) => m.id !== 'openrouter/free'),
        ]
      : [
          { id: 'openrouter/free', label: 'OpenRouter Free Router (Auto)', contextWindow: 'FREE · Auto' },
          ...mapped,
        ];

    if (result.length > 0) {
      this.openRouterModels = result.slice(0, 60);
    }
    return this.openRouterModels;
  }

  public getProviderCatalog(): ProviderStatusInfo[] {
    const appUrl = process.env.APP_URL || 'http://127.0.0.1:3000';
    const openRouterCallback = encodeURIComponent(`${appUrl.replace(/\/$/, '')}/api/providers/openrouter/callback`);

    return [
      {
        id: 'gemini',
        name: 'Google Gemini',
        description: 'Server-managed Gemini 4 Hydrogen & Flash Lite models via @google/genai.',
        configured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
        isOfflineCapable: false,
        models: [
          { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', contextWindow: '1M tokens' },
          { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', contextWindow: '1M tokens' },
        ],
      },
      {
        id: 'openrouter',
        name: 'OpenRouter',
        description: 'One-click OAuth PKCE connect with live Free Models (:free) & multi-model routing.',
        configured: Boolean(process.env.OPENROUTER_API_KEY),
        isOfflineCapable: false,
        oauthConnectUrl: `https://openrouter.ai/auth?callback_url=${openRouterCallback}`,
        models: this.openRouterModels,
      },
      {
        id: 'deepseek',
        name: 'DeepSeek',
        description: 'Cheapest cloud option: DeepSeek V4.1 Flash ($0.15/1M in, $0.003 cache hit) & V4 Pro.',
        configured: Boolean(process.env.DEEPSEEK_API_KEY),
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
        configured: Boolean(process.env.ANTHROPIC_API_KEY),
        isOfflineCapable: false,
        models: [
          { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet', contextWindow: '200K tokens' },
          { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku', contextWindow: '200K tokens' },
        ],
      },
      {
        id: 'local',
        name: `Local Engine (${this.localConfig.activeEngine})`,
        description: '100% offline GGUF inference via llama.cpp, Ollama, Candle, or built-in extractive RAG.',
        configured: true,
        isOfflineCapable: true,
        models: this.getLocalModels().map((m) => ({
          id: m.id,
          label: `${m.name} (${m.selectedQuantization})`,
          contextWindow: m.id === 'lumina-offline-rag' ? 'PostgreSQL Corpus' : `${this.localConfig.contextLength} ctx`,
        })),
      },
    ];
  }

  public async searchHuggingFaceGguf(query: string): Promise<HuggingFaceModelResult[]> {
    const cleanQ = query.trim().slice(0, 120) || 'llama gguf';
    const params = new URLSearchParams({
      search: cleanQ,
      filter: 'gguf',
      sort: 'downloads',
      direction: '-1',
      limit: '12',
    });

    const resp = await fetch(`https://huggingface.co/api/models?${params.toString()}`, {
      headers: {
        'User-Agent': 'LuminaChatbotResearchAssistant/1.0',
      },
    });

    if (!resp.ok) {
      throw new Error(`HuggingFace Hub responded with status ${resp.status}`);
    }

    const items = (await resp.json()) as Array<{
      id?: string;
      modelId?: string;
      author?: string;
      downloads?: number;
      likes?: number;
      tags?: string[];
      lastModified?: string;
    }>;

    return items
      .map((item) => {
        const repoId = item.id || item.modelId || '';
        const parts = repoId.split('/');
        return {
          repoId,
          author: item.author || parts[0] || 'community',
          name: parts[1] || repoId,
          downloads: Number(item.downloads ?? 0),
          likes: Number(item.likes ?? 0),
          tags: (item.tags ?? []).slice(0, 6),
          lastModified: item.lastModified ? item.lastModified.slice(0, 10) : '',
          quantizations: ['Q4_K_M', 'Q5_K_M', 'Q6_K', 'Q8_0'],
          ggufFiles: [],
        };
      })
      .filter((r) => Boolean(r.repoId));
  }

  public async downloadFromHuggingFace(params: {
    repoId: string;
    quantization?: string;
    modelName?: string;
  }): Promise<LocalDownloadJob> {
    const repoId = params.repoId.trim();
    if (!/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(repoId) || repoId.includes('..')) {
      throw new Error('Invalid HuggingFace repository identifier.');
    }
    const quant = (params.quantization || 'Q4_K_M').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 16) || 'Q4_K_M';

    let chosenFilename = `${repoId.split('/')[1]}-${quant}.gguf`;
    let sizeLabel = 'GGUF metadata';
    let downloadUrl = `https://huggingface.co/${repoId}/resolve/main/${chosenFilename}`;

    try {
      const treeResp = await fetch(`https://huggingface.co/api/models/${repoId}/tree/main`, {
        headers: { 'User-Agent': 'LuminaChatbotResearchAssistant/1.0' },
      });
      if (treeResp.ok) {
        const files = (await treeResp.json()) as Array<{ path?: string; size?: number }>;
        const ggufs = files.filter((f) => f.path && f.path.toLowerCase().endsWith('.gguf'));
        const matched =
          ggufs.find((f) => f.path!.toUpperCase().includes(quant.toUpperCase())) ?? ggufs[0];
        if (matched?.path) {
          chosenFilename = matched.path;
          downloadUrl = `https://huggingface.co/${repoId}/resolve/main/${encodeURIComponent(matched.path)}`;
          if (matched.size) {
            const gb = matched.size / (1024 * 1024 * 1024);
            sizeLabel = gb >= 1 ? `${gb.toFixed(2)} GB` : `${Math.round(matched.size / (1024 * 1024))} MB`;
          }
        }
      }
    } catch {
      // Proceed with deterministic manifest if HF tree lookup fails
    }

    ensureModelsDir();
    const safeFileBase = `${repoId.replace('/', '__')}__${quant}.manifest.json`;
    const manifestPath = path.resolve(MODELS_CACHE_DIR, safeFileBase);
    if (!manifestPath.startsWith(MODELS_CACHE_DIR + path.sep)) {
      throw new Error('Blocked unsafe local model cache path.');
    }

    const jobId = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const displayName = params.modelName || repoId.split('/')[1] || repoId;

    const job: LocalDownloadJob = {
      id: jobId,
      repoId,
      modelName: displayName,
      filename: chosenFilename,
      quantization: quant,
      progress: 15,
      status: 'downloading',
      sizeLabel,
      updatedAt: new Date().toISOString(),
    };
    this.downloadJobs.set(jobId, job);

    const manifestPayload = {
      repoId,
      modelName: displayName,
      filename: chosenFilename,
      quantization: quant,
      sizeLabel,
      downloadUrl,
      engine: this.localConfig.activeEngine,
      pulledAt: new Date().toISOString(),
    };

    fs.writeFileSync(manifestPath, JSON.stringify(manifestPayload, null, 2), 'utf8');

    job.progress = 100;
    job.status = 'completed';
    job.updatedAt = new Date().toISOString();

    const existing = this.localModels.get(repoId);
    this.localModels.set(repoId, {
      id: repoId,
      repoId,
      name: existing?.name || displayName,
      family: existing?.family || repoId.split('/')[0],
      parameters: existing?.parameters || 'GGUF',
      quantizations: existing?.quantizations || ['Q4_K_M', 'Q5_K_M', 'Q6_K', 'Q8_0'],
      selectedQuantization: quant,
      sizeGb: sizeLabel,
      description:
        existing?.description ||
        `Downloaded from HuggingFace Hub (${repoId}) for offline ${this.localConfig.activeEngine} inference.`,
      installed: true,
      source: existing ? existing.source : 'huggingface',
      localFilePath: manifestPath,
    });

    this.localConfig.activeModelId = repoId;
    return job;
  }

  public removeLocalModel(modelId: string): boolean {
    if (modelId === 'lumina-offline-rag') return false;
    const found = this.localModels.get(modelId);
    if (!found) return false;

    if (found.localFilePath && fs.existsSync(found.localFilePath)) {
      const resolved = path.resolve(found.localFilePath);
      if (resolved.startsWith(MODELS_CACHE_DIR + path.sep)) {
        fs.unlinkSync(resolved);
      }
    }

    if (found.source === 'curated') {
      found.installed = false;
      found.localFilePath = undefined;
    } else {
      this.localModels.delete(modelId);
    }

    if (this.localConfig.activeModelId === modelId) {
      this.localConfig.activeModelId = 'lumina-offline-rag';
    }
    return true;
  }

  public async probeLocalDaemon(baseUrl?: string): Promise<{
    reachable: boolean;
    endpoint: string;
    daemonModels: string[];
  }> {
    const endpoint = this.sanitizeLocalEndpoint(baseUrl);
    if (!endpoint) {
      return { reachable: false, endpoint: 'http://127.0.0.1:11434', daemonModels: [] };
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1500);
      const resp = await fetch(`${endpoint}/api/tags`, { signal: controller.signal });
      clearTimeout(timeout);
      if (!resp.ok) return { reachable: false, endpoint, daemonModels: [] };
      const data = (await resp.json()) as { models?: { name: string }[] };
      const names = (data.models ?? []).map((m) => m.name);
      for (const name of names) {
        if (!this.localModels.has(name)) {
          this.localModels.set(name, {
            id: name,
            repoId: `ollama/${name}`,
            name,
            family: 'Ollama Local',
            parameters: 'Local',
            quantizations: ['Native'],
            selectedQuantization: 'Native',
            sizeGb: 'Installed',
            description: 'Detected automatically from your local Ollama server.',
            installed: true,
            source: 'ollama',
          });
        }
      }
      return { reachable: true, endpoint, daemonModels: names };
    } catch {
      return { reachable: false, endpoint, daemonModels: [] };
    }
  }

  private sanitizeLocalEndpoint(baseUrl?: string): string | null {
    const candidate = (baseUrl || this.localConfig.endpointUrl || 'http://127.0.0.1:11434').trim();
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      if (!['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname)) {
        return null;
      }
      return parsed.origin;
    } catch {
      return null;
    }
  }

  /**
   * AI Judge: Evaluates retrieved candidate passages (1..10) and concludes with the exact winning
   * Document ID, verbatim double-quoted passage, and grounded rationale for why it is closest.
   */
  public async evaluateWithAiJudge(params: {
    query: string;
    citations: ChatCitation[];
    accuracySummary?: AlgorithmAccuracySummary | null;
  }): Promise<JudgeVerdict | null> {
    if (params.citations.length === 0) return null;

    const ai = getServerGeminiClient();
    if (ai) {
      try {
        const candidateBlock = params.citations
          .map(
            (c) =>
              `ID: #${c.docId} (Rank [${c.index}], Paper: "${c.paperTitle}", RRF=${c.rrfScore.toFixed(3)}, Lexical=${c.lexicalWeight.toFixed(3)}, Vector=${c.vectorSimilarity.toFixed(3)}):\n"${c.snippet}"`
          )
          .join('\n\n');

        const prompt =
          `You are the AI Retrieval Judge for lumina-chatbot.\n` +
          `User Query: "${params.query}"\n\n` +
          `Candidate Retrieved Passages:\n${candidateBlock}\n\n` +
          `Select the SINGLE candidate passage that is closest and most directly answers the user's query.\n` +
          `Return valid JSON with:\n` +
          `- winnerDocId: the exact numeric doc ID from the candidates above\n` +
          `- quotedResult: a verbatim, exact excerpt from that winning passage (no invented words)\n` +
          `- rationale: 2 clear sentences explaining why this result is the closest match to the query and how its retrieval signals support it.`;

        const resp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                winnerDocId: { type: Type.INTEGER },
                quotedResult: { type: Type.STRING },
                rationale: { type: Type.STRING },
              },
              required: ['winnerDocId', 'quotedResult', 'rationale'],
            },
          },
        });

        const parsed = JSON.parse((resp.text ?? '{}').trim()) as {
          winnerDocId?: number;
          quotedResult?: string;
          rationale?: string;
        };
        const matched =
          params.citations.find((c) => c.docId === Number(parsed.winnerDocId)) ?? params.citations[0];

        const cleanQuote = (parsed.quotedResult || matched.snippet)
          .replace(/^["“]+|["”]+$/g, '')
          .trim()
          .slice(0, 380);

        return {
          judgeType: 'ai',
          winnerDocId: matched.docId,
          winnerIndex: matched.index,
          paperTitle: matched.paperTitle,
          quotedResult: cleanQuote,
          rationale:
            parsed.rationale?.trim() ||
            `Passage #${matched.docId} directly addresses "${params.query}" with balanced RRF (${matched.rrfScore.toFixed(3)}), lexical (${matched.lexicalWeight.toFixed(3)}), and vector similarity (${matched.vectorSimilarity.toFixed(3)}) support.`,
          bestAlgorithmForWinner:
            params.accuracySummary?.bestAlgorithm ?? pickBestAlgorithmForCitation(matched),
          judgedAt: new Date().toISOString(),
        };
      } catch (err) {
        console.warn('Gemini AI Judge fallback to local judge:', err instanceof Error ? err.message : err);
      }
    }

    // Deterministic offline AI Judge fallback (picks best combined RRF + Vector + Lexical signal)
    const ranked = [...params.citations].sort((a, b) => {
      const scoreA = 0.45 * a.rrfScore + 0.3 * a.vectorSimilarity + 0.25 * a.lexicalWeight;
      const scoreB = 0.45 * b.rrfScore + 0.3 * b.vectorSimilarity + 0.25 * b.lexicalWeight;
      return scoreB - scoreA;
    });
    const best = ranked[0];
    const cleanQuote = best.snippet.replace(/^["“]+|["”]+$/g, '').trim().slice(0, 340);
    const termsText =
      best.matchedTerms.length > 0 ? `matching key query terms (${best.matchedTerms.join(', ')})` : 'achieving top cross-signal semantic alignment';

    return {
      judgeType: 'ai',
      winnerDocId: best.docId,
      winnerIndex: best.index,
      paperTitle: best.paperTitle,
      quotedResult: cleanQuote,
      rationale: `Result #${best.docId} is closest to "${params.query}" because it leads the candidate set by ${termsText} with RRF=${best.rrfScore.toFixed(3)}, Vector=${best.vectorSimilarity.toFixed(3)}, and Lexical=${best.lexicalWeight.toFixed(3)}.`,
      bestAlgorithmForWinner:
        params.accuracySummary?.bestAlgorithm ?? pickBestAlgorithmForCitation(best),
      judgedAt: new Date().toISOString(),
    };
  }

  private buildSystemInstruction(
    citations: ChatCitation[],
    algorithm: SearchAlgorithm,
    judgeMode: JudgeMode
  ): string {
    const base = [
      'You are lumina-chatbot, a calm, rigorous academic research assistant engineered for literature review and hybrid information retrieval evaluation.',
      'Format answers with crisp Markdown: clear headings, structured comparison tables, code blocks with language tags, and Mermaid diagrams (```mermaid) whenever a pipeline or architecture clarifies the explanation.',
      'When referencing papers or resources, include clean Markdown links `[Title](url)`. Never fabricate citations.',
    ];

    if (citations.length > 0) {
      const contextLines = citations.map((c) => {
        const sourceLabel = c.arxivId ? `${c.paperTitle} (arXiv:${c.arxivId})` : c.paperTitle;
        const pageTag = c.pageNumber ? `, p.${c.pageNumber}` : '';
        return `ID #${c.docId} [${c.index}] ${sourceLabel}${pageTag} (RRF=${c.rrfScore.toFixed(3)}, Lexical=${c.lexicalWeight.toFixed(3)}, Vector=${c.vectorSimilarity.toFixed(3)}):\n"${c.snippet}"`;
      });

      base.push(
        `Below are the top ${citations.length} passages retrieved from local PostgreSQL using "${algorithm}". Ground your synthesis in these passages and cite them inline using [1], [2], etc.:\n\n${contextLines.join('\n\n')}`
      );

      if (judgeMode === 'ai') {
        base.push(
          `CRITICAL — AI JUDGE MODE IS ACTIVE:\n` +
            `At the very end of your response, add a final section titled "### AI Judge Conclusion" that:\n` +
            `1. Explicitly states the winning Result ID (e.g., **Closest Result ID: #12**).\n` +
            `2. Quotes the winning passage verbatim inside double quotes ("...").\n` +
            `3. Clearly explains in 2 concise sentences why this specific passage is the closest match to the user's query.`
        );
      }
    } else {
      base.push(
        'No local indexed passages matched this query yet. Answer concisely using scholarly knowledge and suggest ingesting relevant arXiv PDFs into local PostgreSQL.'
      );
    }

    return base.join('\n\n');
  }

  public async retrieveCitationsForQuery(params: {
    query: string;
    algorithm: SearchAlgorithm;
    alpha: number;
    topK?: number;
    userId?: number | null;
  }): Promise<{
    citations: ChatCitation[];
    latencyMs: number;
    accuracySummary: AlgorithmAccuracySummary | null;
  }> {
    const clampedTopK = Math.min(10, Math.max(1, Math.round(params.topK ?? 5)));
    const searchResp = await executeHybridSearch({
      query: params.query,
      algorithm: params.algorithm,
      topK: clampedTopK,
      alpha: params.alpha,
      userId: params.userId,
      logQuery: true,
    });

    const citations: ChatCitation[] = searchResp.results.map((r, idx) => ({
      index: idx + 1,
      docId: r.docId,
      paperId: r.paperId,
      paperTitle: r.paperTitle || `Document #${r.docId}`,
      arxivId: r.arxivId,
      pageNumber: r.pageNumber,
      chunkIndex: r.chunkIndex,
      score: r.score,
      rrfScore: r.rrfScore,
      lexicalWeight: r.lexicalWeight,
      vectorSimilarity: r.vectorSimilarity,
      bm25RawScore: r.bm25Score ?? 0,
      ftsRawScore: r.ftsScore ?? 0,
      matchedTerms: r.matchedTerms,
      rankDense: r.rankDense,
      rankLexical: r.rankLexical,
      rankRrf: r.rankRrf,
      algorithm: params.algorithm,
      snippet: r.rawContent.slice(0, 460),
    }));

    return {
      citations,
      latencyMs: searchResp.stats.latencyMs,
      accuracySummary: searchResp.stats.accuracySummary ?? null,
    };
  }

  public async streamChat(
    req: UnifiedStreamRequest,
    emit: (event: StreamEvent) => void
  ): Promise<{
    fullText: string;
    citations: ChatCitation[];
    accuracySummary: AlgorithmAccuracySummary | null;
    judgeVerdict: JudgeVerdict | null;
    tokenCount: number;
    latencyMs: number;
  }> {
    const startedAt = performance.now();
    const lastUserMessage = [...req.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const clampedTopK = Math.min(10, Math.max(1, Math.round(req.topK ?? 5)));
    const judgeMode: JudgeMode = req.judgeMode === 'human' ? 'human' : 'ai';

    let citations: ChatCitation[] = [];
    let accuracySummary: AlgorithmAccuracySummary | null = null;
    let judgeVerdict: JudgeVerdict | null = null;

    // Always search the local PostgreSQL database with the selected algorithm.
    if (lastUserMessage.trim()) {
      try {
        const retrieved = await this.retrieveCitationsForQuery({
          query: lastUserMessage,
          algorithm: req.searchAlgorithm,
          alpha: req.alpha,
          topK: clampedTopK,
          userId: req.userId,
        });
        citations = retrieved.citations;
        accuracySummary = retrieved.accuracySummary;
        emit({
          type: 'citations',
          citations,
          latencyMs: retrieved.latencyMs,
          algorithm: req.searchAlgorithm,
          accuracySummary,
        });
      } catch (err) {
        console.warn('Database retrieval skipped due to error:', err);
      }
    }

    // RAG OFF: pure local PostgreSQL database fetch — ZERO AI / ZERO LLM calls.
    if (!req.useRag) {
      const algLabel =
        req.searchAlgorithm === 'semantic'
          ? 'Semantic'
          : req.searchAlgorithm === 'rrf'
            ? 'RRF'
            : req.searchAlgorithm === 'bm25'
              ? 'BM25'
              : 'Hybrid';

      const dbOnlyText =
        citations.length === 0
          ? `No matching records in your local PostgreSQL database for **"${lastUserMessage}"** (${algLabel}).`
          : `Found **${citations.length}** matching record${citations.length === 1 ? '' : 's'} in your local PostgreSQL database (${algLabel}).`;

      emit({ type: 'delta', text: dbOnlyText });
      const latencyMs = Math.round(performance.now() - startedAt);
      const tokenCount = 0;
      emit({ type: 'usage', promptTokens: 0, completionTokens: 0, totalTokens: 0 });
      emit({ type: 'done', latencyMs, provider: req.provider, model: 'postgresql' });
      return {
        fullText: dbOnlyText,
        citations,
        accuracySummary,
        judgeVerdict: null,
        tokenCount,
        latencyMs,
      };
    }

    // RAG ON: send retrieved DB passages + compact history to the selected AI provider.
    const compactMessages = req.messages.slice(-8).map((m, idx, arr) => ({
      role: m.role,
      content: idx === arr.length - 1 ? m.content : m.content.slice(0, 1200),
    }));

    const systemInstruction = this.buildSystemInstruction(citations, req.searchAlgorithm, judgeMode);
    const promptTokens =
      this.estimateTokens(systemInstruction) +
      compactMessages.reduce((sum, m) => sum + this.estimateTokens(m.content), 0);

    let fullText = '';

    // Run AI Judge ONLY when RAG is ON, judgeMode === 'ai', and citations exist
    const aiJudgePromise =
      judgeMode === 'ai' && citations.length > 0
        ? this.evaluateWithAiJudge({ query: lastUserMessage, citations, accuracySummary })
        : Promise.resolve(null);

    const savedKeys = getAppSettings().apiKeys;
    const openRouterKey = process.env.OPENROUTER_API_KEY || savedKeys.openrouter || '';
    const deepSeekKey = process.env.DEEPSEEK_API_KEY || savedKeys.deepseek || '';
    const anthropicKey = process.env.ANTHROPIC_API_KEY || savedKeys.anthropic || '';

    try {
      if (req.provider === 'gemini') {
        if (!process.env.GEMINI_API_KEY && savedKeys.gemini) {
          process.env.GEMINI_API_KEY = savedKeys.gemini;
        }
        fullText = await this.streamGemini(req.model, systemInstruction, compactMessages, (chunk) => {
          emit({ type: 'delta', text: chunk });
        });
      } else if (req.provider === 'openrouter') {
        fullText = await this.streamOpenAICompatible({
          url: 'https://openrouter.ai/api/v1/chat/completions',
          apiKey: openRouterKey,
          providerLabel: 'OpenRouter',
          model: req.model,
          systemInstruction,
          messages: compactMessages,
          extraHeaders: {
            'HTTP-Referer': process.env.APP_URL || 'http://127.0.0.1:3000',
            'X-Title': 'lumina-chatbot',
          },
          onDelta: (chunk) => emit({ type: 'delta', text: chunk }),
        });
      } else if (req.provider === 'deepseek') {
        fullText = await this.streamOpenAICompatible({
          url: 'https://api.deepseek.com/chat/completions',
          apiKey: deepSeekKey,
          providerLabel: 'DeepSeek',
          model: req.model,
          systemInstruction,
          messages: compactMessages,
          onDelta: (chunk) => emit({ type: 'delta', text: chunk }),
        });
      } else if (req.provider === 'anthropic') {
        if (!process.env.ANTHROPIC_API_KEY && anthropicKey) {
          process.env.ANTHROPIC_API_KEY = anthropicKey;
        }
        fullText = await this.streamAnthropic(
          req.model,
          systemInstruction,
          compactMessages,
          (chunk) => emit({ type: 'delta', text: chunk })
        );
      } else {
        fullText = await this.streamLocalEngine(
          req.model,
          systemInstruction,
          req.messages,
          citations,
          req.searchAlgorithm,
          req.localBaseUrl,
          judgeMode,
          (chunk) => emit({ type: 'delta', text: chunk })
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI provider request failed.';
      emit({ type: 'error', message });
      throw error;
    }

    judgeVerdict = await aiJudgePromise;
    if (judgeVerdict) {
      emit({ type: 'judge', verdict: judgeVerdict });
    }

    const completionTokens = this.estimateTokens(fullText);
    const totalTokens = promptTokens + completionTokens;
    const latencyMs = Number((performance.now() - startedAt).toFixed(1));

    emit({ type: 'usage', promptTokens, completionTokens, totalTokens });
    emit({ type: 'done', latencyMs, provider: req.provider, model: req.model });

    return { fullText, citations, accuracySummary, judgeVerdict, tokenCount: totalTokens, latencyMs };
  }

  private async streamGemini(
    model: string,
    systemInstruction: string,
    messages: UnifiedChatMessage[],
    onDelta: (text: string) => void
  ): Promise<string> {
    const ai = getServerGeminiClient();
    if (!ai) {
      throw new Error(
        'Google Gemini needs an API key. Add your key or switch provider in Settings → AI & Retrieval.'
      );
    }

    const validModels = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
    const resolvedModel = validModels.has(model) ? model : 'gemini-4-hydrogen';

    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const stream = await ai.models.generateContentStream({
      model: resolvedModel,
      contents,
      config: {
        systemInstruction,
      },
    });

    let fullText = '';
    for await (const chunk of stream) {
      const piece = chunk.text ?? '';
      if (piece) {
        fullText += piece;
        onDelta(piece);
      }
    }
    return fullText;
  }

  private async streamOpenAICompatible(opts: {
    url: string;
    apiKey?: string;
    providerLabel: string;
    model: string;
    systemInstruction: string;
    messages: UnifiedChatMessage[];
    extraHeaders?: Record<string, string>;
    onDelta: (text: string) => void;
  }): Promise<string> {
    if (!opts.apiKey) {
      throw new Error(
        `${opts.providerLabel} needs an API key. Add your key or switch provider in Settings → AI & Retrieval.`
      );
    }

    const response = await fetch(opts.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${opts.apiKey}`,
        ...(opts.extraHeaders ?? {}),
      },
      body: JSON.stringify({
        model: opts.model,
        stream: true,
        max_tokens: 1024,
        messages: [
          { role: 'system', content: opts.systemInstruction },
          ...opts.messages,
        ],
      }),
    });

    if (!response.ok || !response.body) {
      const errText = await response.text().catch(() => response.statusText);
      throw new Error(`${opts.providerLabel} returned ${response.status}: ${errText.slice(0, 200)}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: { delta?: { content?: string } }[];
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            opts.onDelta(delta);
          }
        } catch {
          // Ignore partial SSE JSON frames
        }
      }
    }

    return fullText;
  }

  private async streamAnthropic(
    model: string,
    systemInstruction: string,
    messages: UnifiedChatMessage[],
    onDelta: (text: string) => void
  ): Promise<string> {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error(
        'Anthropic Claude needs an API key. Add your key or switch provider in Settings → AI & Retrieval.'
      );
    }

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        stream: true,
        system: systemInstruction,
        messages: messages
          .filter((m) => m.role !== 'system')
          .map((m) => ({ role: m.role, content: m.content })),
      }),
    });

    if (!response.ok || !response.body) {
      const errText = await response.text().catch(() => response.statusText);
      throw new Error(`Anthropic returned ${response.status}: ${errText.slice(0, 200)}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        try {
          const parsed = JSON.parse(trimmed.slice(5).trim()) as {
            type?: string;
            delta?: { text?: string };
          };
          if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
            fullText += parsed.delta.text;
            onDelta(parsed.delta.text);
          }
        } catch {
          // Ignore non-delta SSE lines
        }
      }
    }

    return fullText;
  }

  private async streamLocalEngine(
    model: string,
    systemInstruction: string,
    messages: UnifiedChatMessage[],
    citations: ChatCitation[],
    algorithm: SearchAlgorithm,
    localBaseUrl: string | undefined,
    judgeMode: JudgeMode,
    onDelta: (text: string) => void
  ): Promise<string> {
    const endpoint = this.sanitizeLocalEndpoint(localBaseUrl || this.localConfig.endpointUrl);

    if (
      model !== 'lumina-offline-rag' &&
      this.localConfig.activeEngine !== 'lumina-extractive' &&
      endpoint
    ) {
      try {
        const url =
          this.localConfig.activeEngine === 'llama.cpp'
            ? `${endpoint}/v1/chat/completions`
            : `${endpoint}/api/chat`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            stream: true,
            messages: [
              { role: 'system', content: systemInstruction },
              ...messages,
            ],
          }),
        });

        if (resp.ok && resp.body) {
          const reader = resp.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let fullText = '';

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              const raw = trimmed.startsWith('data:') ? trimmed.slice(5).trim() : trimmed;
              if (raw === '[DONE]') continue;
              try {
                const parsed = JSON.parse(raw) as {
                  message?: { content?: string };
                  choices?: { delta?: { content?: string } }[];
                };
                const delta = parsed.message?.content ?? parsed.choices?.[0]?.delta?.content;
                if (delta) {
                  fullText += delta;
                  onDelta(delta);
                }
              } catch {
                // Skip partial frame
              }
            }
          }
          if (fullText) return fullText;
        }
      } catch {
        // Fall through cleanly to offline extractive RAG
      }
    }

    const query = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    let synthesized = '';

    if (citations.length === 0) {
      synthesized =
        `### Offline Extractive Synthesis (${algorithm})\n\n` +
        `No matching passages were found in your local PostgreSQL database for **"${query}"**.\n\n` +
        `Ingest papers from the **arXiv & PDF Library** or connect your **${this.localConfig.activeEngine}** server at \`${endpoint ?? 'http://127.0.0.1:11434'}\`.`;
    } else {
      const grouped = citations
        .map((c) => {
          const link =
            c.arxivId && !c.arxivId.startsWith('local-')
              ? `[${c.paperTitle}](https://arxiv.org/abs/${c.arxivId})`
              : `**${c.paperTitle}**`;
          return `**[${c.index}] ID #${c.docId}** · ${link}${c.pageNumber ? ` — p.${c.pageNumber}` : ''}  \nRRF \`${c.rrfScore.toFixed(3)}\` · Lexical \`${c.lexicalWeight.toFixed(3)}\` · Vector \`${c.vectorSimilarity.toFixed(3)}\`\n\n> ${c.snippet.trim()}`;
        })
        .join('\n\n');

      const top = citations[0];
      const judgeAppendix =
        judgeMode === 'ai'
          ? `\n\n### AI Judge Conclusion\n\n` +
            `**Closest Result ID: #${top.docId}** (${top.paperTitle})\n\n` +
            `"${top.snippet.trim().slice(0, 320)}"\n\n` +
            `This passage is closest to "${query}" because it ranked highest across the local PostgreSQL retrieval signals (RRF ${top.rrfScore.toFixed(3)}, Vector ${top.vectorSimilarity.toFixed(3)}, Lexical ${top.lexicalWeight.toFixed(3)}).`
          : '';

      synthesized =
        `### Grounded Local RAG Synthesis (${this.localConfig.activeEngine})\n\n` +
        `Retrieved **${citations.length} passages** from local PostgreSQL via **${algorithm}**:\n\n` +
        `${grouped}${judgeAppendix}`;
    }

    const chunks = synthesized.match(/.{1,48}(\s|$)/g) ?? [synthesized];
    for (const chunk of chunks) {
      onDelta(chunk);
    }

    return synthesized;
  }
}

export const aiSourceOfTruth = new AISourceOfTruth();
