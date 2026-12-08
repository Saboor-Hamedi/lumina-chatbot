/**
 * Text Cleansing, Noise Removal, Tokenization & Recursive Chunking Pipeline
 * Ported & enhanced from Saboor-Hamedi/hybrid-search (backup/pre-clean-hybrid):
 * - src/core/utils/text_cleansing.py
 * - src/core/utils/text_properties.py
 * - src/core/ingestion/insert_pdf_chunks.py
 */

export const CHUNK_SIZE = 500;
export const CHUNK_OVERLAP = 50;
export const MIN_ELEMENT_LENGTH = 15;
export const MIN_CHUNK_LENGTH = 25;

const HEADER_PATTERNS = [
  /^chapter\s+\d+.*$/gim,
  /^ai engineering.*$/gim,
  /^arXiv:\d{4}\.\d{4,5}(?:v\d+)?\s+\[[^\]]+\].*$/gim,
  /^preprint\.?\s*under review.*$/gim,
  /^published as a conference paper.*$/gim,
  /^proceedings of the .*$/gim,
  /^copyright\s*©?.*$/gim,
  /^licensed under creative commons.*$/gim,
];

const FOOTER_PATTERNS = [
  /^\s*\d+\s*$/gm,
  /^\s*page\s+\d+\s*(?:of\s*\d+)?\s*$/gim,
  /^\s*©\s*\d{4}.*$/gim,
];

const SEPARATORS = ['\n\n', '\n', '. ', '! ', '? ', ' ', ''];

export const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'at', 'by',
  'for', 'with', 'about', 'against', 'between', 'into', 'through', 'during', 'before',
  'after', 'above', 'below', 'to', 'from', 'up', 'down', 'in', 'out', 'on', 'off',
  'over', 'under', 'again', 'further', 'once', 'here', 'there', 'where', 'why', 'how',
  'all', 'any', 'both', 'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no',
  'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 'can', 'will',
  'just', 'should', 'now', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'having', 'do', 'does', 'did', 'doing', 'what', 'which', 'who',
  'whom', 'this', 'that', 'these', 'those', 'of', 'as', 'it', 'its', 'they', 'them',
  'their', 'we', 'our', 'you', 'your', 'he', 'she', 'him', 'her', 'his', 'may', 'might',
  'must', 'shall', 'would', 'could', 'also', 'however', 'thus', 'therefore', 'et', 'al',
]);

/**
 * Replaces PDF ligatures, zero-width glyphs, control chars, and OCR symbol noise.
 */
