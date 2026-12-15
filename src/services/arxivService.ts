import fs from 'fs';
import path from 'path';
import { eq, sql } from 'drizzle-orm';
import { extractText } from 'unpdf';
import { db, isDatabaseAvailable, pool } from '../db/index.ts';
import { memoryStore } from '../db/memoryStore.ts';
import { document, documentEmbedding, papers } from '../db/schema.ts';
import { bm25Engine } from './bm25Engine.ts';
import { formatPgVector, generateEmbeddings384 } from './embeddings.ts';
import { processPagesIntoChunks } from './textPipeline.ts';
import type { ArxivPaper, IngestionSummary } from '../types/lumina.ts';

export const ARXIV_FACULTIES = [
  { id: 'all', label: 'All Faculties', queryPrefix: '' },
  { id: 'cs', label: 'Computer Science', queryPrefix: 'cat:cs.*' },
  { id: 'cs_ai', label: 'AI, ML & NLP', queryPrefix: '(cat:cs.AI OR cat:cs.LG OR cat:cs.CL)' },
  { id: 'cs_ir', label: 'Information Retrieval', queryPrefix: 'cat:cs.IR' },
  { id: 'physics', label: 'Physics & Quantum', queryPrefix: '(cat:physics.* OR cat:quant-ph OR cat:hep-th)' },
  { id: 'math', label: 'Mathematics', queryPrefix: 'cat:math.*' },
  { id: 'q_bio', label: 'Quantitative Biology', queryPrefix: 'cat:q-bio.*' },
  { id: 'q_fin', label: 'Quantitative Finance', queryPrefix: 'cat:q-fin.*' },
  { id: 'stat', label: 'Statistics & Data Science', queryPrefix: 'cat:stat.*' },
  { id: 'eess', label: 'Electrical Eng. & Systems', queryPrefix: 'cat:eess.*' },
] as const;

// In the packaged desktop app LUMINA_DATA_DIR points at the writable app-data folder.
const DATA_DIR = process.env.LUMINA_DATA_DIR || process.cwd();
const PDF_CACHE_DIR = path.resolve(DATA_DIR, '.lumina-cache', 'pdfs');

function ensurePdfCacheDir() {
  if (!fs.existsSync(PDF_CACHE_DIR)) {
    fs.mkdirSync(PDF_CACHE_DIR, { recursive: true });
  }
}

/**
 * Validates arXiv identifiers strictly to prevent SSRF and path traversal.
 * Supports modern IDs (e.g. 2401.12345v2) and legacy IDs with underscore substitution.
 */
export function sanitizeArxivId(rawId: string): string {
  const cleaned = rawId.trim().replace(/^arxiv:/i, '');
  if (!/^[a-zA-Z0-9._-]{4,32}$/.test(cleaned) || cleaned.includes('..')) {
    throw new Error('Invalid arXiv paper identifier.');
  }
  return cleaned;
}

export function getSafeCachedPdfPath(arxivId: string): string {
  const safeId = sanitizeArxivId(arxivId);
  ensurePdfCacheDir();
  const resolved = path.resolve(PDF_CACHE_DIR, `${safeId}.pdf`);
  if (!resolved.startsWith(PDF_CACHE_DIR + path.sep)) {
    throw new Error('Blocked unsafe cache path resolution.');
  }
  return resolved;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
  const match = block.match(regex);
  return match ? decodeXmlEntities(match[1]) : '';
}

function inferFacultyFromCategories(categories: string[]): string {
  const primary = categories[0] ?? '';
  if (primary === 'cs.IR') return 'Information Retrieval';
  if (['cs.AI', 'cs.LG', 'cs.CL'].includes(primary)) return 'AI, ML & NLP';
  if (primary.startsWith('cs.')) return 'Computer Science';
  if (primary.startsWith('math.')) return 'Mathematics';
  if (primary.startsWith('q-bio')) return 'Quantitative Biology';
  if (primary.startsWith('q-fin')) return 'Quantitative Finance';
  if (primary.startsWith('stat.')) return 'Statistics & Data Science';
  if (primary.startsWith('eess.')) return 'Electrical Eng. & Systems';
  if (primary.includes('phys') || primary.startsWith('quant-') || primary.startsWith('hep-')) {
    return 'Physics & Quantum';
  }
  return 'Research';
}

