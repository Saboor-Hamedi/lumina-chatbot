import type { SlideDeckDocument } from '../lumina-slides/slideTypes';

export type SearchAlgorithm = 'hybrid' | 'semantic' | 'bm25' | 'keyword' | 'rrf';

export type AIProviderId = 'gemini' | 'openai' | 'openrouter' | 'deepseek' | 'anthropic' | 'local';

export type LocalInferenceEngine = 'llama.cpp' | 'ollama' | 'candle' | 'lumina-extractive';

export type ThemeMode = 'system' | 'light' | 'dark';

export type UiDensity = 'comfortable' | 'compact';

export type FontScale = 'sm' | 'md' | 'lg';

export type ShellAccent = 'ocean' | 'indigo' | 'emerald' | 'amber' | 'slate';

export type JudgeMode = 'ai' | 'human';

export interface SearchResultItem {
  docId: number;
  paperId: number | null;
  paperTitle: string | null;
  arxivId: string | null;
  content: string;
  rawContent: string;
  score: number;
  // Always-populated side-by-side decomposed metrics for Retrieval Analytics
  rrfScore: number;
  lexicalWeight: number;
  vectorSimilarity: number;
  semanticScore?: number;
  bm25Score?: number;
  ftsScore?: number;
  matchedTerms: string[];
  rankDense: number | null;
  rankLexical: number | null;
  rankRrf: number | null;
  language: string;
  chunkIndex: number;
  pageNumber: number | null;
  createdAt: string;
}

export interface AlgorithmAccuracyRow {
  algorithm: SearchAlgorithm;
  label: string;
  accuracyScore: number;
  topDocId: number | null;
  topScore: number;
  meanScore: number;
  termCoverage: number;
  resultCount: number;
}

export interface AlgorithmAccuracySummary {
  bestAlgorithm: SearchAlgorithm;
  bestLabel: string;
  reason: string;
  rankings: AlgorithmAccuracyRow[];
}

export interface JudgeVerdict {
  judgeType: JudgeMode;
  winnerDocId: number;
  winnerIndex: number;
  paperTitle: string;
  quotedResult: string;
  rationale: string;
  bestAlgorithmForWinner: SearchAlgorithm;
  judgedAt: string;
}

export interface SearchExecutionStats {
  algorithm: SearchAlgorithm;
  latencyMs: number;
  totalCandidates: number;
  returned: number;
  semanticCount: number;
  bm25Count: number;
  ftsCount: number;
  alpha: number;
  embeddingEngine: 'fast-local-384' | 'gemini-embedding-2';
  accuracySummary?: AlgorithmAccuracySummary;
}

export interface SearchResponsePayload {
  query: string;
  results: SearchResultItem[];
  stats: SearchExecutionStats;
}

export interface AlgorithmComparisonEntry {
  algorithm: SearchAlgorithm;
  label: string;
  latencyMs: number;
  resultCount: number;
  topScore: number;
  avgScore: number;
  results: SearchResultItem[];
}

export interface AlgorithmComparisonReport {
  query: string;
  alpha: number;
  entries: AlgorithmComparisonEntry[];
  jaccardMatrix: Record<string, Record<string, number>>;
}

export interface ArxivPaper {
  arxivId: string;
  title: string;
  authors: string[];
  abstract: string;
  categories: string[];
  faculty: string;
  publishedAt: string;
  pdfUrl: string;
  landingUrl?: string;
  source?: 'arxiv' | 'openalex' | 'semanticscholar';
  citationCount?: number;
  venue?: string;
  doi?: string;
  ingested?: boolean;
  chunkCount?: number;
  paperDbId?: number;
}

export interface PaperRecord {
  id: number;
  arxivId: string;
  title: string;
  authors: string;
  abstract: string;
  faculty: string;
  categories: string;
  publishedAt: string | null;
  pdfUrl: string;
  chunkCount: number;
  ingestedAt: string;
  hasLocalPdf: boolean;
}

export interface IngestionSummary {
  paperId: number;
  arxivId: string;
  title: string;
  language: string;
  totalPages: number;
  chunksCreated: number;
  successfulInserts: number;
  skippedShort: number;
  noiseRemoved?: number;
  embeddingEngine: 'fast-local-384' | 'gemini-embedding-2';
  elapsedMs: number;
}

export interface ChatCitation {
  index: number;
  docId: number;
  paperId: number | null;
  paperTitle: string;
  arxivId: string | null;
  pageNumber: number | null;
  chunkIndex: number;
  score: number;
  rrfScore: number;
  lexicalWeight: number;
  vectorSimilarity: number;
  bm25RawScore: number;
  ftsRawScore: number;
  matchedTerms: string[];
  rankDense: number | null;
  rankLexical: number | null;
  rankRrf: number | null;
  algorithm: SearchAlgorithm;
  snippet: string;
}