export function stripControlAndLigatureNoise(text: string): string {
  if (!text) return '';
  return text
    .replace(/\uFB00/g, 'ff')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/\uFB03/g, 'ffi')
    .replace(/\uFB04/g, 'ffl')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/[•▪▫◆◇■□●○►▸→←↑↓★☆]+/g, ' ')
    .replace(/[_=~*#]{3,}/g, ' ')
    .replace(/-{3,}/g, ' ');
}

/**
 * Port & enhancement of clean_page_content() from text_cleansing.py
 * Removes Table of Contents dot leaders, divider rules, OCR symbol-heavy lines, and page counters.
 */
export function cleanPageContent(text: string): string {
  if (!text) return '';
  let out = stripControlAndLigatureNoise(text);
  // 1. Remove artifacts like "3----------"
  out = out.replace(/\d+-{3,}/g, '');
  // 2. Remove Table of Contents dot leaders ("Introduction ......... 1")
  out = out.replace(/.*\.{4,}\s*\d+.*/g, '');
  // 3. Remove standalone page numbers & Roman numerals
  out = out.replace(/^\s*(?:\d+|[ivxlcdm]{1,5})\s*$/gim, '');
  // 4. Filter very short noise lines (< 5 chars) or lines with > 48% non-alphanumeric symbol noise
  const lines = out.split('\n').filter((line) => {
    const trimmed = line.trim();
    if (trimmed.length < 5) return false;
    const alnumCount = (trimmed.match(/[a-zA-Z0-9\u00C0-\u024F\u0600-\u06FF]/g) ?? []).length;
    const ratio = alnumCount / trimmed.length;
    if (ratio < 0.48) return false;
    // Drop pure DOI / URL / numeric table rows
    if (/^(?:doi:|https?:\/\/|arxiv:\d)/i.test(trimmed) && trimmed.split(/\s+/).length <= 3) {
      return false;
    }
    return true;
  });
  return lines.join('\n');
}

/**
 * Port of remove_header_footer() from insert_pdf_chunks.py
 */
export function removeHeaderFooter(text: string): string {
  if (!text) return '';
  let out = text;
  for (const pattern of [...HEADER_PATTERNS, ...FOOTER_PATTERNS]) {
    out = out.replace(pattern, '');
  }
  return out.trim();
}

/**
 * Port & enhancement of clean_text() from text_properties.py
 */
export function cleanText(text: string, preserveFormat = true): string {
  if (!text) return '';
  let out = stripControlAndLigatureNoise(text.normalize('NFKC'));

  // Remove Rich formatting tags & HTML leftovers
  out = out.replace(/<\/?[a-z][^>]*>/gi, ' ');
  out = out.replace(/\[\/?[a-z]+\]/gi, '');

  // Fix hyphenated line breaks across PDF columns/lines
  out = out.replace(/(\w)-\s*\n\s*(\w)/g, '$1$2');
  out = out.replace(/(\w)\s*-\s*(\w)/g, '$1-$2');

  if (preserveFormat) {
    out = out.replace(/\n\s*\n+/g, '\n\n');
    out = out.replace(/(?<!\n)\n(?!\n)/g, ' ');
  } else {
    out = out.replace(/\n+/g, ' ');
  }

  // Strip URLs, emails, handles, hashtags, DOIs
  out = out.replace(/https?:\/\/[^\s)]+/g, '');
  out = out.replace(/\bdoi:\s*10\.\d{4,9}\/[-._;()/:A-Z0-9]+/gi, '');
  out = out.replace(/\b\w+@\w+\.\w+\b/g, '');
  out = out.replace(/@\w+/g, '');
  out = out.replace(/#\w+/g, '');

  // Collapse repeated character OCR glitches (e.g. "aaaaaaa" -> "aa")
  out = out.replace(/(.)\1{4,}/g, '$1$1');

  // Normalize horizontal whitespace & line padding
  out = out.replace(/[ \t]+/g, ' ');
  out = out.replace(/^\s+/gm, '');
  out = out.replace(/\s+$/gm, '');

  // Smart punctuation normalization
  out = out.replace(/([!?])\1+/g, '$1');
  out = out.replace(/\.{4,}/g, '...');
  out = out.replace(/\s+([.,!?;:])/g, '$1');
  out = out.replace(/([.,!?;:])\s+/g, '$1 ');

  // Remove common PDF/OCR page artifacts
  out = out.replace(/\bPage\s+\d+\s*(?:of\s*\d+)?\b/gi, '');
  out = out.replace(/\b\d{1,3}\s*\/\s*\d{1,3}\b/g, '');
  out = out.replace(/^\s*[\divx]+\s*$/gm, '');

  // Ensure proper sentence spacing
  out = out.replace(/\.([a-zA-Z])/g, '. $1');

  return out.trim();
}

/**
 * Port of normalize_content() from text_properties.py
 * Used for BM25 tokenization, FTS indexing, and embedding input consistency.
 */
export function normalizeContent(text: string): string {
  if (!text) return '';
  return stripControlAndLigatureNoise(text)
    .normalize('NFKC')
    .trim()
    .split(/\s+/)
    .join(' ')
    .toLowerCase();
}

/**
 * Strips conversational filler, stray punctuation, and stopwords from search queries
 * while preserving key acronyms (e.g. "rag", "bm25", "rrf", "hnsw", "llm").
 */
export function extractMeaningfulTokens(text: string): string[] {
  const norm = normalizeContent(text);
  if (!norm) return [];
  const raw = norm
    .replace(/\[[0-9,\s-]+\]/g, ' ') // strip inline academic citation brackets like [1, 2]
    .split(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/)
    .filter((t) => t.length >= 2);

  const filtered = raw.filter((t) => {
    if (/^\d+$/.test(t)) return false; // drop isolated numbers
    if (STOPWORDS.has(t)) return false;
    return true;
  });

  // Fallback to non-empty raw tokens if query was purely stopwords
  return filtered.length > 0 ? filtered : raw;
}

/**
 * Clean query string for high-precision BM25 / FTS / Dense retrieval (removes noise words & symbols).
 */
export function cleanSearchQuery(query: string): string {
  const cleaned = stripControlAndLigatureNoise(query)
    .replace(/[?!@#$%^&*()_+={}[\]|\\:;"'<>~`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

/**
 * Detects noisy low-signal chunks (pure bibliography noise, OCR symbol soup, boilerplate).
 */
export function isNoiseChunk(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < MIN_CHUNK_LENGTH) return true;

  const letters = (trimmed.match(/[a-zA-Z\u00C0-\u024F\u0600-\u06FF]/g) ?? []).length;
  const letterRatio = letters / trimmed.length;
  if (letterRatio < 0.45) return true;

  const meaningful = extractMeaningfulTokens(trimmed);
  if (meaningful.length < 4) return true;

  // Reject pure bibliography / reference dumps where > 60% of tokens are initials/years
  const citationMarkers = (trimmed.match(/\b(?:19|20)\d{2}\b|\bet al\.|\bvol\.|\bpp\./gi) ?? []).length;
  if (citationMarkers >= 6 && meaningful.length < 18) return true;

  return false;
}

/**
 * Lightweight stopword-based language detector matching languages.py behavior
 */
export function detectLanguage(text: string): string {
  const sample = normalizeContent(text).slice(0, 1200);
  if (!sample) return 'en';

  if (/[\u0600-\u06FF]/.test(sample)) return 'fa';
  if (/[\u4E00-\u9FFF]/.test(sample)) return 'zh';
  if (/[\u0400-\u04FF]/.test(sample)) return 'ru';

  const tokens = new Set(sample.split(/[^a-zA-ZÀ-ÿ]+/));
  const scores: Record<string, number> = {
    en: 0,
    de: 0,
    fr: 0,
    es: 0,
  };

  const stopMap: Record<string, string[]> = {
    en: ['the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'which'],
    de: ['der', 'die', 'das', 'und', 'für', 'mit', 'nicht', 'ein', 'eine'],
    fr: ['les', 'des', 'une', 'pour', 'dans', 'avec', 'par', 'sur', 'est'],
    es: ['los', 'las', 'una', 'para', 'con', 'por', 'que', 'del', 'como'],
  };

  for (const [lang, words] of Object.entries(stopMap)) {
    for (const w of words) {
      if (tokens.has(w)) scores[lang]++;
    }
  }

  let bestLang = 'en';
  let bestScore = scores.en;
  for (const [lang, score] of Object.entries(scores)) {
    if (score > bestScore) {
      bestLang = lang;
      bestScore = score;
    }
  }
  return bestLang;
}

/**
 * Port of RecursiveCharacterTextSplitter(chunk_size=500, chunk_overlap=50)
 * from insert_pdf_chunks.py
 */
export function recursiveCharacterSplit(
  text: string,
  chunkSize = CHUNK_SIZE,
  chunkOverlap = CHUNK_OVERLAP,
  separators = SEPARATORS
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= chunkSize) return [trimmed];

  const sep = separators.find((s) => s === '' || trimmed.includes(s)) ?? '';
  const remainingSeps = separators.slice(separators.indexOf(sep) + 1);

  const rawParts = sep === '' ? [...trimmed] : trimmed.split(sep);
  const chunks: string[] = [];
  let current = '';

  for (const part of rawParts) {
    const piece = sep === '' ? part : current ? `${sep}${part}` : part;
    if ((current + piece).length <= chunkSize) {
      current += piece;
    } else {
      if (current.trim()) {
        chunks.push(current.trim());
      }
      if (part.length > chunkSize && remainingSeps.length > 0) {
        const subChunks = recursiveCharacterSplit(part, chunkSize, chunkOverlap, remainingSeps);
        chunks.push(...subChunks);
        current = '';
      } else {
        const overlapPrefix =
          chunkOverlap > 0 && current.length > chunkOverlap
            ? current.slice(current.length - chunkOverlap)
            : '';
        current = `${overlapPrefix}${overlapPrefix && sep ? sep : ''}${part}`.trim();
      }
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

export interface PreparedChunk {
  rawContent: string;
  normalizedContent: string;
  chunkIndex: number;
  pageNumber: number;
}

/**
 * Full page-level PDF ingestion cleansing, noise filtering & chunking pipeline
 */
export function processPagesIntoChunks(pages: string[]): {
  chunks: PreparedChunk[];
  language: string;
  skippedShort: number;
  noiseRemoved: number;
} {
  const sampleText = pages.slice(0, 5).join(' ').slice(0, 2000);
  const language = detectLanguage(sampleText);

  const chunks: PreparedChunk[] = [];
  let skippedShort = 0;
  let noiseRemoved = 0;
  let globalIndex = 0;

  pages.forEach((rawPage, idx) => {
    const pageNumber = idx + 1;
    // Skip likely Table of Contents or pure References pages
    const pageHead = rawPage.slice(0, 140).toLowerCase();
    if (pageHead.includes('table of contents')) {
      noiseRemoved++;
      return;
    }

    const cleanedPage = cleanText(removeHeaderFooter(cleanPageContent(rawPage)), true);
    if (cleanedPage.length < MIN_ELEMENT_LENGTH) {
      skippedShort++;
      return;
    }

    const splitChunks = recursiveCharacterSplit(cleanedPage, CHUNK_SIZE, CHUNK_OVERLAP);
    for (const rawChunk of splitChunks) {
      const cleanRaw = rawChunk.trim();
      const normalized = normalizeContent(cleanRaw);
      if (normalized.length < MIN_CHUNK_LENGTH) {
        skippedShort++;
        continue;
      }
      if (isNoiseChunk(cleanRaw)) {
        noiseRemoved++;
        continue;
      }

      chunks.push({
        rawContent: cleanRaw,
        normalizedContent: normalized,
        chunkIndex: globalIndex++,
        pageNumber,
      });
    }
  });

  return { chunks, language, skippedShort, noiseRemoved };
}
