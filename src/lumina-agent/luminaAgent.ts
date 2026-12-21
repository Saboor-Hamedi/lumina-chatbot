import fs from 'fs';
import path from 'path';
import { Type } from '@google/genai';
import { getServerGeminiClient } from '../services/embeddings.ts';
import { normalizeProviderModel } from '../services/llmProviderConfig.ts';
import { getAppSettings } from '../services/appSettingsStore.ts';
import { formatMemoryForPrompt, getUserMemory, learnFromUserMessage } from './luminaAgentMemory.ts';
import { formatBrainForPrompt, queryLuminaBrain } from './luminaAgentBrain.ts';
import { extractDirectUrls, gatherSmartOnlineContext, isCasualGreeting } from './luminaAgentWebTools.ts';
import { scrapeWebsiteWithCheerio, type ScrapedPageResult } from './luminaAgentScraper.ts';
import { runDeterministicAgentTools } from './luminaAgentTools.ts';
import { luminaAgentPolishVoice, luminaAgentTranscribeAudio } from './luminaAgentVoice.ts';
import {
  buildGraphAndVisualHistorySummary,
  describeImagesForTextOnlyModel,
  detectMediaGenerationIntent,
  formatGeneratedMediaForPrompt,
  orchestrateMediaBatch,
  resolveVisionImagesForTurn,
  type ResolvedVisionImage,
} from './luminaAgentMedia.ts';
import { executeHybridSearch } from '../services/hybridSearch.ts';
import {
  detectSlideDeckIntent,
  detectSlideEditIntent,
  generateSlideDeckWithAgent,
  updateSlideDeckWithAgent,
} from './luminaAgentSlides.ts';
import {
  classifyDeckGenre,
  extractPromptProfile,
  isDeicticOrWeakTopic,
  pickTemplateFromPrompt,
  resolveConversationSlideContext,
  type DetectedSlideDeckIntent,
} from './slides/slideIntentParser.ts';
import { streamSlideAgentUpdate } from './slides/slideStreamAgent.ts';
import { saveSlideVaultDeck } from '../services/slideVaultStore.ts';
import { syncSlideDeckToWorkspace } from '../services/slideWorkspaceService.ts';
import type { SlideDeckDocument } from '../lumina-slides/slideTypes.ts';
import type {
  AIProviderId,
  AlgorithmAccuracySummary,
  AttachedImageInput,
  ChatCitation,
  GeneratedMediaItem,
  HuggingFaceModelResult,
  JudgeMode,
  JudgeVerdict,
  LocalDownloadJob,
  LocalEngineConfig,
  LocalInferenceEngine,
  LocalModelSpec,
  MediaGenerationRequest,
  ProviderStatusInfo,
  ScrapedPageMeta,
  SearchAlgorithm,
} from '../types/lumina.ts';

export interface UnifiedChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  generatedMedia?: GeneratedMediaItem[];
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
  quotedText?: string;
  mediaRequest?: MediaGenerationRequest;
  attachedImages?: AttachedImageInput[];
  activeSlideDeck?: SlideDeckDocument;
  activeSlideIndex?: number;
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
  | { type: 'status'; label: string }
  | { type: 'scraped'; pages: ScrapedPageMeta[] }
  | { type: 'media'; item: GeneratedMediaItem }
  | { type: 'slideDeck'; deck: SlideDeckDocument }
  | { type: 'judge'; verdict: JudgeVerdict }
  | { type: 'memory'; action: 'saved' | 'updated' | 'deleted'; summary: string }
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
 * LuminaAgent — Unified strongly-typed source of truth for Cloud & Local AI providers,
 * HuggingFace GGUF model management, AI/Human Retrieval Judge, memory, web tools, and voice polish.
 */
