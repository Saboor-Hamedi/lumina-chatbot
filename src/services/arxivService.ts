import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { eq, sql } from 'drizzle-orm';
import { db, pool } from '../db/index.ts';
import { document, documentEmbedding, papers } from '../db/schema.ts';
import { bm25Engine } from './bm25Engine.ts';
import { formatPgVector, generateEmbeddings384 } from './embeddings.ts';
import { processPagesIntoChunks } from './textPipeline.ts';
import { isPublicHttpUrl } from '../lumina-agent/luminaAgentScraper.ts';
import type { ArxivPaper, IngestionSummary } from '../types/lumina.ts';

let unpdfPromise: Promise<typeof import('unpdf')> | null = null;
async function extractPdfTextPages(data: Uint8Array) {
  if (!unpdfPromise) {
    unpdfPromise = import('unpdf');
  }
  const { extractText } = await unpdfPromise;
  return extractText(data, { mergePages: false });
}

export type AcademicSearchSource = 'all' | 'arxiv' | 'openalex' | 'semanticscholar';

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

  const buildTerms = (raw: string, joiner: 'AND' | 'OR') => {
    const terms = raw
      .replace(/[^\w\s.-]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    if (terms.length === 0) return '';
    if (terms.length === 1) return `all:${terms[0]}`;
    return `(${terms.map((t) => `all:${t}`).join(` ${joiner} `)})`;
  };

  const runArxivQuery = async (joiner: 'AND' | 'OR'): Promise<string[]> => {
    const termExpr = buildTerms(cleanQuery, joiner);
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
      signal: AbortSignal.timeout(12000),
    });

    if (!response.ok) {
      throw new Error(`arXiv API responded with status ${response.status}`);
    }

    const xml = await response.text();
    return xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
  };

  let entries = await runArxivQuery('AND');
  if (entries.length === 0 && cleanQuery.split(/\s+/).filter(Boolean).length >= 2) {
    entries = await runArxivQuery('OR').catch(() => []);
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

    parsed.push({
      arxivId,
      title,
      authors,
      abstract,
      categories,
      faculty: inferFacultyFromCategories(categories),
      publishedAt,
      pdfUrl: `https://arxiv.org/pdf/${arxivId}.pdf`,
      landingUrl: `https://arxiv.org/abs/${arxivId}`,
      source: 'arxiv',
      venue: 'arXiv',
    });
  }

  return parsed;
}

function reconstructOpenAlexAbstract(inverted?: Record<string, number[]> | null): string {
  if (!inverted || typeof inverted !== 'object') return '';
  const words: string[] = [];
  for (const [word, positions] of Object.entries(inverted)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (Number.isInteger(pos) && pos >= 0 && pos < 1500) {
        words[pos] = word;
      }
    }
  }
  return words.filter(Boolean).join(' ').slice(0, 2400);
}

