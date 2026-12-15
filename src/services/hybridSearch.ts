import { pool, db, isDatabaseAvailable } from '../db/index.ts';
import { memoryStore } from '../db/memoryStore.ts';
import { searchLogs } from '../db/schema.ts';
import { bm25Engine } from './bm25Engine.ts';
import {
  clearEmbeddingCache,
  computeFastLocalEmbedding384,
  formatPgVector,
  generateEmbeddings384,
  type EmbeddingEngineKind,
} from './embeddings.ts';
import {
  cleanSearchQuery,
  cleanText,
  extractMeaningfulTokens,
  normalizeContent,
} from './textPipeline.ts';
import type {
  AlgorithmAccuracyRow,
  AlgorithmAccuracySummary,
  AlgorithmComparisonEntry,
  AlgorithmComparisonReport,
  SearchAlgorithm,
  SearchResponsePayload,
  SearchResultItem,
} from '../types/lumina.ts';

const DEFAULT_SEMANTIC_THRESHOLD = 0.04;
const RRF_K = 60;

interface RawCandidate {
  docId: number;
  paperId: number | null;
  paperTitle: string | null;
  arxivId: string | null;
  content: string;
  rawContent: string;
  language: string;
  chunkIndex: number;
  pageNumber: number | null;
  createdAt: string;
  vectorSimilarity: number;
  bm25Normalized: number;
  bm25Raw: number;
  ftsRaw: number;
  rankDense: number | null;
  rankBm25: number | null;
  rankFts: number | null;
}

function extractMatchedTerms(query: string, content: string): string[] {
  const qTokens = Array.from(new Set(extractMeaningfulTokens(query)));
  const normDoc = normalizeContent(content);
  return qTokens.filter((t) => normDoc.includes(t)).slice(0, 8);
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i++) dot += a[i] * b[i];
  return Math.max(0, Math.min(1, dot));
}

/**
 * Algorithm 1: Dense Vector Semantic Search (pgvector cosine similarity with fast-local-384)
 */
async function runDenseVectorSearch(
  query: string,
  topK: number,
  threshold = DEFAULT_SEMANTIC_THRESHOLD,
  useCloudGeminiEmbedding = false
): Promise<{
  rows: {
    docId: number;
    paperId: number | null;
    paperTitle: string | null;
    arxivId: string | null;
    content: string;
    rawContent: string;
    similarity: number;
    language: string;
    chunkIndex: number;
    pageNumber: number | null;
    createdAt: string;
  }[];
  engine: EmbeddingEngineKind;
}> {
  const { vectors, engine } = await generateEmbeddings384([query], useCloudGeminiEmbedding);
  const queryVec = vectors[0];

  if (!(await isDatabaseAvailable())) {
    const paperMap = new Map(memoryStore.papers.map((p) => [p.id, p]));
    const scored = memoryStore.documents
      .map((d) => {
        const vec = memoryStore.embeddings.get(d.id);
        const similarity = vec ? cosineSimilarity(queryVec, vec) : 0;
        const paper = d.paperId ? paperMap.get(d.paperId) : undefined;
        return {
          docId: d.id,
          paperId: d.paperId,
          paperTitle: paper?.title ?? null,
          arxivId: paper?.arxivId ?? null,
          content: d.content,
          rawContent: d.rawContent ?? d.content,
          similarity,
          language: d.language,
          chunkIndex: d.chunkIndex,
          pageNumber: d.pageNumber,
          createdAt: d.createdAt.toISOString(),
        };
      })
      .filter((r) => r.similarity >= threshold)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, Math.max(topK * 3, 18));
    return { rows: scored, engine };
  }

  const vecStr = formatPgVector(queryVec);

  const sql = `
    SELECT
      d.id,
      d.paper_id,
      p.title AS paper_title,
      p.arxiv_id,
      d.content,
      COALESCE(d.raw_content, d.content) AS raw_content,
      (1 - (e.embedding <=> $1::vector)) AS similarity,
      COALESCE(d.language, 'en') AS language,
      COALESCE(d.chunk_index, 0) AS chunk_index,
      d.page_number,
      d.created_at
    FROM document d
    INNER JOIN document_embedding e ON d.id = e.doc_id
    LEFT JOIN papers p ON d.paper_id = p.id
    WHERE (1 - (e.embedding <=> $1::vector)) >= $2
    ORDER BY similarity DESC
    LIMIT $3
  `;

  const res = await pool.query(sql, [vecStr, threshold, Math.max(topK * 3, 18)]);
  const rows = res.rows.map((row) => ({
    docId: Number(row.id),
    paperId: row.paper_id ? Number(row.paper_id) : null,
    paperTitle: row.paper_title ?? null,
    arxivId: row.arxiv_id ?? null,
    content: row.content ?? '',
    rawContent: row.raw_content ?? row.content ?? '',
    similarity: Math.max(0, Math.min(1, Number(row.similarity ?? 0))),
    language: row.language ?? 'en',
    chunkIndex: Number(row.chunk_index ?? 0),
    pageNumber: row.page_number !== null && row.page_number !== undefined ? Number(row.page_number) : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  }));

  return { rows, engine };
}

