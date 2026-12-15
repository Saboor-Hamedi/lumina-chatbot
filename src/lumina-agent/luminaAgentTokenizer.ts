import { getEncoding, type Tiktoken } from 'js-tiktoken';
import { extractMeaningfulTokens, normalizeContent, STOPWORDS } from '../services/textPipeline.ts';

let o200kEncoder: Tiktoken | null = null;
let cl100kEncoder: Tiktoken | null = null;

function getO200k(): Tiktoken {
  if (!o200kEncoder) {
    o200kEncoder = getEncoding('o200k_base');
  }
  return o200kEncoder;
}

function getCl100k(): Tiktoken {
  if (!cl100kEncoder) {
    cl100kEncoder = getEncoding('cl100k_base');
  }
  return cl100kEncoder;
}

export interface TokenSamplePiece {
  id: number;
  piece: string;
}

export interface BpeEncodingStats {
  encoding: 'o200k_base' | 'cl100k_base';
  tokenCount: number;
  charsPerToken: number;
  sampleTokens: TokenSamplePiece[];
}

export interface TokenAnalysisResult {
  sourceTextPreview: string;
  characterCount: number;
  byteCount: number;
  lineCount: number;
  wordCount: number;
  o200k: BpeEncodingStats;
  cl100k: BpeEncodingStats;
  lexical: {
    totalMeaningful: number;
    uniqueMeaningful: number;
    stopwordCount: number;
    topFrequencies: Array<{ token: string; count: number }>;
  };
}

const TOKENIZE_INTENT_RE =
  /\b(tokenize|tokenise|tokenization|tokenisation|bpe|tiktoken|o200k_base|cl100k_base|token\s+count|count\s+(?:the\s+)?tokens|how\s+many\s+tokens|show\s+(?:me\s+)?(?:the\s+)?tokens|split\s+into\s+tokens|lexical\s+tokens)\b/i;

export function detectTokenizationRequest(prompt: string): boolean {
  return TOKENIZE_INTENT_RE.test(prompt);
}

function makeVisiblePiece(rawPiece: string): string {
  return rawPiece
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/ /g, '␣');
}

function encodeWithStats(
  encoder: Tiktoken,
  encoding: 'o200k_base' | 'cl100k_base',
  text: string,
  maxPreviewTokens = 48
): BpeEncodingStats {
  const ids = encoder.encode(text);
  const sampleTokens: TokenSamplePiece[] = ids.slice(0, maxPreviewTokens).map((id) => ({
    id,
    piece: makeVisiblePiece(encoder.decode([id])),
  }));
  const charsPerToken = ids.length > 0 ? Number((text.length / ids.length).toFixed(2)) : 0;
  return {
    encoding,
    tokenCount: ids.length,
    charsPerToken,
    sampleTokens,
  };
}

/**
 * Extracts the target text the user wants tokenized from their prompt or recent thread context.
 */
export function extractTextToTokenize(
  prompt: string,
  recentMessages: Array<{ role: string; content: string }> = []
): string {
  const trimmed = prompt.trim();

  // 1. Fenced code block inside prompt
  const fenceMatch = trimmed.match(/```(?:\w+)?\n([\s\S]*?)```/);
  if (fenceMatch?.[1]?.trim()) {
    return fenceMatch[1].trim();
  }

  // 2. Quoted target inside prompt
  const doubleQuoted = trimmed.match(/"([^"]{2,})"/);
  if (doubleQuoted?.[1]) return doubleQuoted[1];

  const singleQuoted = trimmed.match(/'([^']{2,})'/);
  if (singleQuoted?.[1]) return singleQuoted[1];

  // 3. Explicit colon target: "tokenize this: Hello world"
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx !== -1 && colonIdx < 60) {
    const afterColon = trimmed.slice(colonIdx + 1).trim();
    if (afterColon.length >= 2) return afterColon;
  }

  // 4. Reference to prior assistant or user message
  if (
    /\b(previous|last|above|that)\s+(message|response|answer|text|paragraph|output)\b/i.test(trimmed) &&
    recentMessages.length > 1
  ) {
    const prev = [...recentMessages]
      .slice(0, -1)
      .reverse()
      .find((m) => m.content.trim().length > 0);
    if (prev) return prev.content.trim();
  }

  // 5. Strip command prefix if present
  const stripped = trimmed
    .replace(
      /^(?:please\s+)?(?:can\s+you\s+)?(?:tokenize|tokenise|count\s+tokens\s+(?:in|for|of)|show\s+tokens\s+(?:for|in|of))\s+/i,
      ''
    )
    .trim();

  return stripped.length >= 2 ? stripped : trimmed;
}