async function searchOpenAlexPapers(
  query: string,
  facultyId: string,
  maxResults = 10
): Promise<ArxivPaper[]> {
  const faculty = ARXIV_FACULTIES.find((f) => f.id === facultyId);
  const cleanQuery = query.trim() || (faculty && faculty.id !== 'all' ? faculty.label : 'retrieval augmented generation');
  const params = new URLSearchParams({
    search: cleanQuery,
    'per-page': String(Math.min(20, Math.max(1, maxResults))),
    sort: query.trim() ? 'relevance_score:desc' : 'cited_by_count:desc',
  });
  const res = await fetch(`https://api.openalex.org/works?${params.toString()}`, {
    headers: {
      'User-Agent': 'LuminaChatbotResearchAssistant/1.0 (mailto:research@lumina.local)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      id?: string;
      doi?: string;
      title?: string;
      publication_date?: string;
      publication_year?: number;
      cited_by_count?: number;
      abstract_inverted_index?: Record<string, number[]> | null;
      authorships?: Array<{ author?: { display_name?: string } }>;
      primary_location?: {
        landing_page_url?: string;
        pdf_url?: string;
        source?: { display_name?: string };
      };
      best_oa_location?: {
        landing_page_url?: string;
        pdf_url?: string;
      };
      open_access?: { oa_url?: string };
      concepts?: Array<{ display_name?: string }>;
    }>;
  };

  const out: ArxivPaper[] = [];
  for (const w of data.results ?? []) {
    const title = (w.title || '').replace(/\s+/g, ' ').trim();
    if (!title) continue;
    const shortId = (w.id || '').split('/').pop() || `${Date.now()}-${out.length}`;
    const safeId = `oa-${shortId.replace(/[^a-zA-Z0-9._-]/g, '')}`.slice(0, 32);
    const pdfCandidate =
      w.best_oa_location?.pdf_url ||
      w.primary_location?.pdf_url ||
      (w.open_access?.oa_url?.toLowerCase().includes('.pdf') ? w.open_access.oa_url : '') ||
      '';
    const landingUrl =
      w.primary_location?.landing_page_url ||
      w.best_oa_location?.landing_page_url ||
      w.doi ||
      w.id ||
      '';
    const authors = (w.authorships ?? [])
      .map((a) => a.author?.display_name?.trim())
      .filter((n): n is string => Boolean(n));
    const categories = (w.concepts ?? [])
      .slice(0, 3)
      .map((c) => c.display_name?.trim())
      .filter((c): c is string => Boolean(c));
    const abstract = reconstructOpenAlexAbstract(w.abstract_inverted_index) || 'OpenAlex indexed scholarly work.';

    out.push({
      arxivId: safeId,
      title,
      authors: authors.length > 0 ? authors : ['OpenAlex Author'],
      abstract,
      categories: categories.length > 0 ? categories : ['OpenAlex'],
      faculty: categories[0] || faculty?.label || 'Scholarly Research',
      publishedAt: w.publication_date || (w.publication_year ? `${w.publication_year}-01-01` : ''),
      pdfUrl: pdfCandidate,
      landingUrl,
      source: 'openalex',
      citationCount: typeof w.cited_by_count === 'number' ? w.cited_by_count : undefined,
      venue: w.primary_location?.source?.display_name || 'OpenAlex',
      doi: w.doi ? w.doi.replace(/^https?:\/\/doi\.org\//i, '') : undefined,
    });
  }
  return out;
}

async function searchSemanticScholarPapers(
  query: string,
  maxResults = 10
): Promise<ArxivPaper[]> {
  const cleanQuery = query.trim() || 'retrieval augmented generation';
  const params = new URLSearchParams({
    query: cleanQuery,
    limit: String(Math.min(20, Math.max(1, maxResults))),
    fields: 'title,abstract,authors,year,publicationDate,citationCount,venue,openAccessPdf,externalIds,fieldsOfStudy,url',
  });
  const res = await fetch(`https://api.semanticscholar.org/graph/v1/paper/search?${params.toString()}`, {
    headers: {
      'User-Agent': 'LuminaChatbotResearchAssistant/1.0',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    data?: Array<{
      paperId?: string;
      title?: string;
      abstract?: string | null;
      authors?: Array<{ name?: string }>;
      year?: number;
      publicationDate?: string | null;
      citationCount?: number;
      venue?: string;
      openAccessPdf?: { url?: string } | null;
      externalIds?: { ArXiv?: string; DOI?: string };
      fieldsOfStudy?: string[] | null;
      url?: string;
    }>;
  };

  const out: ArxivPaper[] = [];
  for (const p of data.data ?? []) {
    const title = (p.title || '').replace(/\s+/g, ' ').trim();
    if (!title) continue;
    const arxivExt = p.externalIds?.ArXiv?.replace(/\//g, '_');
    const rawId = arxivExt || (p.paperId ? `s2-${p.paperId.slice(0, 24)}` : `s2-${Date.now()}-${out.length}`);
    const safeId = rawId.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 32);
    const pdfUrl =
      p.openAccessPdf?.url ||
      (arxivExt ? `https://arxiv.org/pdf/${arxivExt}.pdf` : '');
    const authors = (p.authors ?? [])
      .map((a) => a.name?.trim())
      .filter((n): n is string => Boolean(n));
    const fields = (p.fieldsOfStudy ?? []).filter(Boolean);

    out.push({
      arxivId: safeId,
      title,
      authors: authors.length > 0 ? authors : ['Semantic Scholar Author'],
      abstract: (p.abstract || '').trim() || 'Indexed via Semantic Scholar.',
      categories: fields.length > 0 ? fields.slice(0, 3) : ['Semantic Scholar'],
      faculty: fields[0] || 'Scholarly Research',
      publishedAt: p.publicationDate || (p.year ? `${p.year}-01-01` : ''),
      pdfUrl,
      landingUrl: p.url || (arxivExt ? `https://arxiv.org/abs/${arxivExt}` : ''),
      source: arxivExt ? 'arxiv' : 'semanticscholar',
      citationCount: typeof p.citationCount === 'number' ? p.citationCount : undefined,
      venue: p.venue || 'Semantic Scholar',
      doi: p.externalIds?.DOI,
    });
  }
  return out;
}

export async function searchAcademicPapers(
  query: string,
  facultyId = 'all',
  maxResults = 15,
  source: AcademicSearchSource = 'all'
): Promise<ArxivPaper[]> {
  const perSource = source === 'all' ? Math.max(6, Math.ceil(maxResults / 2)) : maxResults;

  const tasks: Promise<ArxivPaper[]>[] = [];
  if (source === 'all' || source === 'arxiv') {
    tasks.push(searchArxivPapers(query, facultyId, perSource));
  }
  if (source === 'all' || source === 'openalex') {
    tasks.push(searchOpenAlexPapers(query, facultyId, perSource));
  }
  if (source === 'all' || source === 'semanticscholar') {
    tasks.push(searchSemanticScholarPapers(query, perSource));
  }

  const settled = await Promise.allSettled(tasks);
  const combined: ArxivPaper[] = [];
  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      combined.push(...outcome.value);
    }
  }

  // Deduplicate by DOI or normalized title, keeping richest metadata (PDF URL + citations)
  const deduped: ArxivPaper[] = [];
  const keyToIdx = new Map<string, number>();
  for (const item of combined) {
    const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const key = item.doi ? `doi:${item.doi.toLowerCase()}` : `t:${normTitle}`;
    const existingIdx = keyToIdx.get(key) ?? keyToIdx.get(`t:${normTitle}`);
    if (existingIdx !== undefined) {
      const prev = deduped[existingIdx];
      deduped[existingIdx] = {
        ...prev,
        pdfUrl: prev.pdfUrl || item.pdfUrl,
        landingUrl: prev.landingUrl || item.landingUrl,
        citationCount: Math.max(prev.citationCount ?? 0, item.citationCount ?? 0) || undefined,
        venue: prev.venue && prev.venue !== 'arXiv' ? prev.venue : item.venue || prev.venue,
        doi: prev.doi || item.doi,
        abstract: prev.abstract.length >= item.abstract.length ? prev.abstract : item.abstract,
      };
      continue;
    }
    keyToIdx.set(key, deduped.length);
    keyToIdx.set(`t:${normTitle}`, deduped.length);
    deduped.push(item);
  }

  // Annotate already-ingested papers when PostgreSQL is connected (safe no-op if DB offline)
  let existingMap = new Map<string, { id: number; arxivId: string; chunkCount: number }>();
  try {
    const existingPapers = await db.select().from(papers);
    existingMap = new Map(existingPapers.map((p) => [p.arxivId, p]));
  } catch {
    // Database may not be initialized yet — still return free academic results
  }

  return deduped.slice(0, maxResults).map((p) => {
    const existing = existingMap.get(p.arxivId);
    return {
      ...p,
      ingested: Boolean(existing),
      chunkCount: existing?.chunkCount ?? 0,
      paperDbId: existing?.id,
    };
  });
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
  pdfUrl?: string;
  userId?: number | null;
  forceOffline?: boolean;
}): Promise<IngestionSummary> {
  const startedAt = performance.now();
  const safeId = sanitizeArxivId(params.arxivId);
  const isExternalPaper = safeId.startsWith('oa-') || safeId.startsWith('s2-');
  const resolvedPdfUrl = isExternalPaper
    ? (params.pdfUrl && isPublicHttpUrl(params.pdfUrl) ? params.pdfUrl : '')
    : `https://arxiv.org/pdf/${safeId}.pdf`;

  let pages: string[] = [];
  let localPdfPath: string | null = null;

  try {
    if (!isExternalPaper) {
      const fetched = await fetchAndCacheArxivPdf(safeId);
      localPdfPath = fetched.localPath;
      const extracted = await extractPdfTextPages(new Uint8Array(fetched.buffer));
      pages = Array.isArray(extracted.text)
        ? extracted.text.filter((p) => p && p.trim().length > 0)
        : [String(extracted.text ?? '')];
    } else if (resolvedPdfUrl) {
      const resp = await fetch(resolvedPdfUrl, {
        headers: { 'User-Agent': 'LuminaChatbotResearchAssistant/1.0' },
        signal: AbortSignal.timeout(15000),
      });
      if (resp.ok) {
        const buffer = Buffer.from(await resp.arrayBuffer());
        if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
          const cachePath = getSafeCachedPdfPath(safeId);
          fs.writeFileSync(cachePath, buffer);
          localPdfPath = cachePath;
          const extracted = await extractPdfTextPages(new Uint8Array(buffer));
          pages = Array.isArray(extracted.text)
            ? extracted.text.filter((p) => p && p.trim().length > 0)
            : [String(extracted.text ?? '')];
        }
      }
    }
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
        pdfUrl: resolvedPdfUrl,
        localPdfPath,
        chunkCount: chunks.length,
      })
      .returning();
    paperId = inserted[0].id;
  }

  const hasEmbRes = await pool.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = 'document_embedding'
     ) AS exists`
  );
  const canStoreVectors = Boolean(hasEmbRes.rows[0]?.exists);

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

    if (canStoreVectors) {
      await db.insert(documentEmbedding).values({
        docId,
        embedding: vec,
      });
    }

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

  const hasEmbRes = await pool.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = 'document_embedding'
     ) AS exists`
  );
  const canStoreVectors = Boolean(hasEmbRes.rows[0]?.exists);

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
    if (canStoreVectors) {
      await db.insert(documentEmbedding).values({
        docId: docRow[0].id,
        embedding: vectors[i],
      });
    }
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