export async function searchArxivPapers(
  query: string,
  facultyId = 'all',
  maxResults = 12
): Promise<ArxivPaper[]> {
  const faculty = ARXIV_FACULTIES.find((f) => f.id === facultyId) ?? ARXIV_FACULTIES[0];
  const cleanQuery = query.trim();

  const buildTerms = (raw: string) => {
    const terms = raw
      .replace(/[^\w\s.-]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    if (terms.length === 0) return '';
    if (terms.length === 1) return `all:${terms[0]}`;
    return `(${terms.map((t) => `all:${t}`).join(' AND ')})`;
  };

  const termExpr = buildTerms(cleanQuery);
  let searchQuery = '';
  if (termExpr && faculty.queryPrefix) {
    searchQuery = `${termExpr} AND ${faculty.queryPrefix}`;
  } else if (termExpr) {
    searchQuery = termExpr;
  } else if (faculty.queryPrefix) {
    searchQuery = faculty.queryPrefix;
  } else {
    searchQuery = '(all:retrieval AND all:augmented AND all:generation)';
  }

  const params = new URLSearchParams({
    search_query: searchQuery,
    start: '0',
    max_results: String(Math.min(25, Math.max(1, maxResults))),
    sortBy: 'relevance',
    sortOrder: 'descending',
  });

  const url = `https://export.arxiv.org/api/query?${params.toString()}`;
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'LuminaChatbotResearchAssistant/1.0 (+https://github.com/lumina-chatbot)',
      Accept: 'application/atom+xml, application/xml, text/xml',
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`arXiv API responded with status ${response.status}`);
  }

  const xml = await response.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];

  // Check which arXiv IDs are already ingested (PostgreSQL or in-memory fallback)
  let existingMap = new Map<string, { id: number; arxivId: string; chunkCount: number }>();
  try {
    if (await isDatabaseAvailable()) {
      const existingPapers = await db.select().from(papers);
      existingMap = new Map(existingPapers.map((p) => [p.arxivId, p]));
    } else {
      existingMap = new Map(memoryStore.papers.map((p) => [p.arxivId, p]));
    }
  } catch {
    // Return live arXiv results anyway
  }

  const parsed: ArxivPaper[] = [];

  for (const entry of entries) {
    const rawUrlId = extractTag(entry, 'id');
    const idMatch = rawUrlId.match(/\/abs\/([^/]+)$/);
    const arxivId = idMatch ? idMatch[1].replace(/\//g, '_') : '';
    if (!arxivId) continue;

    const title = extractTag(entry, 'title');
    const abstract = extractTag(entry, 'summary');
    const publishedAt = extractTag(entry, 'published').slice(0, 10);

    const authorMatches = [...entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/gi)];
    const authors = authorMatches.map((m) => decodeXmlEntities(m[1]));

    const catMatches = [...entry.matchAll(/<category[^>]*term="([^"]+)"/gi)];
    const categories = Array.from(new Set(catMatches.map((m) => m[1])));

    const existing = existingMap.get(arxivId);

    parsed.push({
      arxivId,
      title,
      authors,
      abstract,
      categories,
      faculty: inferFacultyFromCategories(categories),
      publishedAt,
      pdfUrl: `https://arxiv.org/pdf/${arxivId}.pdf`,
      ingested: Boolean(existing),
      chunkCount: existing?.chunkCount ?? 0,
      paperDbId: existing?.id,
    });
  }

  return parsed;
}

export async function fetchAndCacheArxivPdf(arxivId: string): Promise<{ buffer: Buffer; localPath: string }> {
  const safeId = sanitizeArxivId(arxivId);
  const localPath = getSafeCachedPdfPath(safeId);

  if (fs.existsSync(localPath)) {
    const cached = fs.readFileSync(localPath);
    if (cached.length > 1000) {
      return { buffer: cached, localPath };
    }
  }

  const pdfUrl = `https://arxiv.org/pdf/${safeId}.pdf`;
  const resp = await fetch(pdfUrl, {
    headers: {
      'User-Agent': 'LuminaChatbotResearchAssistant/1.0',
    },
  });

  if (!resp.ok) {
    throw new Error(`Unable to fetch arXiv PDF (${resp.status}) for ${safeId}`);
  }

  const arrayBuffer = await resp.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  fs.writeFileSync(localPath, buffer);

  return { buffer, localPath };
}

