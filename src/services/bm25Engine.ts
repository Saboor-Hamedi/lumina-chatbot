import { isDatabaseAvailable, pool } from '../db/index.ts';
import { memoryStore } from '../db/memoryStore.ts';
import { extractMeaningfulTokens } from './textPipeline.ts';

/**
 * BM25 Okapi Search Engine
 * Ported directly from Saboor-Hamedi/hybrid-search (backup/pre-clean-hybrid):
 * src/core/db/algorithms/bm25_algorithm.py & src/core/utils/bm25_utils.py
 *
 * Formula:
 *   BM25(D, Q) = Σ IDF(qi) * (f(qi, D) * (k1 + 1)) / (f(qi, D) + k1 * (1 - b + b * |D| / avgdl))
 * Default parameters from reference branch: k1 = 1.5, b = 0.75
 */

export interface BM25CorpusDoc {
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
  length: number;
  termFreqs: Map<string, number>;
}

export interface BM25Hit {
  doc: BM25CorpusDoc;
  score: number;
  normalizedScore: number;
}

class BM25OkapiEngine {
  private readonly k1: number;
  private readonly b: number;
  private corpus: BM25CorpusDoc[] = [];
  private avgdl = 0;
  private idfMap = new Map<string, number>();
  private needsUpdate = true;

  constructor(k1 = 1.5, b = 0.75) {
    this.k1 = k1;
    this.b = b;
  }

  public markDirty(): void {
    this.needsUpdate = true;
  }

  private tokenize(text: string): string[] {
    return extractMeaningfulTokens(text);
  }

  public async ensureIndex(): Promise<number> {
    if (!this.needsUpdate && this.corpus.length > 0) {
      return this.corpus.length;
    }

    let sourceRows: {
      id: number;
      paper_id: number | null;
      paper_title: string | null;
      arxiv_id: string | null;
      content: string;
      raw_content: string;
      language: string;
      chunk_index: number;
      page_number: number | null;
      created_at: Date | string;
    }[];

    if (!(await isDatabaseAvailable())) {
      const paperMap = new Map(memoryStore.papers.map((p) => [p.id, p]));
      sourceRows = [...memoryStore.documents]
        .sort((a, b) => a.id - b.id)
        .map((d) => {
          const paper = d.paperId ? paperMap.get(d.paperId) : undefined;
          return {
            id: d.id,
            paper_id: d.paperId,
            paper_title: paper?.title ?? null,
            arxiv_id: paper?.arxivId ?? null,
            content: d.content,
            raw_content: d.rawContent ?? d.content,
            language: d.language,
            chunk_index: d.chunkIndex,
            page_number: d.pageNumber,
            created_at: d.createdAt,
          };
        });
    } else {
      const result = await pool.query(`
        SELECT
          d.id,
          d.paper_id,
          p.title AS paper_title,
          p.arxiv_id,
          d.content,
          COALESCE(d.raw_content, d.content) AS raw_content,
          COALESCE(d.language, 'en') AS language,
          COALESCE(d.chunk_index, 0) AS chunk_index,
          d.page_number,
          d.created_at
        FROM document d
        LEFT JOIN papers p ON d.paper_id = p.id
        ORDER BY d.id ASC
      `);
      sourceRows = result.rows;
    }

    const docs: BM25CorpusDoc[] = [];
    const docFreqs = new Map<string, number>();
    let totalLength = 0;

    for (const row of sourceRows) {
      const tokens = this.tokenize(row.content ?? '');
      if (tokens.length === 0) continue;

      const tf = new Map<string, number>();
      for (const token of tokens) {
        tf.set(token, (tf.get(token) ?? 0) + 1);
      }
      for (const uniqueTerm of tf.keys()) {
        docFreqs.set(uniqueTerm, (docFreqs.get(uniqueTerm) ?? 0) + 1);
      }

      totalLength += tokens.length;
      docs.push({
        docId: Number(row.id),
        paperId: row.paper_id ? Number(row.paper_id) : null,
        paperTitle: row.paper_title ?? null,
        arxivId: row.arxiv_id ?? null,
        content: row.content ?? '',
        rawContent: row.raw_content ?? row.content ?? '',
        language: row.language ?? 'en',
        chunkIndex: Number(row.chunk_index ?? 0),
        pageNumber: row.page_number !== null && row.page_number !== undefined ? Number(row.page_number) : null,
        createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
        length: tokens.length,
        termFreqs: tf,
      });
    }

    this.corpus = docs;
    const N = docs.length;
    this.avgdl = N > 0 ? totalLength / N : 0;

    // Exact BM25Okapi IDF calculation matching rank_bm25
    this.idfMap.clear();
    let idfSum = 0;
    const negativeIdfTerms: string[] = [];

    for (const [term, df] of docFreqs.entries()) {
      const idf = Math.log((N - df + 0.5) / (df + 0.5) + 1e-9);
      this.idfMap.set(term, idf);
      idfSum += idf;
      if (idf < 0) negativeIdfTerms.push(term);
    }

    const avgIdf = docFreqs.size > 0 ? idfSum / docFreqs.size : 0;
    const eps = 0.25 * Math.max(avgIdf, 0.1);
    for (const term of negativeIdfTerms) {
      this.idfMap.set(term, eps);
    }

    this.needsUpdate = false;
    return this.corpus.length;
  }

  public async search(query: string, topK = 50, minScore = 0): Promise<BM25Hit[]> {
    await this.ensureIndex();
    if (this.corpus.length === 0) return [];

    const queryTokens = this.tokenize(query);
    if (queryTokens.length === 0) return [];

    const scored: { doc: BM25CorpusDoc; score: number }[] = [];

    for (const doc of this.corpus) {
      let score = 0;
      const dlNorm = 1 - this.b + (this.b * doc.length) / (this.avgdl || 1);

      for (const q of queryTokens) {
        const tf = doc.termFreqs.get(q);
        if (!tf) continue;
        const idf = this.idfMap.get(q) ?? 0;
        score += idf * ((tf * (this.k1 + 1)) / (tf + this.k1 * dlNorm));
      }

      if (score > minScore) {
        scored.push({ doc, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const sliced = scored.slice(0, topK);

    // Min-Max Normalization to [0, 1] matching bm25_algorithm.py & hybrid_search.py
    if (sliced.length === 0) return [];
    const scores = sliced.map((s) => s.score);
    const minS = Math.min(...scores);
    const maxS = Math.max(...scores);
    const range = maxS - minS;

    return sliced.map((item) => ({
      doc: item.doc,
      score: item.score,
      normalizedScore: range === 0 ? (item.score > 0 ? 1.0 : 0.0) : (item.score - minS) / range,
    }));
  }
}

export const bm25Engine = new BM25OkapiEngine(1.5, 0.75);