/**
 * Algorithm 2: PostgreSQL Full-Text Keyword Search (GIN content_tsvector + ts_rank)
 * Uses meaningful cleaned terms joined with OR fallback so natural questions like "what is rag" match cleanly.
 */
async function runPostgresFtsSearch(query: string, topK: number) {
  const meaningful = extractMeaningfulTokens(query);
  const cleanedQuery = meaningful.length > 0 ? meaningful.join(' ') : cleanSearchQuery(query);
  if (!cleanedQuery) return [];

  if (!(await isDatabaseAvailable())) {
    const terms = Array.from(new Set(meaningful.length > 0 ? meaningful : cleanedQuery.split(/\s+/)));
    const paperMap = new Map(memoryStore.papers.map((p) => [p.id, p]));
    return memoryStore.documents
      .map((d) => {
        const norm = normalizeContent(d.content);
        let hits = 0;
        for (const t of terms) {
          if (norm.includes(t)) hits++;
        }
        const score = terms.length > 0 ? hits / terms.length : 0;
        const paper = d.paperId ? paperMap.get(d.paperId) : undefined;
        return {
          docId: d.id,
          paperId: d.paperId,
          paperTitle: paper?.title ?? null,
          arxivId: paper?.arxivId ?? null,
          content: d.content,
          rawContent: d.rawContent ?? d.content,
          score,
          language: d.language,
          chunkIndex: d.chunkIndex,
          pageNumber: d.pageNumber,
          createdAt: d.createdAt.toISOString(),
        };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(topK * 3, 18));
  }

  const sql = `
    SELECT
      d.id,
      d.paper_id,
      p.title AS paper_title,
      p.arxiv_id,
      d.content,
      COALESCE(d.raw_content, d.content) AS raw_content,
      ts_rank(
        COALESCE(d.content_tsvector, to_tsvector('simple', d.content)),
        plainto_tsquery('simple', $1)
      ) AS score,
      COALESCE(d.language, 'en') AS language,
      COALESCE(d.chunk_index, 0) AS chunk_index,
      d.page_number,
      d.created_at
    FROM document d
    LEFT JOIN papers p ON d.paper_id = p.id
    WHERE COALESCE(d.content_tsvector, to_tsvector('simple', d.content)) @@ plainto_tsquery('simple', $1)
    ORDER BY score DESC
    LIMIT $2
  `;

  const res = await pool.query(sql, [cleanedQuery, Math.max(topK * 3, 18)]);
  return res.rows.map((row) => ({
    docId: Number(row.id),
    paperId: row.paper_id ? Number(row.paper_id) : null,
    paperTitle: row.paper_title ?? null,
    arxivId: row.arxiv_id ?? null,
    content: row.content ?? '',
    rawContent: row.raw_content ?? row.content ?? '',
    score: Number(row.score ?? 0),
    language: row.language ?? 'en',
    chunkIndex: Number(row.chunk_index ?? 0),
    pageNumber: row.page_number !== null && row.page_number !== undefined ? Number(row.page_number) : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
  }));
}

/**
 * Computes which of the 4 hybrid search algorithms is most accurate for the current query
 * by scoring top-1 consensus confidence, query-term coverage, dual-signal agreement (lexical + vector),
 * and mean top-K relevance.
 */
function computeAccuracySummary(
  query: string,
  enriched: Array<{
    c: RawCandidate;
    ftsNorm: number;
    lexicalWeight: number;
    rrfRaw: number;
    weightedHybrid: number;
  }>,
  maxRrfRaw: number,
  topK: number
): AlgorithmAccuracySummary {
  const qTokens = Array.from(new Set(extractMeaningfulTokens(query)));
  const tokenDenom = Math.max(1, qTokens.length);

  const specs: { id: SearchAlgorithm; label: string; scoreOf: (x: (typeof enriched)[number]) => number; include: (x: (typeof enriched)[number]) => boolean }[] = [
    {
      id: 'hybrid',
      label: 'Weighted Hybrid',
      scoreOf: (x) => x.weightedHybrid,
      include: () => true,
    },
    {
      id: 'rrf',
      label: 'RRF Fusion',
      scoreOf: (x) => (maxRrfRaw > 0 ? x.rrfRaw / maxRrfRaw : 0),
      include: () => true,
    },
    {
      id: 'semantic',
      label: 'Dense Vector',
      scoreOf: (x) => x.c.vectorSimilarity,
      include: (x) => x.c.rankDense !== null,
    },
    {
      id: 'bm25',
      label: 'BM25 Lexical',
      scoreOf: (x) => x.c.bm25Normalized,
      include: (x) => x.c.rankBm25 !== null,
    },
  ];

  const rankings: AlgorithmAccuracyRow[] = specs.map((spec) => {
    const list = enriched
      .filter(spec.include)
      .map((item) => ({ item, s: spec.scoreOf(item) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, topK);

    if (list.length === 0) {
      return {
        algorithm: spec.id,
        label: spec.label,
        accuracyScore: 0,
        topDocId: null,
        topScore: 0,
        meanScore: 0,
        termCoverage: 0,
        resultCount: 0,
      };
    }

    const top = list[0];
    const topMatches = extractMatchedTerms(query, top.item.c.content).length;
    const termCoverage = Math.min(1, topMatches / tokenDenom);
    const meanScore = list.reduce((sum, x) => sum + x.s, 0) / list.length;

    // Dual-modality agreement bonus: does top result have BOTH semantic vector support & lexical support?
    const dualSupport =
      (top.item.c.vectorSimilarity > 0.08 ? 0.5 : 0) + (top.item.lexicalWeight > 0.1 ? 0.5 : 0);
    const consensusRrf = maxRrfRaw > 0 ? top.item.rrfRaw / maxRrfRaw : 0;

    // Composite accuracy index in [0, 1]
    const accuracyScore = Number(
      Math.min(
        1,
        0.34 * top.s + 0.24 * consensusRrf + 0.22 * termCoverage + 0.12 * dualSupport + 0.08 * meanScore
      ).toFixed(4)
    );

    return {
      algorithm: spec.id,
      label: spec.label,
      accuracyScore,
      topDocId: top.item.c.docId,
      topScore: Number(top.s.toFixed(4)),
      meanScore: Number(meanScore.toFixed(4)),
      termCoverage: Number(termCoverage.toFixed(3)),
      resultCount: list.length,
    };
  });

  rankings.sort((a, b) => b.accuracyScore - a.accuracyScore);
  const best = rankings[0];
  const reason =
    best && best.resultCount > 0
      ? `${best.label} achieved the strongest combined accuracy (${(best.accuracyScore * 100).toFixed(1)}%) with doc #${best.topDocId} leading on top-1 score (${best.topScore.toFixed(3)}) and ${Math.round(best.termCoverage * 100)}% query-term coverage.`
      : 'No indexed documents matched this query yet.';

  return {
    bestAlgorithm: best?.algorithm ?? 'hybrid',
    bestLabel: best?.label ?? 'Weighted Hybrid',
    reason,
    rankings,
  };
}

/**
 * Unified Retrieval Pipeline that always computes side-by-side:
 *  - Vector Similarity Score (pgvector HNSW cosine with fast-local-384)
 *  - Lexical Match Weight (BM25 Okapi normalized + PG FTS ts_rank)
 *  - Reciprocal Rank Fusion (RRF, k=60)
 *  - Active algorithm primary score & ordering + 4-Algorithm Accuracy Winner
 */
export async function executeHybridSearch(params: {
  query: string;
  algorithm: SearchAlgorithm;
  topK?: number;
  alpha?: number;
  userId?: number | null;
  logQuery?: boolean;
  useCloudGeminiEmbedding?: boolean;
}): Promise<SearchResponsePayload> {
  const rawQuery = params.query.trim();
  const query = cleanSearchQuery(rawQuery) || rawQuery;
  const algorithm = params.algorithm;
  const topK = Math.min(100, Math.max(1, params.topK ?? 5));
  const alpha = Math.min(1, Math.max(0, params.alpha ?? 0.5));
  const start = performance.now();

  if (!query) {
    return {
      query: '',
      results: [],
      stats: {
        algorithm,
        latencyMs: 0,
        totalCandidates: 0,
        returned: 0,
        semanticCount: 0,
        bm25Count: 0,
        ftsCount: 0,
        alpha,
        embeddingEngine: 'fast-local-384',
      },
    };
  }

  const [semOut, bm25Hits, ftsRows] = await Promise.all([
    runDenseVectorSearch(query, topK, DEFAULT_SEMANTIC_THRESHOLD, Boolean(params.useCloudGeminiEmbedding)),
    bm25Engine.search(query, Math.max(topK * 3, 18)),
    runPostgresFtsSearch(query, topK),
  ]);

  const map = new Map<number, RawCandidate>();

  semOut.rows.forEach((r, idx) => {
    map.set(r.docId, {
      docId: r.docId,
      paperId: r.paperId,
      paperTitle: r.paperTitle,
      arxivId: r.arxivId,
      content: r.content,
      rawContent: r.rawContent,
      language: r.language,
      chunkIndex: r.chunkIndex,
      pageNumber: r.pageNumber,
      createdAt: r.createdAt,
      vectorSimilarity: r.similarity,
      bm25Normalized: 0,
      bm25Raw: 0,
      ftsRaw: 0,
      rankDense: idx + 1,
      rankBm25: null,
      rankFts: null,
    });
  });

  bm25Hits.forEach((hit, idx) => {
    const existing = map.get(hit.doc.docId);
    if (existing) {
      existing.bm25Normalized = hit.normalizedScore;
      existing.bm25Raw = hit.score;
      existing.rankBm25 = idx + 1;
    } else {
      map.set(hit.doc.docId, {
        docId: hit.doc.docId,
        paperId: hit.doc.paperId,
        paperTitle: hit.doc.paperTitle,
        arxivId: hit.doc.arxivId,
        content: hit.doc.content,
        rawContent: hit.doc.rawContent,
        language: hit.doc.language,
        chunkIndex: hit.doc.chunkIndex,
        pageNumber: hit.doc.pageNumber,
        createdAt: hit.doc.createdAt,
        vectorSimilarity: 0,
        bm25Normalized: hit.normalizedScore,
        bm25Raw: hit.score,
        ftsRaw: 0,
        rankDense: null,
        rankBm25: idx + 1,
        rankFts: null,
      });
    }
  });

  const maxFts = ftsRows[0]?.score || 1;
  ftsRows.forEach((r, idx) => {
    const existing = map.get(r.docId);
    if (existing) {
      existing.ftsRaw = r.score;
      existing.rankFts = idx + 1;
    } else {
      map.set(r.docId, {
        docId: r.docId,
        paperId: r.paperId,
        paperTitle: r.paperTitle,
        arxivId: r.arxivId,
        content: r.content,
        rawContent: r.rawContent,
        language: r.language,
        chunkIndex: r.chunkIndex,
        pageNumber: r.pageNumber,
        createdAt: r.createdAt,
        vectorSimilarity: 0,
        bm25Normalized: 0,
        bm25Raw: 0,
        ftsRaw: r.score,
        rankDense: null,
        rankBm25: null,
        rankFts: idx + 1,
      });
    }
  });

  // Compute unified side-by-side metrics for every candidate
  const enriched = Array.from(map.values()).map((c) => {
    const ftsNorm = maxFts > 0 ? Math.min(1, c.ftsRaw / maxFts) : 0;
    const lexicalWeight =
      c.bm25Normalized > 0 && ftsNorm > 0
        ? 0.7 * c.bm25Normalized + 0.3 * ftsNorm
        : Math.max(c.bm25Normalized, ftsNorm);

    const rrfRaw =
      (c.rankDense ? 1 / (RRF_K + c.rankDense) : 0) +
      (c.rankBm25 ? 1 / (RRF_K + c.rankBm25) : 0) +
      (c.rankFts ? 1 / (RRF_K + c.rankFts) : 0);

    const weightedHybrid = alpha * lexicalWeight + (1 - alpha) * c.vectorSimilarity;

    return {
      c,
      ftsNorm,
      lexicalWeight,
      rrfRaw,
      weightedHybrid,
    };
  });

  // Compute RRF ranks
  const byRrf = [...enriched].sort((a, b) => b.rrfRaw - a.rrfRaw);
  const rrfRankMap = new Map<number, number>();
  byRrf.forEach((item, idx) => rrfRankMap.set(item.c.docId, idx + 1));
  const maxRrfRaw = byRrf[0]?.rrfRaw || 1;

  const accuracySummary = computeAccuracySummary(query, enriched, maxRrfRaw, Math.min(10, topK));

  // Select & sort according to active algorithm
  const filteredAndSorted = enriched
    .filter((item) => {
      if (algorithm === 'semantic') return item.c.rankDense !== null;
      if (algorithm === 'bm25') return item.c.rankBm25 !== null;
      if (algorithm === 'keyword') return item.c.rankFts !== null;
      return true;
    })
    .map((item) => {
      const normalizedRrf = maxRrfRaw > 0 ? item.rrfRaw / maxRrfRaw : 0;
      let primaryScore = item.weightedHybrid;
      if (algorithm === 'semantic') primaryScore = item.c.vectorSimilarity;
      else if (algorithm === 'bm25') primaryScore = item.c.bm25Normalized;
      else if (algorithm === 'keyword') primaryScore = item.ftsNorm;
      else if (algorithm === 'rrf') primaryScore = normalizedRrf;

      const resultItem: SearchResultItem = {
        docId: item.c.docId,
        paperId: item.c.paperId,
        paperTitle: item.c.paperTitle,
        arxivId: item.c.arxivId,
        content: item.c.content,
        rawContent: item.c.rawContent,
        score: Number(primaryScore.toFixed(4)),
        rrfScore: Number(normalizedRrf.toFixed(4)),
        lexicalWeight: Number(item.lexicalWeight.toFixed(4)),
        vectorSimilarity: Number(item.c.vectorSimilarity.toFixed(4)),
        semanticScore: Number(item.c.vectorSimilarity.toFixed(4)),
        bm25Score: Number(item.c.bm25Raw.toFixed(4)),
        ftsScore: Number(item.c.ftsRaw.toFixed(4)),
        matchedTerms: extractMatchedTerms(query, item.c.content),
        rankDense: item.c.rankDense,
        rankLexical: item.c.rankBm25 ?? item.c.rankFts,
        rankRrf: rrfRankMap.get(item.c.docId) ?? null,
        language: item.c.language,
        chunkIndex: item.c.chunkIndex,
        pageNumber: item.c.pageNumber,
        createdAt: item.c.createdAt,
      };
      return resultItem;
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  const latencyMs = Number((performance.now() - start).toFixed(2));

  if (params.logQuery !== false) {
    try {
      if (!(await isDatabaseAvailable())) {
        memoryStore.addSearchLog({
          userId: params.userId ?? null,
          query,
          searchType: algorithm,
          topK,
          resultsCount: filteredAndSorted.length,
          latencyMs,
          alpha,
        });
      } else {
        await db.insert(searchLogs).values({
          userId: params.userId ?? null,
          query,
          searchType: algorithm,
          topK,
          resultsCount: filteredAndSorted.length,
          latencyMs,
          alpha,
        });
      }
    } catch (logErr) {
      console.warn('Search log persistence skipped:', logErr);
    }
  }

  return {
    query,
    results: filteredAndSorted,
    stats: {
      algorithm,
      latencyMs,
      totalCandidates: map.size,
      returned: filteredAndSorted.length,
      semanticCount: semOut.rows.length,
      bm25Count: bm25Hits.length,
      ftsCount: ftsRows.length,
      alpha,
      embeddingEngine: semOut.engine,
      accuracySummary,
    },
  };
}

/**
 * Re-cleans document noise and re-embeds all chunks into the unified fast-local-384
 * vector space in PostgreSQL so cosine similarity & BM25 are always aligned and sub-ms.
 */
export async function reembedAllDocumentsWithFastLocal(): Promise<{
  reembedded: number;
  elapsedMs: number;
}> {
  const start = performance.now();

  if (!(await isDatabaseAvailable())) {
    let updated = 0;
    for (const doc of memoryStore.documents) {
      const cleaned = cleanText(String(doc.rawContent ?? doc.content ?? ''), true);
      const normalized = normalizeContent(cleaned) || normalizeContent(String(doc.rawContent ?? doc.content ?? ''));
      const vec = computeFastLocalEmbedding384(normalized);
      doc.content = normalized;
      doc.rawContent = cleaned || doc.rawContent;
      memoryStore.embeddings.set(doc.id, vec);
      updated++;
    }
    clearEmbeddingCache();
    bm25Engine.markDirty();
    return {
      reembedded: updated,
      elapsedMs: Number((performance.now() - start).toFixed(2)),
    };
  }

  const rows = await pool.query(`SELECT id, COALESCE(raw_content, content) AS raw_text FROM document ORDER BY id ASC`);
  let updated = 0;

  for (const row of rows.rows) {
    const id = Number(row.id);
    const cleaned = cleanText(String(row.raw_text ?? ''), true);
    const normalized = normalizeContent(cleaned) || normalizeContent(String(row.raw_text ?? ''));
    const vec = computeFastLocalEmbedding384(normalized);
    const vecStr = formatPgVector(vec);

    await pool.query(
      `UPDATE document SET content = $1, raw_content = $2, content_tsvector = to_tsvector('simple', $1) WHERE id = $3`,
      [normalized, cleaned || row.raw_text, id]
    );
    await pool.query(
      `INSERT INTO document_embedding (doc_id, embedding)
       VALUES ($1, $2::vector)
       ON CONFLICT (doc_id) DO UPDATE SET embedding = EXCLUDED.embedding`,
      [id, vecStr]
    );
    updated++;
  }

  clearEmbeddingCache();
  bm25Engine.markDirty();
  return {
    reembedded: updated,
    elapsedMs: Number((performance.now() - start).toFixed(2)),
  };
}

export async function compareAllSearchAlgorithms(
  query: string,
  topK = 8,
  alpha = 0.5,
  userId?: number | null
): Promise<AlgorithmComparisonReport> {
  const algorithms: { id: SearchAlgorithm; label: string }[] = [
    { id: 'hybrid', label: `Weighted Hybrid (α=${alpha.toFixed(2)})` },
    { id: 'rrf', label: 'Reciprocal Rank Fusion (RRF)' },
    { id: 'semantic', label: 'Dense Vector (pgvector HNSW)' },
    { id: 'bm25', label: 'BM25 Okapi (k1=1.5, b=0.75)' },
    { id: 'keyword', label: 'PostgreSQL FTS (GIN ts_rank)' },
  ];

  const responses = await Promise.all(
    algorithms.map((alg) =>
      executeHybridSearch({
        query,
        algorithm: alg.id,
        topK,
        alpha,
        userId,
        logQuery: alg.id === 'hybrid',
      })
    )
  );

  const entries: AlgorithmComparisonEntry[] = responses.map((resp, idx) => {
    const scores = resp.results.map((r) => r.score);
    const avg = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
    return {
      algorithm: algorithms[idx].id,
      label: algorithms[idx].label,
      latencyMs: resp.stats.latencyMs,
      resultCount: resp.results.length,
      topScore: scores[0] ?? 0,
      avgScore: Number(avg.toFixed(4)),
      results: resp.results,
    };
  });

  const jaccardMatrix: Record<string, Record<string, number>> = {};
  for (const a of entries) {
    const setA = new Set(a.results.map((r) => r.docId));
    jaccardMatrix[a.algorithm] = {};
    for (const b of entries) {
      const setB = new Set(b.results.map((r) => r.docId));
      const intersection = Array.from(setA).filter((id) => setB.has(id)).length;
      const union = new Set([...setA, ...setB]).size;
      jaccardMatrix[a.algorithm][b.algorithm] =
        union === 0 ? 1 : Number((intersection / union).toFixed(3));
    }
  }

  return {
    query,
    alpha,
    entries,
    jaccardMatrix,
  };
}