export async function ingestArxivPaper(params: {
  arxivId: string;
  title: string;
  authors: string[];
  abstract: string;
  categories: string[];
  faculty: string;
  publishedAt: string;
  userId?: number | null;
  forceOffline?: boolean;
}): Promise<IngestionSummary> {
  const startedAt = performance.now();
  const safeId = sanitizeArxivId(params.arxivId);

  let pages: string[] = [];
  let localPdfPath: string | null = null;

  try {
    const fetched = await fetchAndCacheArxivPdf(safeId);
    localPdfPath = fetched.localPath;
    const extracted = await extractText(new Uint8Array(fetched.buffer), { mergePages: false });
    pages = Array.isArray(extracted.text)
      ? extracted.text.filter((p) => p && p.trim().length > 0)
      : [String(extracted.text ?? '')];
  } catch (pdfErr) {
    console.warn(`PDF text extraction fallback to abstract for ${safeId}:`, pdfErr);
  }

  // Always include title + abstract as page 1 fallback or lead summary if PDF extraction yielded few pages
  if (pages.length === 0) {
    pages = [`${params.title}\n\nAuthors: ${params.authors.join(', ')}\n\nAbstract:\n${params.abstract}`];
  }

  // Cap pages at 35 for snappy thesis-grade ingestion latency while preserving full paper sections
  const boundedPages = pages.slice(0, 35);
  const { chunks, language, skippedShort, noiseRemoved } = processPagesIntoChunks(boundedPages);

  // Generate fast, consistent 384-d embeddings
  const boundedChunks = chunks.slice(0, 140);
  const { vectors, engine } = await generateEmbeddings384(
    boundedChunks.map((c) => c.normalizedContent),
    false
  );

  if (!(await isDatabaseAvailable())) {
    const paperRec = memoryStore.upsertPaper({
      userId: params.userId ?? null,
      arxivId: safeId,
      title: params.title,
      authors: params.authors.join(', '),
      abstract: params.abstract,
      faculty: params.faculty,
      categories: params.categories.join(', '),
      publishedAt: params.publishedAt,
      pdfUrl: `https://arxiv.org/pdf/${safeId}.pdf`,
      localPdfPath,
      chunkCount: boundedChunks.length,
    });
    for (let i = 0; i < boundedChunks.length; i++) {
      const chunk = boundedChunks[i];
      memoryStore.addDocumentChunk({
        paperId: paperRec.id,
        userId: params.userId ?? null,
        content: chunk.normalizedContent,
        rawContent: chunk.rawContent,
        language,
        chunkIndex: chunk.chunkIndex,
        pageNumber: chunk.pageNumber,
        embedding: vectors[i],
      });
    }
    bm25Engine.markDirty();
    return {
      paperId: paperRec.id,
      arxivId: safeId,
      title: params.title,
      language,
      totalPages: boundedPages.length,
      chunksCreated: boundedChunks.length,
      successfulInserts: boundedChunks.length,
      skippedShort,
      noiseRemoved,
      embeddingEngine: engine,
      elapsedMs: Number((performance.now() - startedAt).toFixed(1)),
    };
  }

  // Upsert paper metadata
  const existingRows = await db
    .select()
    .from(papers)
    .where(eq(papers.arxivId, safeId))
    .limit(1);

  let paperId: number;
  if (existingRows[0]) {
    paperId = existingRows[0].id;
    // Remove previous chunks so re-ingestion stays idempotent
    await db.delete(document).where(eq(document.paperId, paperId));
    await db
      .update(papers)
      .set({
        title: params.title,
        authors: params.authors.join(', '),
        abstract: params.abstract,
        faculty: params.faculty,
        categories: params.categories.join(', '),
        publishedAt: params.publishedAt,
        localPdfPath,
        chunkCount: chunks.length,
        ingestedAt: new Date(),
      })
      .where(eq(papers.id, paperId));
  } else {
    const inserted = await db
      .insert(papers)
      .values({
        userId: params.userId ?? null,
        arxivId: safeId,
        title: params.title,
        authors: params.authors.join(', '),
        abstract: params.abstract,
        faculty: params.faculty,
        categories: params.categories.join(', '),
        publishedAt: params.publishedAt,
        pdfUrl: `https://arxiv.org/pdf/${safeId}.pdf`,
        localPdfPath,
        chunkCount: chunks.length,
      })
      .returning();
    paperId = inserted[0].id;
  }

  let successfulInserts = 0;
  for (let i = 0; i < boundedChunks.length; i++) {
    const chunk = boundedChunks[i];
    const vec = vectors[i];

    const insertedDoc = await db
      .insert(document)
      .values({
        paperId,
        userId: params.userId ?? null,
        content: chunk.normalizedContent,
        rawContent: chunk.rawContent,
        language,
        chunkIndex: chunk.chunkIndex,
        pageNumber: chunk.pageNumber,
      })
      .returning({ id: document.id });

    const docId = insertedDoc[0].id;

    // Populate content_tsvector immediately (mirrors insert_document in document_management.py)
    await pool.query(
      `UPDATE document SET content_tsvector = to_tsvector('simple', content) WHERE id = $1`,
      [docId]
    );

    await db.insert(documentEmbedding).values({
      docId,
      embedding: vec,
    });

    successfulInserts++;
  }

  await db
    .update(papers)
    .set({ chunkCount: successfulInserts })
    .where(eq(papers.id, paperId));

  // Invalidate BM25Okapi cache so next search includes all newly ingested chunks
  bm25Engine.markDirty();

  return {
    paperId,
    arxivId: safeId,
    title: params.title,
    language,
    totalPages: boundedPages.length,
    chunksCreated: boundedChunks.length,
    successfulInserts,
    skippedShort,
    noiseRemoved,
    embeddingEngine: engine,
    elapsedMs: Number((performance.now() - startedAt).toFixed(1)),
  };
}

