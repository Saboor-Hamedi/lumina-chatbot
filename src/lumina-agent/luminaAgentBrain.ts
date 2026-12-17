import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { computeFastLocalEmbedding384 } from '../services/embeddings.ts';
import { extractMeaningfulTokens } from '../services/textPipeline.ts';

export interface BrainChunk {
  id: string;
  sourceFile: string;
  title: string;
  heading: string;
  content: string;
  tokens: string[];
  termFreqs: Record<string, number>;
  length: number;
  embedding: number[];
}

export interface BrainIndexFile {
  version: 1;
  fingerprint: string;
  indexedAt: string;
  avgDocLength: number;
  docFreq: Record<string, number>;
  chunks: BrainChunk[];
}

export interface BrainSearchHit {
  title: string;
  heading: string;
  content: string;
  sourceFile: string;
  score: number;
}

function resolveAppDataDir(): string {
  if (process.env.LUMINA_DATA_DIR) return process.env.LUMINA_DATA_DIR;
  const home = os.homedir();
  if (process.platform === 'win32') {
    const base = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return path.join(base, 'ai.lumina.chatbot');
  }
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'ai.lumina.chatbot');
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  return path.join(xdg, 'ai.lumina.chatbot');
}

const APP_DATA_BRAIN_DIR = path.join(resolveAppDataDir(), 'brain');
const BRAIN_INDEX_PATH = path.join(APP_DATA_BRAIN_DIR, 'index.json');

let cachedBrain: BrainIndexFile | null = null;
let indexingPromise: Promise<BrainIndexFile | null> | null = null;

function resolveSourceBrainDir(): string | null {
  const candidates: string[] = [
    ...(process.env.LUMINA_BRAIN_DIR ? [process.env.LUMINA_BRAIN_DIR] : []),
    path.join(process.cwd(), 'brain'),
    path.join(process.cwd(), 'src-tauri', 'resources', 'brain'),
  ];
  if (process.argv[1]) {
    candidates.unshift(path.join(path.dirname(path.resolve(process.argv[1])), 'brain'));
  }
  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        const mdFiles = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
        if (mdFiles.length > 0) return dir;
      }
    } catch {
      // Try next candidate
    }
  }
  // Fallback: if app-data brain already has synced markdown files
  try {
    if (fs.existsSync(APP_DATA_BRAIN_DIR)) {
      const mdFiles = fs.readdirSync(APP_DATA_BRAIN_DIR).filter((f) => f.endsWith('.md'));
      if (mdFiles.length > 0) return APP_DATA_BRAIN_DIR;
    }
  } catch {
    // Ignore
  }
  return null;
}

