import { GoogleGenAI } from '@google/genai';
import { getAppSettings } from './appSettingsStore.ts';
import { extractMeaningfulTokens, normalizeContent } from './textPipeline.ts';

export const EMBEDDING_DIM = 384;

export type EmbeddingEngineKind = 'fast-local-384' | 'gemini-embedding-2';

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';

// High-speed bounded LRU cache for sub-millisecond query & chunk embeddings
const MAX_CACHE_ENTRIES = 1024;
const embeddingCache = new Map<string, number[]>();

function getCachedEmbedding(key: string): number[] | undefined {
  const hit = embeddingCache.get(key);
  if (!hit) return undefined;
  // Refresh recency
  embeddingCache.delete(key);
  embeddingCache.set(key, hit);
  return hit;
}

function setCachedEmbedding(key: string, vec: number[]) {
  if (embeddingCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = embeddingCache.keys().next().value;
    if (oldestKey !== undefined) embeddingCache.delete(oldestKey);
  }
  embeddingCache.set(key, vec);
}

export function clearEmbeddingCache() {
  embeddingCache.clear();
}

export function getServerGeminiClient(): GoogleGenAI | null {
  const envKey = process.env.GEMINI_API_KEY;
  const apiKey =
    (envKey && envKey !== 'MY_GEMINI_API_KEY' ? envKey : '') ||
    getAppSettings().apiKeys.gemini;
  if (!apiKey) return null;
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedGeminiClient;
}

/**
 * Lightweight suffix stemmer so morphological variants map cleanly to the same semantic axis
 * (e.g. retrieval/retrieve/retrieving, embeddings/embedding/embed, ranking/rank/ranked).
 */
function lightStem(word: string): string {
  if (word.length <= 4) return word;
  if (word.endsWith('ization')) return word.slice(0, -7) + 'ize';
  if (word.endsWith('ational')) return word.slice(0, -7) + 'ate';
  if (word.endsWith('fulness')) return word.slice(0, -7);
  if (word.endsWith('ousness')) return word.slice(0, -7);
  if (word.endsWith('iveness')) return word.slice(0, -7);
  if (word.endsWith('biliti')) return word.slice(0, -6) + 'ble';
  if (word.endsWith('ment')) return word.slice(0, -4);
  if (word.endsWith('ness')) return word.slice(0, -4);
  if (word.endsWith('tion')) return word.slice(0, -4) + 't';
  if (word.endsWith('sion')) return word.slice(0, -4) + 's';
  if (word.endsWith('ing') && word.length > 5) return word.slice(0, -3);
  if (word.endsWith('ied') && word.length > 4) return word.slice(0, -3) + 'y';
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y';
  if (word.endsWith('ed') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('er') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('ly') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('al') && word.length > 5) return word.slice(0, -2);
  if (word.endsWith('es') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 4) return word.slice(0, -1);
  return word;
}

/**
 * Lightweight domain acronym & concept bridge so short queries like "what is rag"
 * or "bm25 vs hnsw" land in the exact semantic neighborhood of full academic phrasing
 * with zero external model download and <0.2ms execution time.
 */
const CONCEPT_EXPANSIONS: Record<string, string[]> = {
  rag: ['retrieval', 'augmented', 'generation', 'parametric', 'nonparametric', 'ground'],
  bm25: ['okapi', 'lexical', 'sparse', 'term', 'frequency', 'saturation', 'keyword'],
  rrf: ['reciprocal', 'rank', 'fusion', 'ranking', 'combine', 'hybrid'],
  hnsw: ['hierarchical', 'navigable', 'small', 'world', 'graph', 'nearest', 'neighbor', 'ann', 'pgvector'],
  ann: ['approximate', 'nearest', 'neighbor', 'hnsw', 'vector'],
  fts: ['full', 'text', 'search', 'tsvector', 'gin', 'lexical', 'keyword'],
  llm: ['large', 'language', 'model', 'transformer', 'generation'],
  nlp: ['natural', 'language', 'processing', 'text'],
  pgvector: ['postgresql', 'vector', 'cosine', 'hnsw', 'embedding', 'dense'],
  dense: ['vector', 'semantic', 'embedding', 'cosine', 'neural'],
  sparse: ['lexical', 'bm25', 'keyword', 'fts', 'term'],
  hybrid: ['fusion', 'lexical', 'dense', 'vector', 'bm25', 'rrf', 'combine'],
  embedding: ['vector', 'semantic', 'representation', 'cosine', 'dense'],
  retrieval: ['search', 'ranking', 'rag', 'document', 'passage', 'query'],
  rerank: ['fusion', 'rrf', 'ranking', 'score', 'hybrid'],
  semantic: ['dense', 'vector', 'meaning', 'embedding', 'cosine'],
  lexical: ['sparse', 'bm25', 'keyword', 'term', 'fts'],
};

/**
 * Fast, collision-resistant FNV-1a 32-bit hash
 */