export async function ingestRawDocumentText(params: {
  title: string;
  content: string;
  faculty?: string;
  userId?: number | null;
}): Promise<IngestionSummary> {
  const startedAt = performance.now();
  const slug = `local-${Date.now()}`;
  const { chunks, language, skippedShort, noiseRemoved } = processPagesIntoChunks([params.content]);
  const { vectors, engine } = await generateEmbeddings384(chunks.map((c) => c.normalizedContent));

  if (!(await isDatabaseAvailable())) {
    const paperRec = memoryStore.upsertPaper({
      userId: params.userId ?? null,
      arxivId: slug,
      title: params.title.trim(),
      authors: 'Local Thesis Note',
      abstract: params.content.slice(0, 320),
      faculty: params.faculty || 'Research Notes',
      categories: 'local.note',
      publishedAt: new Date().toISOString().slice(0, 10),
      pdfUrl: '',
      localPdfPath: null,
      chunkCount: chunks.length,
    });
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      memoryStore.addDocumentChunk({
        paperId: paperRec.id,
        userId: params.userId ?? null,
        content: chunk.normalizedContent,
        rawContent: chunk.rawContent,
        language,
        chunkIndex: chunk.chunkIndex,
        pageNumber: 1,
        embedding: vectors[i],
      });
    }
    bm25Engine.markDirty();
    return {
      paperId: paperRec.id,
      arxivId: slug,
      title: params.title.trim(),
      language,
      totalPages: 1,
      chunksCreated: chunks.length,
      successfulInserts: chunks.length,
      skippedShort,
      noiseRemoved,
      embeddingEngine: engine,
      elapsedMs: Number((performance.now() - startedAt).toFixed(1)),
    };
  }

  const insertedPaper = await db
    .insert(papers)
    .values({
      userId: params.userId ?? null,
      arxivId: slug,
      title: params.title.trim(),
      authors: 'Local Thesis Note',
      abstract: params.content.slice(0, 320),
      faculty: params.faculty || 'Research Notes',
      categories: 'local.note',
      publishedAt: new Date().toISOString().slice(0, 10),
      pdfUrl: '',
      chunkCount: chunks.length,
    })
    .returning();

  const paperId = insertedPaper[0].id;

  let successfulInserts = 0;
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const docRow = await db
      .insert(document)
      .values({
        paperId,
        userId: params.userId ?? null,
        content: chunk.normalizedContent,
        rawContent: chunk.rawContent,
        language,
        chunkIndex: chunk.chunkIndex,
        pageNumber: 1,
      })
      .returning({ id: document.id });

    await pool.query(
      `UPDATE document SET content_tsvector = to_tsvector('simple', content) WHERE id = $1`,
      [docRow[0].id]
    );
    await db.insert(documentEmbedding).values({
      docId: docRow[0].id,
      embedding: vectors[i],
    });
    successfulInserts++;
  }

  bm25Engine.markDirty();

  return {
    paperId,
    arxivId: slug,
    title: params.title.trim(),
    language,
    totalPages: 1,
    chunksCreated: chunks.length,
    successfulInserts,
    skippedShort,
    noiseRemoved,
    embeddingEngine: engine,
    elapsedMs: Number((performance.now() - startedAt).toFixed(1)),
  };
}

/**
 * Seeds 3 foundational hybrid-search & RAG papers on first empty-corpus check
 * so users can benchmark all 4 search algorithms immediately out of the box.
 */