function splitMarkdownIntoChunks(sourceFile: string, rawMarkdown: string): BrainChunk[] {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const titleMatch = normalized.match(/^#\s+(.+)$/m);
  const docTitle = titleMatch?.[1]?.trim() || sourceFile.replace(/\.md$/i, '');

  // Split by ## headings so each section is a crisp semantic unit
  const rawSections = normalized.split(/(?=^##\s+)/m).map((s) => s.trim()).filter(Boolean);
  const chunks: BrainChunk[] = [];

  for (let i = 0; i < rawSections.length; i++) {
    const sec = rawSections[i];
    const h2 = sec.match(/^##\s+(.+)$/m);
    const heading = h2?.[1]?.trim() || docTitle;
    const body = sec.replace(/^#{1,2}\s+.+\n?/, '').trim();
    if (!body || body.length < 20) continue;

    const fullText = `${docTitle} — ${heading}\n${body}`;
    const tokens = extractMeaningfulTokens(fullText);
    const termFreqs: Record<string, number> = {};
    for (const t of tokens) {
      termFreqs[t] = (termFreqs[t] ?? 0) + 1;
    }

    chunks.push({
      id: `${sourceFile}#${i}`,
      sourceFile,
      title: docTitle,
      heading,
      content: body,
      tokens,
      termFreqs,
      length: tokens.length || 1,
      embedding: computeFastLocalEmbedding384(fullText),
    });
  }

  return chunks;
}

function buildBrainIndex(sourceDir: string): BrainIndexFile | null {
  const files = fs
    .readdirSync(sourceDir)
    .filter((f) => f.endsWith('.md'))
    .sort();
  if (files.length === 0) return null;

  fs.mkdirSync(APP_DATA_BRAIN_DIR, { recursive: true });

  const hash = crypto.createHash('sha256');
  const contents: Array<{ file: string; text: string }> = [];

  for (const file of files) {
    const srcPath = path.join(sourceDir, file);
    const text = fs.readFileSync(srcPath, 'utf8');
    hash.update(file).update('\0').update(text).update('\0');
    contents.push({ file, text });

    // Mirror source .md into %APPDATA%/ai.lumina.chatbot/brain/ naturally
    const destPath = path.join(APP_DATA_BRAIN_DIR, file);
    if (path.resolve(srcPath) !== path.resolve(destPath)) {
      try {
        fs.writeFileSync(destPath, text, 'utf8');
      } catch {
        // Non-fatal
      }
    }
  }

  const fingerprint = hash.digest('hex');

  // Fast path: reuse existing on-disk index if source brain docs haven't changed
  if (fs.existsSync(BRAIN_INDEX_PATH)) {
    try {
      const existing = JSON.parse(fs.readFileSync(BRAIN_INDEX_PATH, 'utf8')) as BrainIndexFile;
      if (existing.version === 1 && existing.fingerprint === fingerprint && Array.isArray(existing.chunks)) {
        return existing;
      }
    } catch {
      // Rebuild cleanly
    }
  }

  const chunks: BrainChunk[] = [];
  for (const { file, text } of contents) {
    chunks.push(...splitMarkdownIntoChunks(file, text));
  }
  if (chunks.length === 0) return null;

  const docFreq: Record<string, number> = {};
  let totalLen = 0;
  for (const c of chunks) {
    totalLen += c.length;
    for (const term of Object.keys(c.termFreqs)) {
      docFreq[term] = (docFreq[term] ?? 0) + 1;
    }
  }

  const index: BrainIndexFile = {
    version: 1,
    fingerprint,
    indexedAt: new Date().toISOString(),
    avgDocLength: totalLen / chunks.length,
    docFreq,
    chunks,
  };

  // Atomic save into %APPDATA%/ai.lumina.chatbot/brain/index.json
  const tmpPath = `${BRAIN_INDEX_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(index), 'utf8');
  fs.renameSync(tmpPath, BRAIN_INDEX_PATH);
  return index;
}

/**
 * Starts background brain indexing & embedding (384-d local vectors + statistical BM25)
 * into `<appData>/ai.lumina.chatbot/brain/index.json` without blocking server startup.
 */
export function initLuminaBrainInBackground(): void {
  if (cachedBrain || indexingPromise) return;
  indexingPromise = new Promise((resolve) => {
    setImmediate(() => {
      try {
        const sourceDir = resolveSourceBrainDir();
        if (sourceDir) {
          cachedBrain = buildBrainIndex(sourceDir);
        }
      } catch {
        // Non-fatal: chat still works even if app-data is read-only
      } finally {
        resolve(cachedBrain);
      }
    });
  });
}

function getLoadedBrain(): BrainIndexFile | null {
  if (cachedBrain) return cachedBrain;
  if (fs.existsSync(BRAIN_INDEX_PATH)) {
    try {
      cachedBrain = JSON.parse(fs.readFileSync(BRAIN_INDEX_PATH, 'utf8')) as BrainIndexFile;
      return cachedBrain;
    } catch {
      return null;
    }
  }
  const sourceDir = resolveSourceBrainDir();
  if (sourceDir) {
    try {
      cachedBrain = buildBrainIndex(sourceDir);
    } catch {
      return null;
    }
  }
  return cachedBrain;
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

const APP_SELF_INTENT_REGEX =
  /\b(lumina|shortcut|shortcuts|hotkey|hotkeys|keybind|keyboard|ctrl\+|cmd\+|develop\s+mode|clean\s+mode|zen\s+mode|theme|themes|dark\s+mode|light\s+mode|preset|presets|voice|microphone|mic|memory|remember|forget|settings|sidebar|island|resize|scratchpad|command\s+palette|update|updater|arxiv|database|postgres|postgresql|pgvector|search\s+lab|rag|judge|whiteboard|canvas|draw|drawing|vault|project\s+board|snapshot|snapshots|checkpoint|version\s+history|restore|mermaid|diagram|table|row|column|find\s+and\s+replace|pdf|clip|evidence|knowledge\s+graph|comparison\s+matrix|present|presentation|slideshow|frame|frames|touch|touchscreen|stylus|excalidraw|layers|stamp|stamps|inspector|what\s+can\s+you\s+do|your\s+abilities|your\s+features|how\s+do\s+i|how\s+to\s+use|step\s+by\s+step|who\s+built\s+you|who\s+made\s+you|about\s+this\s+app)\b/i;

/**
 * Hybrid (384-d semantic cosine + statistical BM25) retrieval over Lumina's local brain.
 * Returns only genuinely relevant app-knowledge chunks (< 2 ms).
 */
export function queryLuminaBrain(query: string, topK = 4): BrainSearchHit[] {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  const brain = getLoadedBrain();
  if (!brain || brain.chunks.length === 0) return [];

  const isAppSelfQuery = APP_SELF_INTENT_REGEX.test(trimmed);
  const queryVec = computeFastLocalEmbedding384(trimmed);
  const queryTokens = extractMeaningfulTokens(trimmed);
  const N = brain.chunks.length;
  const k1 = 1.5;
  const b = 0.75;

  const scored = brain.chunks.map((chunk) => {
    const sem = Math.max(0, cosineSimilarity(queryVec, chunk.embedding));

    let bm25 = 0;
    for (const term of queryTokens) {
      const tf = chunk.termFreqs[term] ?? 0;
      if (tf === 0) continue;
      const df = brain.docFreq[term] ?? 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      bm25 += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (chunk.length / brain.avgDocLength))));
    }
    // Normalize BM25 smoothly to [0, 1]
    const lex = bm25 > 0 ? bm25 / (bm25 + 2.5) : 0;
    const hybrid = 0.55 * sem + 0.45 * lex;

    return {
      title: chunk.title,
      heading: chunk.heading,
      content: chunk.content,
      sourceFile: chunk.sourceFile,
      score: hybrid,
    };
  });

  scored.sort((a, bScore) => bScore.score - a.score);

  // Tight threshold for general queries so unrelated topics never pull app docs;
  // relaxed threshold when the user explicitly asks about Lumina / features / how-to guides.
  const minThreshold = isAppSelfQuery ? 0.16 : 0.36;
  return scored.filter((h) => h.score >= minThreshold).slice(0, topK);
}

/** Format top brain hits into a concise prompt block for Lumina Agent. */
export function formatBrainForPrompt(hits: BrainSearchHit[]): string {
  if (hits.length === 0) return '';
  const body = hits
    .map((h) => `### ${h.title} — ${h.heading}\n${h.content}`)
    .join('\n\n');
  return (
    `LUMINA CHATBOT SELF-KNOWLEDGE BRAIN (verified product skill & manual for the Lumina Chatbot app — use these exact UI labels, workflows, and shortcuts to guide the user clearly step by step whenever they ask about yourself or how to use any feature):\n\n` +
    body
  );
}