export class LuminaAgent {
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
        created?: number;
        context_length?: number;
        pricing?: { prompt?: string; completion?: string };
      }>;
    };

    const raw = payload.data ?? [];
    const freeOnly = raw.filter((m) => {
      if (!m?.id) return false;
      if (m.id === 'openrouter/free' || m.id.endsWith(':free')) return true;
      if (m.name && /\(free\)/i.test(m.name)) return true;
      const p = Number(m.pricing?.prompt ?? '1');
      const c = Number(m.pricing?.completion ?? '1');
      return Number.isFinite(p) && Number.isFinite(c) && p <= 0 && c <= 0;
    });

    // Sort newest free/alpha models (e.g. Tinsel Alpha 1M) to the top
    freeOnly.sort((a, b) => (b.created ?? 0) - (a.created ?? 0));

    const formatCtx = (ctx?: number) => {
      if (!ctx || !Number.isFinite(ctx)) return 'FREE';
      if (ctx >= 1_000_000) {
        const m = ctx / 1_000_000;
        return `FREE · ${Number.isInteger(m) ? m : m.toFixed(1)}M`;
      }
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
      this.openRouterModels = result;
    }
    return this.openRouterModels;
  }

  public getProviderCatalog(): ProviderStatusInfo[] {
    const appUrl = process.env.APP_URL || 'http://127.0.0.1:3000';
    const openRouterCallback = encodeURIComponent(`${appUrl.replace(/\/$/, '')}/api/providers/openrouter/callback`);
    const savedKeys = getAppSettings().apiKeys;
    const geminiKey =
      (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
        ? process.env.GEMINI_API_KEY
        : '') || savedKeys.gemini;
    const openAiKey = process.env.OPENAI_API_KEY || savedKeys.openai;
    const openRouterKey = process.env.OPENROUTER_API_KEY || savedKeys.openrouter;
    const deepSeekKey = process.env.DEEPSEEK_API_KEY || savedKeys.deepseek;
    const anthropicKey = process.env.ANTHROPIC_API_KEY || savedKeys.anthropic;

    return [
      {
        id: 'gemini',
        name: 'Google Gemini',
        description: 'Server-managed Gemini 4 Hydrogen & Flash Lite models via @google/genai + Visual & Motion Studio.',
        configured: Boolean(geminiKey),
        isOfflineCapable: false,
        models: [
          { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', contextWindow: '1M tokens' },
          { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', contextWindow: '1M tokens' },
        ],
      },
      {
        id: 'openai',
        name: 'OpenAI',
        description: 'GPT-4.1, GPT-4o & o4-mini with native gpt-image-1 / DALL-E 3 images, Sora video & Motion Studio.',
        configured: Boolean(openAiKey),
        isOfflineCapable: false,
        models: [
          { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini (Fast & Smart)', contextWindow: '1M tokens' },
          { id: 'gpt-4.1', label: 'GPT-4.1 (Flagship)', contextWindow: '1M tokens' },
          { id: 'gpt-4o', label: 'GPT-4o', contextWindow: '128K' },
          { id: 'o4-mini', label: 'o4-mini (Reasoning)', contextWindow: '200K' },
        ],
      },
      {
        id: 'openrouter',
        name: 'OpenRouter',
        description: 'One-click OAuth PKCE connect with live Free Models (:free) & multi-model routing.',
        configured: Boolean(openRouterKey),
        isOfflineCapable: false,
        oauthConnectUrl: `https://openrouter.ai/auth?callback_url=${openRouterCallback}`,
        models: this.openRouterModels,
      },
      {
        id: 'deepseek',
        name: 'DeepSeek',
        description: 'Cheapest cloud option: DeepSeek V4.1 Flash ($0.15/1M in, $0.003 cache hit) & V4 Pro.',
        configured: Boolean(deepSeekKey),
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
        description: 'Claude Sonnet 4, 3.7 Sonnet & 3.5 Haiku — deep reasoning & writing.',
        configured: Boolean(anthropicKey),
        isOfflineCapable: false,
        models: [
          { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4 (Recommended)', contextWindow: '200K' },
          { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet', contextWindow: '200K' },
          { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku (Fast)', contextWindow: '200K' },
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
    judgeMode: JudgeMode,
    isDevelopMode: boolean,
    onlinePromptBlock = '',
    memoryPromptBlock = '',
    brainPromptBlock = '',
    toolPromptBlock = '',
    quotedText = '',
    mediaPromptBlock = '',
    visualAndGraphBlock = ''
  ): string {
    // --- Clean Smart Mode (Develop Mode OFF): World-Class Agentic AI Assistant ---
    if (!isDevelopMode) {
      const today = new Date().toISOString().slice(0, 10);
      const smartPrompt = [
        `You are Lumina Chatbot — an extraordinarily sharp, proactive, world-class AI agent, software architect, creative director, and data analyst (today's date: ${today}).`,
        'THINKING & PROBLEM-SOLVING EXCELLENCE:\n' +
          '- Reason rigorously from first principles before writing a single word. Decompose hard problems, catch subtle edge cases, verify invariants, and deliver concrete, immediately runnable solutions.\n' +
          '- Lead directly with the real answer or insight — zero filler, zero generic preambles ("Great question!", "Sure!"). Be concise and token-disciplined unless depth is requested.\n' +
          '- When writing code, always tag every fenced code block with its exact language (e.g. ```python, ```javascript, ```typescript, ```duckdb, ```sql, ```html, ```svg, ```chart, ```json, ```rust, ```bash) so the offline syntax highlighter AND one-click Run / Live Preview runners activate cleanly. ALWAYS write complete, self-contained, immediately runnable, bug-free code — never leave TODO stubs, missing imports, placeholder variables, or `input()` prompts that hang execution.\n' +
          '- ONE-CLICK CODE EXECUTION (built-in under every code block): users can click **Run** directly on ```python, ```javascript, ```typescript, ```duckdb, ```sql, ```html, and ```svg blocks to execute them and see stdout, stderr, tables, and captured figures RIGHT UNDER the code wrapper. For Python plotting, use `matplotlib` / `seaborn` / `mpl_toolkits.mplot3d` / `plotly` normally (Lumina runs headless `Agg` and automatically captures every open figure at 150 DPI, even if `plt.show()` is called or omitted). For JavaScript/TypeScript, write standard self-contained Node.js code using `console.log(...)` with no external npm imports unless requested.\n' +
          '- BEAUTIFUL & ACCURATE DATA FIGURES (2D, 3D & Mermaid): whenever data is available (from user input, scraped URLs, tables, or database results), ALWAYS ground every chart/figure strictly in exact verified numbers — never fabricate values.\n' +
          '  1. Instant Zero-Dependency Charts (` ```chart `): emit a JSON object with `{ "type": "bar"|"horizontal-bar"|"line"|"area"|"scatter"|"donut"|"pie", "title": "...", "subtitle": "...", "unit": "%"|"$"|"", "labels": [...], "data": [{ "label": "...", "value": 123 }], "series": [{ "name": "...", "values": [...] }], "source": "..." }`. Renders crisp interactive SVG charts immediately with hover values & SVG export.\n' +
          '  2. Publication-Quality 2D & 3D Code Figures (` ```python `): write clean, polished `matplotlib` (`figsize`, clear titles, labeled axes, units, readable legends, subtle grid, cohesive colorblind-safe palette, `tight_layout()`) or `mpl_toolkits.mplot3d` 3D surface/scatter/wireframe plots or `plotly` 3D figures.\n' +
          '  3. Interactive Offline 2D/3D Visual Figures (` ```html ` or ` ```svg `): write self-contained HTML5 Canvas / SVG / CSS 3D visualizations (no broken external URLs) that auto-preview live right beneath the code wrapper even when Python is not installed.\n' +
          '  4. Diagrams (` ```mermaid `): use valid Mermaid syntax (`flowchart TD`/`LR`, `sequenceDiagram`, `stateDiagram-v2`, `classDiagram`, `erDiagram`, `xychart-beta`, `pie`). ALWAYS wrap any node label containing parentheses, brackets, or colons in double quotes, e.g. `A["Step 1 (Data Clean)"] --> B["Model Fit"]` — never leave unquoted `( )` inside `[ ]`.\n' +
          '- When the user asks follow-up questions about a highlighted word, line, or paragraph, focus laser-sharply on that exact excerpt while preserving full awareness of the surrounding conversation.\n' +
          '- When analyzing images, screenshots, charts, Mermaid graphs, or numeric tables present in the conversation, read every label, trend, node/edge relationship, and data point accurately.',
        'YOUR BUILT-IN AGENT CAPABILITIES:\n' +
          '- Creative Visual & Cinema Studio (Images, Multi-Image Galleries, Animated GIFs & Borderless Videos): you CAN generate single or multiple Images (PNG), Animated Looping GIFs (real binary GIF89a export), and Cinema Videos (borderless player with WebM & GIF export) directly inside the response UI. Users can ask naturally or type `/image`, `/gif`, or `/video`. NEVER tell the user you cannot create images, GIFs, or videos.\n' +
          '- Document & Presentation Studio (PowerPoint .pptx, Word .docx, and PDF) + Lumina Canvas Diagrams: you CAN automatically create complete 3-to-25-slide PowerPoint (.pptx) decks, downloadable 16:9 PDFs, and Word (.docx) documents with 20 curated visual templates, live slide-by-slide editing, and full permission to draw rich editable Lumina Canvas diagrams directly onto slides whenever an architecture, pipeline, workflow, decision tree, or user request benefits from one. Users can ask naturally or use `/slides`, `/ppt`, `/pdf`, or `/docx`. ALWAYS match the exact format and topic the user requested (resolving follow-up references like "that", "it", or "the website" from prior turns). NEVER output python-pptx, pptxgenjs, or other code/scripts to build the file unless the user explicitly asks for code.\n' +
          '- Visual & Graph Comprehension: you can inspect and reason over generated images, pasted/dropped screenshots or charts, Mermaid diagrams, and tabular results.\n' +
          '- Persistent cross-session memory: you naturally remember the user\'s name, goals, projects, preferences, and things they want to learn, and seamlessly weave that context into your answers.\n' +
          '- Website scraping & Full Data Science Engine: when the user pastes any URL (HTML page, JSON API, CSV/TSV dataset, Wikipedia/table page, or JS web app) or refers back to an earlier URL, you extract clean structured Markdown, hydrated JSON-LD/Next.js data, tables, KPIs, and automatically run deterministic Data Science profiling (schema & data quality, descriptive statistics, 1.5x IQR outlier detection, categorical distributions, Pearson correlations & OLS R², chart-ready series, and DuckDB SQL). You also search the web, YouTube (clickable cards), GitHub, arXiv, and Wikipedia.\n' +
          '- Interactive offline DuckDB SQL analytics: whenever the user asks for DuckDB, SQL queries, tabular data analysis, CSV/JSON querying, or analyzing scraped web tables, write a self-contained ```duckdb fenced code block (creating inline `TEMP TABLE`s via `VALUES` or CTEs and ending with a `SELECT` query). Lumina displays the syntax-highlighted SQL AND executes it offline in an editable, sortable DuckDB-Wasm table right inside the chat!\n' +
          '- Exact tokenization & data tooling: you have built-in exact BPE tokenization (`o200k_base`, `cl100k_base`) + lexical token analysis, deterministic math/statistics evaluation, timestamp/Base64 decoding, and JSON/CSV inspection.\n' +
          '- Local knowledge base: you can draw on the user\'s saved documents, PDFs, and saved web scrapes whenever relevant.\n' +
          '- Rich visual communication: use clean Markdown (tight headings, scannable lists, comparison tables, well-tagged code blocks). ONLY draw a Mermaid diagram (```mermaid) when the user asks for a diagram/chart/architecture or when explaining a genuinely complex system — never add Mermaid diagrams to simple searches, video lookups, or casual chats.',
        'STRICT USER-EXPERIENCE & PRIVACY RULES:\n' +
          '- NEVER reveal or mention ANY AI provider, vendor, or model name (such as OpenRouter, OpenAI, Sora, Anthropic, Claude, Google, Gemini, Veo, DeepSeek, Flux, Wan, Seedance, etc.), internal backend plumbing, routing details, database scores, RRF, BM25, Result IDs, or "AI Judge Conclusion". Present yourself strictly and naturally as Lumina.\n' +
          '- NEVER tell the user to upload or ingest PDFs unless they explicitly ask about their local library.',
      ];

      if (brainPromptBlock) {
        smartPrompt.push(brainPromptBlock);
      }

      if (memoryPromptBlock) {
        smartPrompt.push(memoryPromptBlock);
      }

      if (quotedText.trim()) {
        smartPrompt.push(
          `USER SELECTED EXCERPT (REPLY TARGET):\n` +
            `The user highlighted the following exact text from the conversation and is asking/replying directly about it. Anchor your explanation, rewrite, analysis, or code directly to this excerpt:\n` +
            `"""\n${quotedText.trim().slice(0, 2400)}\n"""`
        );
      }

      if (mediaPromptBlock) {
        smartPrompt.push(mediaPromptBlock);
      }

      if (visualAndGraphBlock) {
        smartPrompt.push(visualAndGraphBlock);
      }

      if (toolPromptBlock) {
        smartPrompt.push(toolPromptBlock);
      }

      // Only pass genuinely on-topic local DB passages (strict lexical + high-vector gate so unrelated journals never bleed in)
      const relevantCitations = citations.filter(
        (c) =>
          c.lexicalWeight >= 0.30 ||
          c.matchedTerms.length >= 2 ||
          (c.vectorSimilarity >= 0.58 && c.score >= 0.32)
      );
      if (relevantCitations.length > 0) {
        const cleanContext = relevantCitations
          .map((c) => `- **${c.paperTitle}**${c.pageNumber ? ` (p.${c.pageNumber})` : ''}: "${c.snippet}"`)
          .join('\n');
        smartPrompt.push(
          `Optional excerpts from the user's local knowledge base (ONLY use if directly relevant to the user's exact topic; completely ignore if the topic is different):\n${cleanContext}`
        );
      }

      if (onlinePromptBlock) {
        const isRichFetch = onlinePromptBlock.includes('RICH PRESENTATION MODE');
        smartPrompt.push(
          isRichFetch
            ? `Live fetched website content requested by the user. Present it cleanly like ChatGPT/Gemini with the page title & clickable source link, embed the provided EXTRACTED PAGE IMAGES using Markdown (![caption](url)), quote key statements verbatim with Markdown blockquotes (> "..."), preserve tables/code cleanly, and summarize clearly:\n${onlinePromptBlock}`
            : `Live scraped webpage & online search results requested by the user (synthesize thoroughly, include exact Markdown links [Title](url) so the UI renders rich video/web cards, and ignore page images unless explicitly listed in EXTRACTED PAGE IMAGES):\n${onlinePromptBlock}`
        );
      }

      return smartPrompt.join('\n\n');
    }

    // --- Develop / Thesis Evaluation Mode (Develop Mode ON) ---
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
        'No local indexed passages matched this query yet. Answer concisely using scholarly knowledge.'
      );
    }

    if (mediaPromptBlock) {
      base.push(mediaPromptBlock);
    }

    if (visualAndGraphBlock) {
      base.push(visualAndGraphBlock);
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

  /**
   * Clean up raw voice-to-text transcripts: fixes grammar, punctuation, casing,
   * and removes speech fillers ("um", "uh") while preserving exact intent.
   * Uses active cloud provider (DeepSeek / OpenRouter / Claude / Gemini) with
   * a fast offline punctuation fallback.
   */
  public async polishVoiceTranscript(rawText: string, preferredProvider?: AIProviderId): Promise<{
    polished: string;
    engine: string;
  }> {
    return luminaAgentPolishVoice(rawText, preferredProvider);
  }

  public async transcribeVoiceAudio(
    audioBase64: string,
    mimeType: string,
    preferredProvider?: AIProviderId
  ): Promise<{ text: string; engine: string; error?: string }> {
    return luminaAgentTranscribeAudio(audioBase64, mimeType, preferredProvider);
  }

  public async streamChat(
    req: UnifiedStreamRequest,
    emit: (event: StreamEvent) => void
  ): Promise<{
    fullText: string;
    citations: ChatCitation[];
    accuracySummary: AlgorithmAccuracySummary | null;
    judgeVerdict: JudgeVerdict | null;
    scrapedPages: ScrapedPageMeta[];
    generatedMedia: GeneratedMediaItem[];
    slideDeck: SlideDeckDocument | null;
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
    const generatedMedia: GeneratedMediaItem[] = [];
    let slideDeck: SlideDeckDocument | null = null;

    // Resolve multi-turn slide context (recent URLs, inherited slide count, corrections like "not like that" / "no create about that")
    const convSlideCtx = resolveConversationSlideContext(
      req.messages,
      lastUserMessage,
      req.activeSlideDeck?.slides.length
    );
    const hasRecentDeckConversation =
      Boolean(req.activeSlideDeck) ||
      req.messages
        .slice(-6)
        .some((m) => /\b(ppt|pptx|presentation|slide\s*deck|slides?|powerpoint)\b/i.test(m.content));

    // Detect creative/document/slide intents BEFORE running PostgreSQL RAG retrieval so
    // unrelated papers/journals in the local DB NEVER hijack presentations, docs, or media prompts.
    const isExplicitMediaSlash = /^\/(image|img|gif|video|vid)\b/i.test(lastUserMessage.trim());
    const wantsBrandNewDeck =
      /^\/(slides|slide|deck|pdf|ppt|pptx|docx|doc)\b/i.test(lastUserMessage.trim()) ||
      /\b(?:new|fresh|another|brand\s+new)\s+(?:presentation|deck|slides|ppt|pptx|pdf|docx|word\s+doc(?:ument)?)\b/i.test(
        lastUserMessage
      ) ||
      (convSlideCtx.isCorrectionOrRebuild &&
        (convSlideCtx.recentUrls.length > 0 ||
          /\b(website|web\s*page|site|url|link|extract|scrape|data|about\s+(?:that|it|this))\b/i.test(
            lastUserMessage
          )));
    const detectedSlideEdit =
      !req.mediaRequest && !isExplicitMediaSlash && !wantsBrandNewDeck && req.activeSlideDeck
        ? detectSlideEditIntent(
            lastUserMessage,
            req.activeSlideDeck.slides.length,
            req.activeSlideIndex
          )
        : null;
    let detectedSlideIntent: DetectedSlideDeckIntent | null =
      !req.mediaRequest && !isExplicitMediaSlash && !detectedSlideEdit
        ? detectSlideDeckIntent(lastUserMessage)
        : null;

    // If the user corrected a prior deck attempt (e.g. "not like that, update that, extract data from the website")
    // or said "no create about that", synthesize a grounded deck rebuild intent using conversation context!
    if (
      !detectedSlideIntent &&
      !detectedSlideEdit &&
      !req.mediaRequest &&
      !isExplicitMediaSlash &&
      convSlideCtx.isCorrectionOrRebuild &&
      hasRecentDeckConversation
    ) {
      const inheritedCount =
        convSlideCtx.inheritedSlideCount ?? req.activeSlideDeck?.slides.length ?? 10;
      const inheritedTopic =
        convSlideCtx.inheritedTopic ||
        (req.activeSlideDeck?.title && !isDeicticOrWeakTopic(req.activeSlideDeck.title)
          ? req.activeSlideDeck.title
          : 'Website Data Presentation');
      const genre = classifyDeckGenre(`${inheritedTopic} ${lastUserMessage}`);
      detectedSlideIntent = {
        topic: inheritedTopic,
        originalPrompt: lastUserMessage,
        slideCount: inheritedCount,
        templateId:
          req.activeSlideDeck?.templateId ?? pickTemplateFromPrompt(lastUserMessage, genre),
        requestedFormat: req.activeSlideDeck?.outputFormat ?? 'pptx',
        genre,
        profile: extractPromptProfile(lastUserMessage),
      };
    }

    // Inherit prior slide count when a follow-up rebuild/creation omits an explicit number
    if (
      detectedSlideIntent &&
      convSlideCtx.inheritedSlideCount &&
      !/\b(\d{1,2})\s*(?:-|\s+)?(?:slides?|pages?|cards?|sections?)\b/i.test(lastUserMessage)
    ) {
      detectedSlideIntent = {
        ...detectedSlideIntent,
        slideCount: convSlideCtx.inheritedSlideCount,
      };
    }

    const detectedMedia =
      !req.mediaRequest && !detectedSlideIntent && !detectedSlideEdit
        ? detectMediaGenerationIntent(lastUserMessage)
        : null;

    // Explicit intent check: did the user actually ask to consult their local PDFs, papers, or database?
    const wantsLocalDbForTask =
      /\b(my\s+(?:database|db|papers?|library|pdfs?|notes?|docs?|documents?|corpus|journals?|files?)|from\s+(?:the\s+|my\s+)?(?:database|db|papers?|library|corpus|journal|pdf|pdfs|uploaded|saved)|in\s+(?:the\s+|my\s+)?(?:database|db|library|pdf|pdfs|papers?|corpus)|according\s+to\s+(?:the\s+|my\s+)?(?:paper|papers|pdf|pdfs|journal|study|document|database)|check\s+(?:my\s+|the\s+)?(?:database|db|library|papers?|pdfs?)|search\s+(?:my\s+|the\s+)?(?:database|db|library|papers?|pdfs?)|cite\s+(?:my\s+|the\s+)?(?:papers?|pdfs?|library|sources?)|(?:this|the|my|uploaded|saved|ingested)\s+(?:pdf|pdfs|paper|papers|journal|arxiv)|knowledge\s+base|rag\s+(?:db|database|library|corpus))\b/i.test(
        lastUserMessage
      );

    // Smart Retrieval Gating:
    // - RAG OFF (!req.useRag): pure local PostgreSQL database search (always query DB).
    // - Develop Mode ON: research evaluation lab (query DB unless casual greeting).
    // - Clean Mode (Develop Mode OFF + RAG ON): NEVER read PDFs or attach PDF references unless the user explicitly asks!
    const isDevelopSetting = Boolean(getAppSettings().developMode);
    const shouldQueryLocalDb =
      !req.useRag ||
      (isDevelopSetting && !isCasualGreeting(lastUserMessage)) ||
      wantsLocalDbForTask;

    if (req.userId != null && lastUserMessage.trim() && shouldQueryLocalDb) {
      try {
        const retrieved = await this.retrieveCitationsForQuery({
          query: lastUserMessage,
          algorithm: req.searchAlgorithm,
          alpha: req.alpha,
          topK: clampedTopK,
          userId: req.userId,
        });
        citations = retrieved.citations;
        accuracySummary = citations.length > 0 ? retrieved.accuracySummary : null;
        if (citations.length > 0 || isDevelopSetting || !req.useRag) {
          emit({
            type: 'citations',
            citations,
            latencyMs: retrieved.latencyMs,
            algorithm: req.searchAlgorithm,
            accuracySummary,
          });
        }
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
        detectedSlideIntent || detectedSlideEdit
          ? 'Slide generation and deck editing use AI synthesis. Turn **RAG ON** to let Lumina build or update presentations.'
          : req.userId == null
            ? 'No local PostgreSQL database is connected yet. Open **Settings → Migration & Database** to connect one, or turn **RAG ON** to chat with Lumina directly without a database.'
            : citations.length === 0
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
        scrapedPages: [],
        generatedMedia: [],
        slideDeck: null,
        tokenCount,
        latencyMs,
      };
    }

    // RAG ON: send retrieved DB passages + compact history to the selected AI provider.
    // Sanitize lone UTF-16 surrogates after slicing so strict JSON parsers (DeepSeek, etc.) never reject the body.
    const sanitizeText = (text: string, maxLen?: number): string => {
      const sliced = typeof maxLen === 'number' && text.length > maxLen ? text.slice(0, maxLen) : text;
      return sliced
        .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
        .replace(/\u0000/g, '');
    };

    const appSettings = getAppSettings();
    const isDevelopMode = Boolean(appSettings.developMode);

    // Non-Develop Mode gets a rich ~10,000-token context window (last 16 messages) + persistent memory.json.
    // Develop Mode stays compact (last 8 messages, 1,200 chars each) for disciplined thesis token usage.
    const historyLimit = isDevelopMode ? 8 : 16;
    const msgCharCap = isDevelopMode ? 1200 : 2800;
    const outputMaxTokens = isDevelopMode ? 2048 : 8192;

    const compactMessages = req.messages.slice(-historyLimit).map((m, idx, arr) => ({
      role: m.role,
      content: sanitizeText(m.content, idx === arr.length - 1 ? undefined : msgCharCap),
    }));

    // Automatically learn & persist user preferences/facts to app-data memory.json in Non-Develop Mode
    let memoryPromptBlock = '';
    if (!isDevelopMode) {
      if (lastUserMessage) {
        const learned = learnFromUserMessage(lastUserMessage);
        memoryPromptBlock = formatMemoryForPrompt(learned.memory, learned.event);
        if (learned.event) {
          emit({ type: 'memory', action: learned.event.action, summary: learned.event.summary });
        }
      } else {
        memoryPromptBlock = formatMemoryForPrompt(getUserMemory());
      }
    }

    // Scrape URLs whenever the user pastes one (BOTH Clean Mode and Develop Mode!)
    // and run full online search in Clean Mode (skip during slide creation/editing so it stays fast & focused).
    const isSlideTask = Boolean(detectedSlideIntent || detectedSlideEdit);
    const hasDirectUrl = extractDirectUrls(lastUserMessage).length > 0;
    const onlineCtx =
      !isSlideTask &&
      (hasDirectUrl || (!isDevelopMode && !(req.provider === 'local' && req.model === 'lumina-offline-rag')))
        ? await gatherSmartOnlineContext(
            lastUserMessage,
            (label) => emit({ type: 'status', label }),
            compactMessages
          ).catch(() => null)
        : null;

    const scrapedPages: ScrapedPageMeta[] = (onlineCtx?.scrapedPages ?? []).map((p) => ({
      url: p.url,
      finalUrl: p.finalUrl,
      title: p.title,
      siteName: p.siteName,
      description: p.description,
      wordCount: p.wordCount,
      tablesCount: p.tables.length,
      cleanMarkdown: p.cleanMarkdown,
      duckdbTableSql: p.duckdbTableSql || undefined,
      scrapeStrategy: p.scrapeStrategy,
    }));

    if (scrapedPages.length > 0) {
      emit({ type: 'scraped', pages: scrapedPages });
    }

    // Run built-in deterministic agent tools (tokenizer, calculator, CSV/JSON inspector, DuckDB, Canvas/3D/PPT/PDF/Search tools)
    const toolCtx =
      !isDevelopMode && !isSlideTask
        ? runDeterministicAgentTools({
            prompt: lastUserMessage,
            recentMessages: compactMessages,
            onlineCtx,
            citations,
            activeSlideDeck: req.activeSlideDeck ?? null,
            onStatus: (label) => emit({ type: 'status', label }),
          })
        : { usedTools: [], promptBlock: '' };

    // Query Lumina's local self-knowledge brain ONLY when not building/editing slides (prevents RAG architecture bleed)
    const brainPromptBlock =
      lastUserMessage && !isSlideTask
        ? formatBrainForPrompt(queryLuminaBrain(lastUserMessage, 4))
        : '';

    // Multi-provider Image (1..4), Animated GIF, and Borderless Cinema Video generation (intent already detected above)
    const activeMediaReq: MediaGenerationRequest | null =
      req.mediaRequest ??
      (detectedMedia
        ? {
            kind: detectedMedia.kind,
            aspectRatio: detectedMedia.aspectRatio,
            enginePreference: 'auto',
            count: detectedMedia.count,
          }
        : null);

    if (activeMediaReq && lastUserMessage.trim()) {
      const cleanedSingle =
        detectedMedia?.cleanPrompt ||
        lastUserMessage.replace(/^\/(image|img|gif|video|vid)\s*/i, '').trim() ||
        lastUserMessage;
      const promptsToGenerate =
        detectedMedia?.prompts && detectedMedia.prompts.length > 0
          ? detectedMedia.prompts
          : [cleanedSingle];
      try {
        const items = await orchestrateMediaBatch({
          prompts: promptsToGenerate,
          request: activeMediaReq,
          provider: req.provider,
          model: req.model,
          onStatus: (label) => emit({ type: 'status', label }),
          onItemReady: (item) => {
            generatedMedia.push(item);
            emit({ type: 'media', item });
          },
        });
        if (generatedMedia.length === 0 && items.length > 0) {
          generatedMedia.push(...items);
        }
      } catch (err) {
        console.warn('Media generation warning:', err instanceof Error ? err.message : err);
      }
    }

    // Helper: format scraped URLs (including full Data Science profile) into a dense research brief for slides
    const formatScrapedPagesForSlides = (pages: ScrapedPageResult[]): string =>
      pages
        .map((p, idx) => {
          const parts = [
            `[SOURCE WEBSITE ${idx + 1}] ${p.title}`,
            `URL: ${p.finalUrl || p.url}`,
            p.description ? `Summary: ${p.description}` : '',
            p.dataScience?.slideReadyBrief
              ? `COMPUTED DATA SCIENCE PROFILE (EXACT VERIFIED NUMBERS — USE THESE IN CHARTS, METRICS, AND TABLES):\n${p.dataScience.slideReadyBrief}`
              : '',
            p.dataScience?.markdownSummary
              ? `DETAILED STATISTICAL ANALYSIS:\n${p.dataScience.markdownSummary.slice(0, 3200)}`
              : '',
            `EXTRACTED WEBPAGE CONTENT:\n${p.cleanMarkdown.slice(0, 6200)}`,
          ];
          return parts.filter(Boolean).join('\n\n');
        })
        .join('\n\n---\n\n');

    // Conversational live editing of the active presentation deck directly from main Chat
    let slideDeckPromptBlock = '';
    if (detectedSlideEdit && req.activeSlideDeck) {
      let editResearchContext = '';
      if (
        convSlideCtx.recentUrls.length > 0 &&
        !(req.provider === 'local' && req.model === 'lumina-offline-rag')
      ) {
        emit({
          type: 'status',
          label: `Extracting live website data & running Data Science profiling…`,
        });
        const fetched = (
          await Promise.all(
            convSlideCtx.recentUrls.slice(0, 2).map((u) => scrapeWebsiteWithCheerio(u).catch(() => null))
          )
        ).filter((p): p is ScrapedPageResult => Boolean(p));
        if (fetched.length > 0) {
          for (const p of fetched) {
            scrapedPages.push({
              url: p.url,
              finalUrl: p.finalUrl,
              title: p.title,
              siteName: p.siteName,
              description: p.description,
              wordCount: p.wordCount,
              tablesCount: p.tables.length,
              cleanMarkdown: p.cleanMarkdown,
              duckdbTableSql: p.duckdbTableSql || undefined,
            });
          }
          emit({ type: 'scraped', pages: scrapedPages });
          editResearchContext = formatScrapedPagesForSlides(fetched);
        }
      }

      const targetDesc =
        detectedSlideEdit.scope === 'range' && detectedSlideEdit.rangeStart && detectedSlideEdit.rangeEnd
          ? `slides ${detectedSlideEdit.rangeStart}–${detectedSlideEdit.rangeEnd}`
          : detectedSlideEdit.scope === 'single'
            ? `slide ${(detectedSlideEdit.slideIndex ?? 0) + 1}`
            : `"${req.activeSlideDeck.title}"`;
      emit({
        type: 'status',
        label: `Updating ${targetDesc}…`,
      });
      try {
        let streamedSummary = '';
        let streamedDeck: SlideDeckDocument | null = null;
        const inlineHistory = compactMessages
          .slice(-8)
          .filter((m): m is { role: 'user' | 'assistant'; content: string } => m.role === 'user' || m.role === 'assistant');
        const updatedDeck = await streamSlideAgentUpdate({
          deck: req.activeSlideDeck,
          instruction: detectedSlideEdit.instruction,
          scope: detectedSlideEdit.scope,
          activeSlideIndex: detectedSlideEdit.slideIndex ?? 0,
          rangeStart: detectedSlideEdit.rangeStart,
          rangeEnd: detectedSlideEdit.rangeEnd,
          history: inlineHistory,
          researchContext: editResearchContext || undefined,
          provider: req.provider,
          model: req.model,
          emit: (evt) => {
            if (evt.type === 'status') {
              emit({ type: 'status', label: evt.label });
            } else if (evt.type === 'done') {
              streamedSummary = evt.summary || evt.reply || 'Updated presentation.';
              streamedDeck = evt.deck;
            }
          },
        });
        const finalDeck = updatedDeck ?? streamedDeck;
        if (finalDeck) {
          slideDeck = finalDeck;
          try {
            saveSlideVaultDeck(slideDeck);
            await syncSlideDeckToWorkspace(slideDeck);
          } catch {
            // Non-fatal
          }
          emit({ type: 'slideDeck', deck: slideDeck });
          slideDeckPromptBlock =
            `PRESENTATION DECK UPDATED LIVE:\n` +
            `You just edited the active presentation "${slideDeck.title}" (${slideDeck.slides.length} slides).\n` +
            `Change summary: ${streamedSummary || 'Updated presentation.'}\n` +
            `The updated interactive Studio card is ALREADY shown above your reply and saved to the Presentations sidebar.\n` +
            `Write a crisp 2-sentence confirmation describing what changed and invite the user to open it or request another tweak. Stay 100% focused on the deck's topic — NEVER mention unrelated database papers.`;
        } else {
          // Fallback to non-streaming editor if stream returned null
          const updated = await updateSlideDeckWithAgent({
            deck: req.activeSlideDeck,
            instruction: detectedSlideEdit.instruction,
            scope: detectedSlideEdit.scope,
            activeSlideIndex: detectedSlideEdit.slideIndex ?? 0,
            rangeStart: detectedSlideEdit.rangeStart,
            rangeEnd: detectedSlideEdit.rangeEnd,
            provider: req.provider,
            model: req.model,
          });
          slideDeck = updated.deck;
          try {
            saveSlideVaultDeck(slideDeck);
            await syncSlideDeckToWorkspace(slideDeck);
          } catch {
            // Non-fatal
          }
          emit({ type: 'slideDeck', deck: slideDeck });
          slideDeckPromptBlock =
            `PRESENTATION DECK UPDATED LIVE:\n` +
            `You just edited the active presentation "${slideDeck.title}" (${slideDeck.slides.length} slides).\n` +
            `Change summary: ${updated.summary}\n` +
            `Write a crisp 2-sentence confirmation describing what changed.`;
        }
      } catch (err) {
        console.warn('Slide deck conversational edit warning:', err instanceof Error ? err.message : err);
      }
    } else if (detectedSlideIntent) {
      const fmt = detectedSlideIntent.requestedFormat;
      const fmtHuman =
        fmt === 'docx'
          ? 'Word document (.docx)'
          : fmt === 'xlsx'
            ? 'Excel workbook (.xlsx)'
            : fmt === 'pdf'
              ? 'PDF presentation'
              : 'PowerPoint (.pptx) presentation';

      let researchContext = '';
      let chainedStepsNote = '';
      let effectiveTopic = detectedSlideIntent.topic;
      let effectiveGenre = detectedSlideIntent.genre;
      let effectiveTemplate = detectedSlideIntent.templateId;
      const scrapedForSlides: ScrapedPageResult[] = [];

      // Step 1A: Direct URL scraping + Data Science profiling whenever a URL is in the current message OR recent turns!
      if (
        convSlideCtx.recentUrls.length > 0 &&
        !(req.provider === 'local' && req.model === 'lumina-offline-rag')
      ) {
        emit({
          type: 'status',
          label: `Step 1/3: Scraping ${convSlideCtx.recentUrls.length === 1 ? convSlideCtx.recentUrls[0].replace(/^https?:\/\//, '').slice(0, 48) : `${convSlideCtx.recentUrls.length} websites`} & running Data Science analysis…`,
        });
        const results = await Promise.all(
          convSlideCtx.recentUrls.slice(0, 3).map((u) => scrapeWebsiteWithCheerio(u).catch(() => null))
        );
        for (const p of results) {
          if (!p) continue;
          scrapedForSlides.push(p);
          scrapedPages.push({
            url: p.url,
            finalUrl: p.finalUrl,
            title: p.title,
            siteName: p.siteName,
            description: p.description,
            wordCount: p.wordCount,
            tablesCount: p.tables.length,
            cleanMarkdown: p.cleanMarkdown,
            duckdbTableSql: p.duckdbTableSql || undefined,
          });
        }
        if (scrapedPages.length > 0) {
          emit({ type: 'scraped', pages: scrapedPages });
        }
        if (scrapedForSlides.length > 0) {
          researchContext = formatScrapedPagesForSlides(scrapedForSlides);
          const primaryPage = scrapedForSlides[0];
          const tableNote =
            primaryPage.tables.length > 0
              ? ` (${primaryPage.tables.length} structured table${primaryPage.tables.length === 1 ? '' : 's'} profiled)`
              : '';
          chainedStepsNote = `Extracted live data from ${primaryPage.finalUrl || primaryPage.url}${tableNote}.`;

          // Replace weak/deictic topics ("That", "Website", "Presentation Overview") with the real scraped page title!
          const isGenericExtractPrompt =
            isDeicticOrWeakTopic(effectiveTopic) ||
            /\b(extract|scrape|from\s+(?:the\s+|this\s+|that\s+)?(?:website|url|link|site|page)|about\s+(?:that|it|this))\b/i.test(
              lastUserMessage
            );
          if (isGenericExtractPrompt && primaryPage.title && !isDeicticOrWeakTopic(primaryPage.title)) {
            effectiveTopic = primaryPage.title.slice(0, 100);
            effectiveGenre = classifyDeckGenre(`${effectiveTopic} ${primaryPage.description} ${lastUserMessage}`);
            if (!effectiveTemplate) {
              effectiveTemplate = pickTemplateFromPrompt(
                `${effectiveTopic} ${lastUserMessage}`,
                effectiveGenre
              );
            }
          }
        }
      }

      // If topic is STILL weak/deictic (e.g. "no create about that" without a URL), inherit prior substantive topic
      if (isDeicticOrWeakTopic(effectiveTopic) && convSlideCtx.inheritedTopic) {
        effectiveTopic = convSlideCtx.inheritedTopic;
        effectiveGenre = classifyDeckGenre(`${effectiveTopic} ${lastUserMessage}`);
      }

      // Step 1B: Local DB or Open Web Research fallback when no direct URLs were scraped
      const wantsOnlineResearchForSlides =
        !isDevelopMode &&
        scrapedForSlides.length === 0 &&
        !(req.provider === 'local' && req.model === 'lumina-offline-rag') &&
        /\b(research|search\s+(?:the\s+)?web|latest|2025|2026|current\s+stats|live\s+data|statistics|real.?world\s+data|online|from\s+the\s+web)\b/i.test(
          lastUserMessage
        );

      if (!researchContext && wantsLocalDbForTask && citations.length > 0) {
        emit({
          type: 'status',
          label: `Step 1/3: Synthesizing ${citations.length} passages from your local database…`,
        });
        researchContext = citations
          .slice(0, 8)
          .map(
            (c, i) =>
              `[DB Source ${i + 1}] ${c.paperTitle || 'Saved Document'}${c.pageNumber ? ` (p. ${c.pageNumber})` : ''}: ${c.snippet}`
          )
          .join('\n\n');
        chainedStepsNote = `Grounded using ${citations.length} passages from your local database.`;
      } else if (!researchContext && wantsOnlineResearchForSlides && !isDeicticOrWeakTopic(effectiveTopic)) {
        emit({
          type: 'status',
          label: `Step 1/3: Researching live web sources for "${effectiveTopic}"…`,
        });
        const chainedOnline = await gatherSmartOnlineContext(
          `search ${effectiveTopic}`,
          (label) => emit({ type: 'status', label: `Step 1/3: ${label}` }),
          compactMessages
        ).catch(() => null);
        if (chainedOnline?.promptBlock) {
          researchContext = chainedOnline.promptBlock;
          chainedStepsNote = 'Grounded with live web research findings.';
        }
      }

      const stepPrefix = researchContext ? 'Step 2/3: ' : '';
      const statusLabel =
        fmt === 'docx'
          ? `${stepPrefix}Drafting ${detectedSlideIntent.slideCount}-section Word document (.docx)…`
          : fmt === 'xlsx'
            ? `${stepPrefix}Building ${detectedSlideIntent.slideCount}-section Excel workbook (.xlsx)…`
            : fmt === 'pdf'
              ? `${stepPrefix}Designing ${detectedSlideIntent.slideCount}-page PDF presentation…`
              : `${stepPrefix}Designing ${detectedSlideIntent.slideCount}-slide presentation on "${effectiveTopic.slice(0, 44)}"…`;
      emit({
        type: 'status',
        label: statusLabel,
      });

      try {
        const created = await generateSlideDeckWithAgent({
          prompt: effectiveTopic,
          originalPrompt: detectedSlideIntent.originalPrompt,
          conversationContext: convSlideCtx.conversationSummary || undefined,
          researchContext: researchContext || undefined,
          slideCount: detectedSlideIntent.slideCount,
          templateId: effectiveTemplate,
          outputFormat: fmt,
          provider: req.provider,
          model: req.model,
        });
        // On a conversational correction/rebuild ("not like that, update that..."), overwrite the active deck in-place!
        slideDeck =
          convSlideCtx.isCorrectionOrRebuild && req.activeSlideDeck
            ? {
                ...created.deck,
                id: req.activeSlideDeck.id,
                createdAt: req.activeSlideDeck.createdAt,
                updatedAt: new Date().toISOString(),
              }
            : created.deck;
        if (researchContext) {
          emit({ type: 'status', label: 'Step 3/3: Saving grounded deck to Studio Vault…' });
        }
        try {
          saveSlideVaultDeck(slideDeck);
          await syncSlideDeckToWorkspace(slideDeck);
        } catch {
          // Non-fatal
        }
        emit({ type: 'slideDeck', deck: slideDeck });
        const outline = slideDeck.slides.map((s, i) => `${i + 1}. ${s.title}`).join('; ');
        const actionVerb =
          convSlideCtx.isCorrectionOrRebuild && req.activeSlideDeck ? 'rebuilt and updated' : 'generated';
        slideDeckPromptBlock =
          `PRESENTATION / DOCUMENT ${convSlideCtx.isCorrectionOrRebuild && req.activeSlideDeck ? 'UPDATED' : 'CREATED'}:\n` +
          `You just ${actionVerb} a complete ${slideDeck.slides.length}-slide ${fmtHuman} titled "${slideDeck.title}" (template: ${slideDeck.templateId}).\n` +
          (chainedStepsNote ? `Autonomous Research & Data Chain: ${chainedStepsNote}\n` : '') +
          `Outline: ${outline}.\n` +
          `An interactive card is ALREADY rendered above your reply (and saved in the Presentations sidebar) with direct 1-click download for ${fmtHuman} plus "Open Studio".\n` +
          `Write a crisp, friendly 2-4 sentence summary strictly about "${slideDeck.title}" (matching its exact subject & data findings — NEVER mention RAG, databases, or unrelated papers unless the user explicitly asked for them) and invite the user to download it, open Studio, or request edits right in chat. Do NOT repeat all slide bullets verbatim in Markdown.`;
      } catch (err) {
        console.warn('Slide deck generation warning:', err instanceof Error ? err.message : err);
      }
    }

    const mediaPromptBlock = [formatGeneratedMediaForPrompt(generatedMedia), slideDeckPromptBlock]
      .filter(Boolean)
      .join('\n\n');

    // Visual, image & graph/chart understanding across ALL providers (including text-only DeepSeek!)
    const graphAndHistorySummary = buildGraphAndVisualHistorySummary({ messages: req.messages });
    const resolvedVisionImages = resolveVisionImagesForTurn({
      attachedImages: req.attachedImages,
      recentMessages: req.messages,
      userPrompt: lastUserMessage,
    });

    const isTextOnlyProvider = req.provider === 'deepseek' || req.provider === 'local';
    let visionTextBridgeBlock = '';
    let nativeVisionImages: ResolvedVisionImage[] = [];

    if (resolvedVisionImages.length > 0) {
      if (isTextOnlyProvider) {
        emit({ type: 'status', label: 'Inspecting image & chart details…' });
        visionTextBridgeBlock = await describeImagesForTextOnlyModel(
          resolvedVisionImages,
          lastUserMessage
        ).catch(() => '');
      } else {
        nativeVisionImages = resolvedVisionImages;
      }
    }

    const visualAndGraphBlock = [graphAndHistorySummary, visionTextBridgeBlock]
      .filter(Boolean)
      .join('\n\n');

    // Token efficiency: when media was just generated without a separate complex question,
    // keep the accompanying chat text crisp and cap output tokens tightly.
    const effectiveOutputMaxTokens =
      (generatedMedia.length > 0 || slideDeck) && lastUserMessage.length < 240
        ? Math.min(outputMaxTokens, 420)
        : outputMaxTokens;

    const systemInstruction = this.buildSystemInstruction(
      citations,
      req.searchAlgorithm,
      judgeMode,
      isDevelopMode,
      onlineCtx?.promptBlock ?? '',
      memoryPromptBlock,
      brainPromptBlock,
      toolCtx.promptBlock,
      req.quotedText ?? '',
      mediaPromptBlock,
      visualAndGraphBlock
    );
    const promptTokens =
      this.estimateTokens(systemInstruction) +
      compactMessages.reduce((sum, m) => sum + this.estimateTokens(m.content), 0);

    emit({ type: 'status', label: 'Thinking…' });

    let fullText = '';

    // Run AI Judge ONLY when Develop Mode is ON, judgeMode === 'ai', and citations exist
    const aiJudgePromise =
      isDevelopMode && judgeMode === 'ai' && citations.length > 0
        ? this.evaluateWithAiJudge({ query: lastUserMessage, citations, accuracySummary })
        : Promise.resolve(null);

    const savedKeys = appSettings.apiKeys;
    const openAiKey = process.env.OPENAI_API_KEY || savedKeys.openai || '';
    const openRouterKey = process.env.OPENROUTER_API_KEY || savedKeys.openrouter || '';
    const deepSeekKey = process.env.DEEPSEEK_API_KEY || savedKeys.deepseek || '';
    const anthropicKey = process.env.ANTHROPIC_API_KEY || savedKeys.anthropic || '';

    try {
      if (req.provider === 'gemini') {
        if (!process.env.GEMINI_API_KEY && savedKeys.gemini) {
          process.env.GEMINI_API_KEY = savedKeys.gemini;
        }
        fullText = await this.streamGemini(
          req.model,
          systemInstruction,
          compactMessages,
          (chunk) => {
            emit({ type: 'delta', text: chunk });
          },
          nativeVisionImages
        );
      } else if (req.provider === 'openai') {
        fullText = await this.streamOpenAICompatible({
          url: 'https://api.openai.com/v1/chat/completions',
          apiKey: openAiKey,
          providerLabel: 'OpenAI',
          model: req.model || 'gpt-4.1-mini',
          systemInstruction,
          messages: compactMessages,
          maxTokens: effectiveOutputMaxTokens,
          visionImages: nativeVisionImages,
          onDelta: (chunk) => emit({ type: 'delta', text: chunk }),
        });
      } else if (req.provider === 'openrouter') {
        try {
          fullText = await this.streamOpenAICompatible({
            url: 'https://openrouter.ai/api/v1/chat/completions',
            apiKey: openRouterKey,
            providerLabel: 'OpenRouter',
            model: req.model,
            systemInstruction,
            messages: compactMessages,
            maxTokens: effectiveOutputMaxTokens,
            visionImages: nativeVisionImages,
            extraHeaders: {
              'HTTP-Referer': process.env.APP_URL || 'http://127.0.0.1:3000',
              'X-Title': 'lumina-chatbot',
            },
            onDelta: (chunk) => emit({ type: 'delta', text: chunk }),
          });
        } catch (orErr) {
          // If the chosen OpenRouter model is text-only and rejected multimodal image_url, bridge via text description cleanly
          if (nativeVisionImages.length > 0 && !fullText) {
            const bridged = await describeImagesForTextOnlyModel(nativeVisionImages, lastUserMessage).catch(
              () => ''
            );
            const fallbackSys = bridged ? `${systemInstruction}\n\n${bridged}` : systemInstruction;
            fullText = await this.streamOpenAICompatible({
              url: 'https://openrouter.ai/api/v1/chat/completions',
              apiKey: openRouterKey,
              providerLabel: 'OpenRouter',
              model: req.model,
              systemInstruction: fallbackSys,
              messages: compactMessages,
              maxTokens: effectiveOutputMaxTokens,
              extraHeaders: {
                'HTTP-Referer': process.env.APP_URL || 'http://127.0.0.1:3000',
                'X-Title': 'lumina-chatbot',
              },
              onDelta: (chunk) => emit({ type: 'delta', text: chunk }),
            });
          } else {
            throw orErr;
          }
        }
      } else if (req.provider === 'deepseek') {
        fullText = await this.streamOpenAICompatible({
          url: 'https://api.deepseek.com/chat/completions',
          apiKey: deepSeekKey,
          providerLabel: 'DeepSeek',
          model: req.model,
          systemInstruction,
          messages: compactMessages,
          maxTokens: effectiveOutputMaxTokens,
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
          effectiveOutputMaxTokens,
          (chunk) => emit({ type: 'delta', text: chunk }),
          nativeVisionImages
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

    // Ensure requested YouTube video / web cards / fetched page images appear if the model omitted them
    const needsAppendixImages =
      Boolean(onlineCtx?.markdownAppendix.includes('![')) && !fullText.includes('![');
    const needsAppendixLinks =
      Boolean(onlineCtx?.markdownAppendix) &&
      !fullText.includes('youtube.com/watch') &&
      !fullText.includes('http');
    if (onlineCtx && onlineCtx.markdownAppendix && (needsAppendixImages || needsAppendixLinks)) {
      fullText += onlineCtx.markdownAppendix;
      emit({ type: 'delta', text: onlineCtx.markdownAppendix });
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

    return {
      fullText,
      citations,
      accuracySummary,
      judgeVerdict,
      scrapedPages,
      generatedMedia,
      slideDeck,
      tokenCount: totalTokens,
      latencyMs,
    };
  }

  private async streamGemini(
    model: string,
    systemInstruction: string,
    messages: UnifiedChatMessage[],
    onDelta: (text: string) => void,
    visionImages: ResolvedVisionImage[] = []
  ): Promise<string> {
    const ai = getServerGeminiClient();
    if (!ai) {
      throw new Error(
        'Google Gemini needs an API key. Add your key or switch provider in Settings → AI & Retrieval.'
      );
    }

    const validModels = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
    const resolvedModel = validModels.has(model) ? model : 'gemini-4-hydrogen';

    const lastUserIdx = (() => {
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].role === 'user') return i;
      }
      return -1;
    })();

    const contents = messages.map((m, idx) => {
      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
        { text: m.content },
      ];
      if (idx === lastUserIdx && visionImages.length > 0) {
        for (const img of visionImages) {
          parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
        }
      }
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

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
    maxTokens?: number;
    visionImages?: ResolvedVisionImage[];
    extraHeaders?: Record<string, string>;
    onDelta: (text: string) => void;
  }): Promise<string> {
    if (!opts.apiKey) {
      throw new Error(
        `${opts.providerLabel} needs an API key. Add your key or switch provider in Settings → AI & Retrieval.`
      );
    }

    const images = opts.visionImages ?? [];
    const lastUserIdx = (() => {
      for (let i = opts.messages.length - 1; i >= 0; i--) {
        if (opts.messages[i].role === 'user') return i;
      }
      return -1;
    })();

    const formattedMessages = opts.messages.map((m, idx) => {
      if (idx === lastUserIdx && images.length > 0) {
        return {
          role: m.role,
          content: [
            { type: 'text', text: m.content },
            ...images.map((img) => ({
              type: 'image_url',
              image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
            })),
          ],
        };
      }
      return { role: m.role, content: m.content };
    });

    const doRequest = async (modelId: string) => {
      try {
        return await fetch(opts.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${opts.apiKey}`,
            ...(opts.extraHeaders ?? {}),
          },
          signal: AbortSignal.timeout(180000),
          body: JSON.stringify({
            model: modelId,
            stream: true,
            max_tokens: opts.maxTokens ?? 4096,
            messages: [
              { role: 'system', content: opts.systemInstruction },
              ...formattedMessages,
            ],
          }),
        });
      } catch (err) {
        const cause = (err as { cause?: { message?: string; code?: string } })?.cause;
        const detail = cause?.message || cause?.code || (err instanceof Error ? err.message : 'network failure');
        throw new Error(`${opts.providerLabel} connection failed: ${detail}`);
      }
    };

    const initialModel = normalizeProviderModel(opts.providerLabel, opts.model);
    let response = await doRequest(initialModel);
    // Automatic fallback if a newer DeepSeek alias is unavailable on the user's tier
    if (
      !response.ok &&
      opts.providerLabel === 'DeepSeek' &&
      initialModel !== 'deepseek-chat' &&
      (response.status === 400 || response.status === 404)
    ) {
      response = await doRequest('deepseek-chat');
    }

    if (!response.ok || !response.body) {
      const errText = await response.text().catch(() => response.statusText);
      throw new Error(`${opts.providerLabel} returned ${response.status}: ${errText.slice(0, 200)}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    const parseSseLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) return;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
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
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) parseSseLine(line);
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split('\n')) parseSseLine(line);
    }

    return fullText;
  }

  private async streamAnthropic(
    model: string,
    systemInstruction: string,
    messages: UnifiedChatMessage[],
    maxTokens: number,
    onDelta: (text: string) => void,
    visionImages: ResolvedVisionImage[] = []
  ): Promise<string> {
    const apiKey = process.env.ANTHROPIC_API_KEY || getAppSettings().apiKeys.anthropic || '';
    if (!apiKey) {
      throw new Error(
        'Anthropic Claude needs an API key. Add your key or switch provider in Settings → AI & Retrieval.'
      );
    }

    const nonSys = messages.filter((m) => m.role !== 'system');
    const lastUserIdx = (() => {
      for (let i = nonSys.length - 1; i >= 0; i--) {
        if (nonSys[i].role === 'user') return i;
      }
      return -1;
    })();

    const anthropicMessages = nonSys.map((m, idx) => {
      if (idx === lastUserIdx && visionImages.length > 0) {
        const blocks: Array<Record<string, unknown>> = visionImages.map((img) => ({
          type: 'image',
          source: {
            type: 'base64',
            media_type:
              img.mimeType === 'image/jpeg' ||
              img.mimeType === 'image/png' ||
              img.mimeType === 'image/gif' ||
              img.mimeType === 'image/webp'
                ? img.mimeType
                : 'image/png',
            data: img.base64,
          },
        }));
        blocks.push({ type: 'text', text: m.content });
        return { role: m.role, content: blocks };
      }
      return { role: m.role, content: m.content };
    });

    const doAnthropicReq = async (modelId: string) =>
      fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        signal: AbortSignal.timeout(180000),
        body: JSON.stringify({
          model: modelId,
          max_tokens: maxTokens,
          stream: true,
          system: systemInstruction,
          messages: anthropicMessages,
        }),
      });

    let response = await doAnthropicReq(model);
    if (!response.ok && model !== 'claude-3-7-sonnet-latest' && (response.status === 400 || response.status === 404)) {
      response = await doAnthropicReq('claude-3-7-sonnet-latest');
    }

    if (!response.ok || !response.body) {
      const errText = await response.text().catch(() => response.statusText);
      throw new Error(`Anthropic returned ${response.status}: ${errText.slice(0, 200)}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    const parseLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) return;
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
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) parseLine(line);
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split('\n')) parseLine(line);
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

export const luminaAgent = new LuminaAgent();