function fnv1a32(str: string, seed = 2166136261): number {
  let hash = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Sanitizes NaN/Inf values and L2-normalizes a 384-d vector (mirrors search_queries.py)
 */
export function sanitizeAndNormalizeVector(vec: ArrayLike<number>): number[] {
  const clean = new Array<number>(EMBEDDING_DIM);
  let normSq = 0;

  for (let i = 0; i < EMBEDDING_DIM; i++) {
    const raw = vec[i] ?? 0;
    const val = Number.isFinite(raw) ? raw : 0;
    clean[i] = val;
    normSq += val * val;
  }

  const norm = Math.sqrt(normSq);
  if (norm > 1e-12) {
    const invNorm = 1 / norm;
    for (let i = 0; i < EMBEDDING_DIM; i++) {
      clean[i] = Math.round(clean[i] * invNorm * 1_000_000) / 1_000_000;
    }
  }
  return clean;
}

function projectFeature(buf: Float32Array, feature: string, weight: number, seedA: number, seedB: number) {
  const h1 = fnv1a32(feature, seedA);
  const h2 = fnv1a32(feature, seedB);
  buf[h1 % EMBEDDING_DIM] += ((h1 & 1) === 0 ? 1 : -1) * weight;
  buf[h2 % EMBEDDING_DIM] += ((h2 & 1) === 0 ? 1 : -1) * (weight * 0.65);
}

/**
 * Robust, Lightweight, Sub-Millisecond 384-d Semantic Embedding Engine (`fast-local-384`)
 *
 * Uses Float32Array accumulation with:
 *  - Noise-stripped, stopword-filtered meaningful tokens
 *  - Lightweight morphological stemming
 *  - Sublinear TF saturation (1 + ln(tf)) to prevent single-word dominance
 *  - Domain acronym & concept semantic bridges (e.g., "rag" <-> "retrieval augmented generation")
 *  - Multi-scale word unigrams, word bigrams, and character 3-4 grams
 *  - Strict L2 unit normalization for PostgreSQL pgvector cosine (`<=>`) HNSW indexing
 */
export function computeFastLocalEmbedding384(text: string): number[] {
  const cacheKey = `fast384:${normalizeContent(text)}`;
  const cached = getCachedEmbedding(cacheKey);
  if (cached) return cached;

  const buf = new Float32Array(EMBEDDING_DIM);
  const tokens = extractMeaningfulTokens(text);
  if (tokens.length === 0) {
    return new Array<number>(EMBEDDING_DIM).fill(0);
  }

  // Count stemmed term frequencies for sublinear TF weighting
  const termCounts = new Map<string, number>();
  const stemmedSequence: string[] = [];

  for (const tok of tokens) {
    const stem = lightStem(tok);
    stemmedSequence.push(stem);
    termCounts.set(stem, (termCounts.get(stem) ?? 0) + 1);
  }

  // 1. Stemmed word unigrams with sublinear TF + concept expansion
  for (const [stem, count] of termCounts.entries()) {
    const tfWeight = 1 + Math.log(count);
    projectFeature(buf, `s1:${stem}`, tfWeight * 1.25, 2166136261, 374761393);

    // Concept/acronym semantic projection (bridges e.g. "rag" -> "retrieval augmented generation")
    const expansions = CONCEPT_EXPANSIONS[stem];
    if (expansions) {
      for (const exp of expansions) {
        const expStem = lightStem(exp);
        projectFeature(buf, `s1:${expStem}`, tfWeight * 0.62, 2166136261, 374761393);
      }
    }

    // Character trigrams for typo/morphology robustness (bounded for speed)
    if (stem.length >= 3 && stem.length <= 18) {
      const padded = `<${stem}>`;
      for (let j = 0; j <= padded.length - 3; j++) {
        const tri = padded.slice(j, j + 3);
        const ht = fnv1a32(`c3:${tri}`, 1274126177);
        buf[ht % EMBEDDING_DIM] += ((ht & 1) === 0 ? 1 : -1) * (0.28 * tfWeight);
      }
    }
  }

  // 2. Phrase bigrams & skip-bigrams (captures "retrieval augmented", "rank fusion", "nearest neighbor")
  for (let i = 0; i < stemmedSequence.length - 1; i++) {
    const bg = `${stemmedSequence[i]}_${stemmedSequence[i + 1]}`;
    projectFeature(buf, `bg:${bg}`, 0.9, 668265263, 2246822519);
  }

  const normalized = sanitizeAndNormalizeVector(buf);
  setCachedEmbedding(cacheKey, normalized);
  return normalized;
}

// Keep backward-compatible alias
export const computeOfflineEmbedding384 = computeFastLocalEmbedding384;

/**
 * Generates consistent 384-d embeddings.
 * Defaults to the lightweight, sub-millisecond `fast-local-384` engine so ingestion and
 * retrieval always share an identical vector space with zero network latency and 100% offline reliability.
 */
export async function generateEmbeddings384(
  texts: string[],
  useCloudGeminiEmbedding = false
): Promise<{ vectors: number[][]; engine: EmbeddingEngineKind }> {
  if (texts.length === 0) {
    return { vectors: [], engine: 'fast-local-384' };
  }

  const normalizedTexts = texts.map((t) => normalizeContent(t) || 'empty');

  if (useCloudGeminiEmbedding) {
    const ai = getServerGeminiClient();
    if (ai) {
      try {
        const batchSize = 32;
        const allVectors: number[][] = [];
        for (let i = 0; i < normalizedTexts.length; i += batchSize) {
          const batch = normalizedTexts.slice(i, i + batchSize);
          const result = await ai.models.embedContent({
            model: 'gemini-embedding-2',
            contents: batch,
            config: {
              outputDimensionality: EMBEDDING_DIM,
            },
          });
          const embeddings = result.embeddings ?? [];
          if (embeddings.length !== batch.length) {
            throw new Error('Unexpected embedding batch length');
          }
          for (const emb of embeddings) {
            allVectors.push(sanitizeAndNormalizeVector(emb.values ?? []));
          }
        }
        return { vectors: allVectors, engine: 'gemini-embedding-2' };
      } catch (err) {
        console.warn(
          'Cloud Gemini embedding unavailable; using fast-local-384:',
          err instanceof Error ? err.message : err
        );
      }
    }
  }

  return {
    vectors: normalizedTexts.map((t) => computeFastLocalEmbedding384(t)),
    engine: 'fast-local-384',
  };
}

export function formatPgVector(vec: number[]): string {
  return `[${vec.map((v) => (Number.isFinite(v) ? v : 0)).join(',')}]`;
}