export function analyzeTokenization(text: string): TokenAnalysisResult {
  const safeText = text ?? '';
  const encO200k = getO200k();
  const encCl100k = getCl100k();

  const o200k = encodeWithStats(encO200k, 'o200k_base', safeText);
  const cl100k = encodeWithStats(encCl100k, 'cl100k_base', safeText);

  const normalized = normalizeContent(safeText);
  const allWords = normalized ? normalized.split(/\s+/).filter(Boolean) : [];
  const rawAlnumWords = normalized
    ? normalized.split(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/).filter((w) => w.length >= 2)
    : [];
  const stopwordCount = rawAlnumWords.filter((w) => STOPWORDS.has(w)).length;
  const meaningful = extractMeaningfulTokens(safeText);

  const freqMap = new Map<string, number>();
  for (const tok of meaningful) {
    freqMap.set(tok, (freqMap.get(tok) ?? 0) + 1);
  }
  const topFrequencies = [...freqMap.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([token, count]) => ({ token, count }));

  return {
    sourceTextPreview: safeText.length > 220 ? `${safeText.slice(0, 220)}…` : safeText,
    characterCount: safeText.length,
    byteCount: Buffer.byteLength(safeText, 'utf8'),
    lineCount: safeText ? safeText.split(/\r?\n/).length : 0,
    wordCount: allWords.length,
    o200k,
    cl100k,
    lexical: {
      totalMeaningful: meaningful.length,
      uniqueMeaningful: freqMap.size,
      stopwordCount,
      topFrequencies,
    },
  };
}

export function formatTokenizationPromptBlock(analysis: TokenAnalysisResult): string {
  const o200kPreview = analysis.o200k.sampleTokens
    .map((t) => `[${t.id}:"${t.piece}"]`)
    .join(' ');
  const cl100kPreview = analysis.cl100k.sampleTokens
    .slice(0, 28)
    .map((t) => `[${t.id}:"${t.piece}"]`)
    .join(' ');
  const topLex =
    analysis.lexical.topFrequencies.length > 0
      ? analysis.lexical.topFrequencies.map((f) => `${f.token} (${f.count})`).join(', ')
      : 'none';

  return [
    'EXACT TOKENIZER TOOL RESULT (computed deterministically with tiktoken + Lumina lexical pipeline — use these exact counts and token IDs, never estimate):',
    `- Target preview: "${analysis.sourceTextPreview.replace(/\n/g, '\\n')}"`,
    `- Size: ${analysis.characterCount} chars, ${analysis.byteCount} UTF-8 bytes, ${analysis.wordCount} words, ${analysis.lineCount} lines`,
    `- BPE o200k_base (GPT-4o / modern): ${analysis.o200k.tokenCount} tokens (${analysis.o200k.charsPerToken} chars/token)`,
    `- BPE cl100k_base (GPT-4 / embedding standard): ${analysis.cl100k.tokenCount} tokens (${analysis.cl100k.charsPerToken} chars/token)`,
    `- Lexical / BM25 tokens (stopwords removed): ${analysis.lexical.totalMeaningful} total, ${analysis.lexical.uniqueMeaningful} unique, ${analysis.lexical.stopwordCount} stopwords`,
    `- Top lexical terms: ${topLex}`,
    `- First o200k_base tokens (␣ = space): ${o200kPreview || '(empty)'}`,
    `- First cl100k_base tokens (␣ = space): ${cl100kPreview || '(empty)'}`,
  ].join('\n');
}