export async function seedStarterCorpusIfEmpty(userId?: number | null): Promise<number> {
  const countRes = await db.select({ count: sql<number>`count(*)::int` }).from(document);
  if ((countRes[0]?.count ?? 0) > 0) return 0;

  const starterPapers = [
    {
      arxivId: '2005.11401',
      title: 'Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks',
      authors: ['Patrick Lewis', 'Ethan Perez', 'Aleksandra Piktus', 'Fabio Petroni', 'Douwe Kiela'],
      faculty: 'Information Retrieval',
      categories: ['cs.CL', 'cs.IR'],
      publishedAt: '2020-05-22',
      pages: [
        'Retrieval-Augmented Generation (RAG) combines pre-trained parametric memory in sequence-to-sequence language models with non-parametric memory accessed via a dense vector index. By retrieving relevant passages with Maximum Inner Product Search (MIPS) and conditioning generation on retrieved documents, RAG reduces hallucination and enables verifiable provenance for knowledge-intensive NLP tasks.',
        'In RAG-Sequence and RAG-Token formulations, a dense passage retriever (DPR) encodes both queries and document chunks into fixed-dimensional vectors. Marginalizing over top-k retrieved passages allows open-domain question answering systems to update their factual knowledge simply by refreshing the document index without retraining model parameters.',
      ],
    },
    {
      arxivId: '0907.2045',
      title: 'Reciprocal Rank Fusion outperforms Condorcet and individual Rank Learning Methods',
      authors: ['Gordon V. Cormack', 'Charles L. A. Clarke', 'Stefan Buettcher'],
      faculty: 'Information Retrieval',
      categories: ['cs.IR'],
      publishedAt: '2009-07-19',
      pages: [
        'Reciprocal Rank Fusion (RRF) is a simple, robust method for combining multiple ranked retrieval lists without requiring score calibration across disparate scoring distributions. For each document d in candidate set D, the RRF score is defined as the sum over all rankers r of 1 / (k + rank_r(d)), where the smoothing constant k = 60 mitigates the impact of high-variance outliers in top rankings.',
        'Empirical evaluation across TREC ad-hoc benchmarks demonstrates that combining sparse lexical BM25 rankings with dense semantic retrieval via RRF or weighted Min-Max score fusion consistently improves Mean Reciprocal Rank (MRR) and Recall@10 over either retrieval modality alone.',
      ],
    },
    {
      arxivId: '1603.09320',
      title: 'Efficient and Robust Approximate Nearest Neighbor Search Using Hierarchical Navigable Small World Graphs',
      authors: ['Yu. A. Malkov', 'D. A. Yashunin'],
      faculty: 'Computer Science',
      categories: ['cs.DS', 'cs.IR'],
      publishedAt: '2016-03-30',
      pages: [
        'Hierarchical Navigable Small World (HNSW) graphs provide logarithmic scaling for approximate nearest neighbor search in high-dimensional embedding spaces. Built as a multi-layer proximity graph where upper layers hold long-range skip links and the base layer contains dense local neighborhoods, HNSW achieves state-of-the-art recall versus query latency trade-offs in PostgreSQL pgvector with vector_cosine_ops.',
        'When paired with PostgreSQL GIN-indexed tsvector Full-Text Search and Okapi BM25 term-frequency saturation (k1 = 1.5, b = 0.75), HNSW cosine similarity indexing enables sub-50ms hybrid retrieval across millions of embedded document chunks on commodity hardware.',
      ],
    },
  ];

  let totalInserted = 0;

  for (const p of starterPapers) {
    const { chunks, language } = processPagesIntoChunks(p.pages);
    const insertedPaper = await db
      .insert(papers)
      .values({
        userId: userId ?? null,
        arxivId: p.arxivId,
        title: p.title,
        authors: p.authors.join(', '),
        abstract: p.pages[0],
        faculty: p.faculty,
        categories: p.categories.join(', '),
        publishedAt: p.publishedAt,
        pdfUrl: `https://arxiv.org/pdf/${p.arxivId}.pdf`,
        chunkCount: chunks.length,
      })
      .onConflictDoNothing()
      .returning();

    const paperId = insertedPaper[0]?.id;
    if (!paperId) continue;

    const { vectors } = await generateEmbeddings384(chunks.map((c) => c.normalizedContent));
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const docRow = await db
        .insert(document)
        .values({
          paperId,
          userId: userId ?? null,
          content: chunk.normalizedContent,
          rawContent: chunk.rawContent,
          language,
          chunkIndex: chunk.chunkIndex,
          pageNumber: chunk.pageNumber,
        })
        .returning({ id: document.id });

      await pool.query(
        `UPDATE document SET content_tsvector = to_tsvector('simple', content) WHERE id = $1`,
        [docRow[0].id]
      );
      await db.insert(documentEmbedding).values({
        docId: docRow[0].id,
        embedding: vectors[i],
      });
      totalInserted++;
    }
  }

  bm25Engine.markDirty();
  return totalInserted;
}