export interface ChatSessionRecord {
  id: number;
  title: string;
  provider: AIProviderId;
  model: string;
  searchAlgorithm: SearchAlgorithm;
  alpha: number;
  pinned: boolean;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export type GeneratedMediaKind = 'image' | 'gif' | 'video';

export type MediaAspectRatio = '16:9' | '1:1' | '9:16' | '4:3';

export interface MediaGenerationRequest {
  kind: GeneratedMediaKind;
  aspectRatio?: MediaAspectRatio;
  enginePreference?: 'auto' | 'native' | 'studio';
  count?: number;
}

export interface AttachedImageInput {
  id: string;
  name: string;
  mimeType: string;
  /** Base64 data URL (data:image/...;base64,...) */
  dataUrl: string;
  width?: number;
  height?: number;
}

export interface GeneratedMediaItem {
  id: string;
  kind: GeneratedMediaKind;
  prompt: string;
  title: string;
  engine:
    | 'openai-image'
    | 'openai-sora'
    | 'openrouter-image'
    | 'openrouter-video'
    | 'lumina-storyboard-video'
    | 'lumina-visual-studio'
    | 'lumina-motion-studio';
  provider: AIProviderId;
  model: string;
  mimeType: string;
  /** Served URL for native cached raster/MP4 outputs (e.g. /api/media/...) */
  url?: string;
  /** Real high-res AI storyboard keyframe URLs rendered as a smooth 60fps borderless Ken Burns cinema video */
  storyboardUrls?: string[];
  width: number;
  height: number;
  aspectRatio?: MediaAspectRatio;
  durationSec?: number;
  fps?: number;
  /** Deterministic Canvas 2D renderFrame(ctx, w, h, t, frame, totalFrames, L) body for sandboxed studio playback & real PNG/GIF/WebM export */
  motionScript?: string;
  /** Concise visual / scene description stored for follow-up agent understanding (not shown as overlay) */
  visualSummary?: string;
  /** Optional neutral studio note */
  note?: string;
  createdAt: string;
}

export interface ChatMessageRecord {
  id: number;
  sessionId: number;
  role: 'user' | 'assistant' | 'system';
  content: string;
  provider: AIProviderId | null;
  model: string | null;
  searchAlgorithm: SearchAlgorithm | null;
  tokenCount: number;
  latencyMs: number;
  citations: ChatCitation[];
  accuracySummary?: AlgorithmAccuracySummary | null;
  judgeVerdict?: JudgeVerdict | null;
  scrapedPages?: ScrapedPageMeta[];
  generatedMedia?: GeneratedMediaItem[];
  slideDeck?: SlideDeckDocument;
  quotedText?: string;
  createdAt: string;
}

export interface ScrapedPageMeta {
  url: string;
  finalUrl: string;
  title: string;
  siteName: string;
  description: string;
  wordCount: number;
  tablesCount: number;
  cleanMarkdown: string;
  duckdbTableSql?: string;
  scrapeStrategy?: string;
  savedPaperId?: number;
}

export interface ProviderStatusInfo {
  id: AIProviderId;
  name: string;
  description: string;
  configured: boolean;
  isOfflineCapable: boolean;
  models: { id: string; label: string; contextWindow: string }[];
  oauthConnectUrl?: string;
}

export interface LocalModelSpec {
  id: string;
  repoId: string;
  name: string;
  family: string;
  parameters: string;
  quantizations: string[];
  selectedQuantization: string;
  sizeGb: string;
  description: string;
  installed: boolean;
  source: 'curated' | 'huggingface' | 'ollama';
  localFilePath?: string;
  downloads?: number;
}

export interface HuggingFaceModelResult {
  repoId: string;
  author: string;
  name: string;
  downloads: number;
  likes: number;
  tags: string[];
  lastModified: string;
  quantizations: string[];
  ggufFiles: { filename: string; sizeMb: number | null }[];
}

export interface LocalDownloadJob {
  id: string;
  repoId: string;
  modelName: string;
  filename: string;
  quantization: string;
  progress: number;
  status: 'queued' | 'downloading' | 'completed' | 'failed';
  sizeLabel: string;
  error?: string;
  updatedAt: string;
}

export interface LocalEngineConfig {
  activeEngine: LocalInferenceEngine;
  activeModelId: string;
  endpointUrl: string;
  contextLength: number;
  gpuLayers: number;
  threads: number;
  offlineRagStrict: boolean;
}

export interface DatabaseExtensionCheck {
  name: string;
  installed: boolean;
  version: string | null;
  required: boolean;
  installHint: string;
}

export interface LocalPostgresTarget {
  host: string;
  port: number;
  user: string;
  databaseName: string;
}

export interface DatabaseMigrationReport {
  connected: boolean;
  connectionMode: 'local-postgres' | 'sandbox-postgres';
  hostLabel: string;
  databaseName: string;
  targetDatabaseName: string;
  notice?: string;
  extensions: DatabaseExtensionCheck[];
  missingRequiredExtensions: string[];
  tablesVerified: string[];
  migrationsApplied: string[];
  documentCount: number;
  embeddingCount: number;
  paperCount: number;
  checkedAt: string;
}

export interface PostgresDatabaseInfo {
  name: string;
  sizeLabel: string;
  isCurrent: boolean;
}

export interface PostgresDatabasesPayload {
  reachable: boolean;
  hostLabel: string;
  activeHost?: string;
  activePort?: number;
  activeUser?: string;
  activeDatabase: string | null;
  requestedDatabase: string;
  exists: boolean;
  databases: PostgresDatabaseInfo[];
  error?: string;
}

export interface SearchLogRecord {
  id: number;
  query: string;
  searchType: string;
  topK: number;
  resultsCount: number;
  latencyMs: number;
  alpha: number | null;
  createdAt: string;
}