const ALLOWED_LOCAL_EXTENSIONS = new Set(['.pdf', '.md', '.markdown', '.txt']);
const MAX_LOCAL_PDF_BYTES = 15 * 1024 * 1024;
const MAX_LOCAL_TEXT_BYTES = 2 * 1024 * 1024;

export async function ingestLocalUploadedFile(params: {
  fileName: string;
  base64Data?: string;
  textContent?: string;
  faculty?: string;
  userId?: number | null;
}): Promise<IngestionSummary> {
  const startedAt = performance.now();
  const baseName = path.basename(String(params.fileName || '').trim());
  const ext = path.extname(baseName).toLowerCase();

  if (!baseName || !ALLOWED_LOCAL_EXTENSIONS.has(ext)) {
    throw new Error('Unsupported file type. Upload .pdf, .md, .markdown, or .txt files only.');
  }

  const cleanTitle =
    baseName
      .slice(0, baseName.length - ext.length)
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180) || 'Uploaded Local Document';

  const faculty = String(params.faculty || 'Local Uploads').trim().slice(0, 80) || 'Local Uploads';
  const uniqueSuffix = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;

  let slug: string;
  let pages: string[] = [];
  let localPdfPath: string | null = null;
  let authors = 'Local Upload';
  let categories = 'local.upload';
  let abstract = '';

  if (ext === '.pdf') {
    const rawBase64 = String(params.base64Data || '').replace(/^data:[^;]+;base64,/i, '').trim();
    if (!rawBase64) {
      throw new Error('PDF upload payload is empty.');
    }
    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_LOCAL_PDF_BYTES) {
      throw new Error('PDF file exceeds the 15 MB local upload limit.');
    }
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new Error('Uploaded file is not a valid PDF document.');
    }

    slug = sanitizeArxivId(`localpdf-${uniqueSuffix}`);
    localPdfPath = getSafeCachedPdfPath(slug);
    fs.writeFileSync(localPdfPath, buffer);
    authors = 'Local PDF Upload';
    categories = 'local.pdf';

    try {
      const extracted = await extractPdfTextPages(new Uint8Array(buffer));
      pages = Array.isArray(extracted.text)
        ? extracted.text.map((p) => String(p ?? '')).filter((p) => p.trim().length > 0)
        : [String(extracted.text ?? '')].filter((p) => p.trim().length > 0);
    } catch (pdfErr) {
      console.warn(`Local PDF text extraction warning for ${cleanTitle}:`, pdfErr);
    }

    if (pages.length === 0) {
      pages = [
        `${cleanTitle}\n\nUploaded local PDF cached offline. No selectable text layer was detected in this PDF (it may be scanned images).`,
      ];
    }
    abstract = pages[0].replace(/\s+/g, ' ').trim().slice(0, 420);
  } else {
    let decodedText = typeof params.textContent === 'string' ? params.textContent : '';
    if (!decodedText && params.base64Data) {
      const rawBase64 = String(params.base64Data).replace(/^data:[^;]+;base64,/i, '').trim();
      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.length > MAX_LOCAL_TEXT_BYTES) {
        throw new Error('Markdown or text file exceeds the 2 MB local upload limit.');
      }
      decodedText = buffer.toString('utf-8');
    } else if (Buffer.byteLength(decodedText, 'utf-8') > MAX_LOCAL_TEXT_BYTES) {
      throw new Error('Markdown or text file exceeds the 2 MB local upload limit.');
    }

    const trimmedText = decodedText.trim();
    if (trimmedText.length < 20) {
      throw new Error('Document text is too short (minimum 20 characters required).');
    }

    slug = sanitizeArxivId(`localdoc-${uniqueSuffix}`);
    authors = ext === '.txt' ? 'Local Text Document' : 'Local Markdown Document';
    categories = ext === '.txt' ? 'local.txt' : 'local.markdown';

    // Partition long text into logical ~4,000-character sections for clean page/section indexing
    const SECTION_SIZE = 4000;
    for (let offset = 0; offset < trimmedText.length && pages.length < 60; offset += SECTION_SIZE) {
      pages.push(trimmedText.slice(offset, offset + SECTION_SIZE));
    }
    abstract = trimmedText.replace(/\s+/g, ' ').slice(0, 420);
  }

  const boundedPages = pages.slice(0, 60);
  const { chunks, language, skippedShort, noiseRemoved } = processPagesIntoChunks(boundedPages);
  const boundedChunks = chunks.slice(0, 220);

  if (boundedChunks.length === 0) {
    boundedChunks.push({
      chunkIndex: 0,
      pageNumber: 1,
      rawContent: abstract || cleanTitle,
      normalizedContent: abstract || cleanTitle,
    });
  }

  const { vectors, engine } = await generateEmbeddings384(
    boundedChunks.map((c) => c.normalizedContent),
    false
  );

  const insertedPaper = await db
    .insert(papers)
    .values({
      userId: params.userId ?? null,
      arxivId: slug,
      title: cleanTitle,
      authors,
      abstract: abstract || cleanTitle,
      faculty,
      categories,
      publishedAt: new Date().toISOString().slice(0, 10),
      pdfUrl: '',
      localPdfPath,
      chunkCount: boundedChunks.length,
    })
    .returning();

  const paperId = insertedPaper[0].id;

  const hasEmbRes = await pool.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = 'document_embedding'
     ) AS exists`
  );
  const canStoreVectors = Boolean(hasEmbRes.rows[0]?.exists);

  let successfulInserts = 0;
  for (let i = 0; i < boundedChunks.length; i++) {
    const chunk = boundedChunks[i];
    const docRow = await db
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

    await pool.query(
      `UPDATE document SET content_tsvector = to_tsvector('simple', content) WHERE id = $1`,
      [docRow[0].id]
    );
    if (canStoreVectors) {
      await db.insert(documentEmbedding).values({
        docId: docRow[0].id,
        embedding: vectors[i],
      });
    }
    successfulInserts++;
  }

  await db
    .update(papers)
    .set({ chunkCount: successfulInserts })
    .where(eq(papers.id, paperId));

  bm25Engine.markDirty();

  return {
    paperId,
    arxivId: slug,
    title: cleanTitle,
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

export async function getLocalPaperPdfBuffer(
  idOrSlug: number | string
): Promise<{ buffer: Buffer; title: string; arxivId: string }> {
  let row: typeof papers.$inferSelect | undefined;

  if (typeof idOrSlug === 'number' && Number.isInteger(idOrSlug) && idOrSlug > 0) {
    const found = await db.select().from(papers).where(eq(papers.id, idOrSlug)).limit(1);
    row = found[0];
  } else {
    const safeSlug = sanitizeArxivId(String(idOrSlug));
    const found = await db.select().from(papers).where(eq(papers.arxivId, safeSlug)).limit(1);
    row = found[0];
  }

  if (!row || !row.localPdfPath) {
    throw new Error('Local PDF file not found for this document.');
  }

  ensurePdfCacheDir();
  const resolved = path.resolve(row.localPdfPath);
  if (!resolved.startsWith(PDF_CACHE_DIR + path.sep)) {
    throw new Error('Blocked unsafe PDF cache path.');
  }
  if (!fs.existsSync(resolved)) {
    throw new Error('Cached PDF file is missing on disk.');
  }

  const buffer = fs.readFileSync(resolved);
  return {
    buffer,
    title: row.title,
    arxivId: row.arxivId,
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

    const hasEmbRes = await pool.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'document_embedding'
       ) AS exists`
    );
    const canStoreVectors = Boolean(hasEmbRes.rows[0]?.exists);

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
      if (canStoreVectors) {
        await db.insert(documentEmbedding).values({
          docId: docRow[0].id,
          embedding: vectors[i],
        });
      }
      totalInserted++;
    }
  }

  bm25Engine.markDirty();
  return totalInserted;
}
