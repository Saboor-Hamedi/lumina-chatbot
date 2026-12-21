import dotenv from 'dotenv';

import { saveNativeFileWithDialog } from './src/services/nativeSaveDialog.ts';
import { detectCodeRuntimes, executeLocalCode } from './src/services/codeRunnerService.ts';
import { getMcpClientConfigs, handleMcpJsonRpc } from './src/services/luminaMcpServer.ts';
import { getMcpActivityLog, subscribeMcpLiveEvents } from './src/services/luminaMcpSlideTools.ts';
import { spawn } from 'child_process';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { and, asc, desc, eq, gte, ilike, or, sql } from 'drizzle-orm';
import { db, pool } from './src/db/index.ts';
import { chatMessages, chatSessions, papers, searchLogs } from './src/db/schema.ts';
import { dbAdmin, dbOptionalAuth, optionalAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  clearUserMemory,
  getCachedMediaFile,
  getUserMemory,
  initLuminaBrainInBackground,
  luminaAgent,
  orchestrateMediaGeneration,
} from './src/lumina-agent/index.ts';
import { isPublicHttpUrl } from './src/lumina-agent/luminaAgentScraper.ts';
import { directStudio3DScene } from './src/lumina-agent/luminaAgentStudio3D.ts';
import {
  generateDeckFromSourceWithAgent,
  generateSlideDeckWithAgent,
  generateSlideImageWithAgent,
  generateSlideOutlineWithAgent,
  importPresentationWithAgent,
  reviewSlideDeckWithAgent,
  updateSlideDeckWithAgent,
} from './src/lumina-agent/luminaAgentSlides.ts';
import { streamSlideAgentUpdate } from './src/lumina-agent/slides/slideStreamAgent.ts';
import { listVaultVisualAssetsAsync } from './src/services/vaultAssetsService.ts';
import { AI_TTS_VOICES, synthesizeSlideSpeechWithAi } from './src/lumina-agent/luminaAgentTts.ts';
import {
  deleteSlideVaultDeck,
  getSlideVaultDeck,
  listSlideVaultDecks,
  saveSlideVaultDeck,
} from './src/services/slideVaultStore.ts';
import {
  removeSlideDeckFromWorkspace,
  renameSlideDeckWorkspaceFile,
  syncSlideDeckToWorkspace,
  syncUnindexedWorkspacePresentations,
} from './src/services/slideWorkspaceService.ts';
import {
  sanitizeSlideDeck,
  type SlideAgentScope,
  type SlideDeckDocument,
  type SlideLayoutId,
  type SlideOutlineItem,
  type SlideTemplateId,
} from './src/lumina-slides/slideTypes.ts';
import {
  getAppSettings,
  hydrateEnvFromAppSettings,
  saveProviderApiKey,
  updateAppSettings,
  type CloudProviderKeyId,
} from './src/services/appSettingsStore.ts';
import {
  browseDirectories,
  bulkDeleteVaultEntries,
  bulkMoveVaultEntries,
  createDrawingSnapshot,
  createVaultFolder,
  deleteDrawingSnapshot,
  deleteVaultEntry,
  getVaultTree,
  hydrateVaultPreviewsBatch,
  listDrawingSnapshots,
  loadDrawingSnapshot,
  moveVaultEntry,
  pickNativeFolder,
  queryVaultFilesPage,
  readVaultFile,
  renameVaultEntry,
  saveVaultFile,
  setActiveVaultRoot,
} from './src/services/drawVaultService.ts';
import { computeFastLocalEmbedding384, formatPgVector } from './src/services/embeddings.ts';
import { cleanText } from './src/services/textPipeline.ts';
import {
  ARXIV_FACULTIES,
  fetchAndCacheArxivPdf,
  getLocalPaperPdfBuffer,
  ingestArxivPaper,
  ingestLocalUploadedFile,
  ingestRawDocumentText,
  sanitizeArxivId,
  searchAcademicPapers,
  seedStarterCorpusIfEmpty,
  type AcademicSearchSource,
} from './src/services/arxivService.ts';
import { bm25Engine } from './src/services/bm25Engine.ts';
import {
  compareAllSearchAlgorithms,
  executeHybridSearch,
  reembedAllDocumentsWithFastLocal,
} from './src/services/hybridSearch.ts';
import {
  createPostgresDatabase,
  deletePostgresDatabase,
  getDatabaseStatusFast,
  listPostgresDatabases,
  runConnectAndVerifyMigrations,
} from './src/services/migrationRunner.ts';
import type {
  AIProviderId,
  AlgorithmAccuracySummary,
  AttachedImageInput,
  ChatCitation,
  GeneratedMediaItem,
  GeneratedMediaKind,
  JudgeMode,
  JudgeVerdict,
  MediaAspectRatio,
  MediaGenerationRequest,
  ScrapedPageMeta,
  SearchAlgorithm,
} from './src/types/lumina.ts';

// Desktop app: this server is API-only (localhost backend for the Tauri
// app, bundled as a sidecar). It never serves the frontend.
// Env: `.env` next to the working directory, plus `<data dir>/.env` in the
// packaged app (LUMINA_DATA_DIR = Tauri app-data folder).
dotenv.config({ quiet: true });
if (process.env.LUMINA_DATA_DIR) {
  dotenv.config({ path: path.join(process.env.LUMINA_DATA_DIR, '.env'), override: false, quiet: true });
}

function getCliFlag(name: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === name && args[i + 1] && !args[i + 1].startsWith('-')) {
      return args[i + 1];
    }
    if (arg.startsWith(`${name}=`)) {
      return arg.slice(name.length + 1);
    }
  }
  return undefined;
}

const PORT = Number(getCliFlag('--port') || process.env.PORT) || 3000;
const HOST = getCliFlag('--host') || process.env.HOST || '0.0.0.0';

/**
 * Route errors stay off the console by default: a fresh install has no
 * database yet, and that normal first-run state must not spam the log.
 * Set LUMINA_DEBUG=1 to see full request error stacks while developing.
 */
const logError = (...args: unknown[]) => {
  if (process.env.LUMINA_DEBUG === '1') console.error(...args);
};
const VALID_ALGORITHMS = new Set<SearchAlgorithm>(['hybrid', 'semantic', 'bm25', 'keyword', 'rrf']);
const VALID_PROVIDERS = new Set<AIProviderId>(['gemini', 'openai', 'openrouter', 'deepseek', 'anthropic', 'local']);

interface PersistedMessageMeta {
  citations: ChatCitation[];
  accuracySummary?: AlgorithmAccuracySummary | null;
  judgeVerdict?: JudgeVerdict | null;
  scrapedPages?: ScrapedPageMeta[];
  generatedMedia?: GeneratedMediaItem[];
  slideDeck?: SlideDeckDocument | null;
  quotedText?: string;
}

function parsePersistedMessageMeta(raw: string | null): PersistedMessageMeta {
  if (!raw) return { citations: [], accuracySummary: null, judgeVerdict: null, scrapedPages: [], generatedMedia: [], slideDeck: null };
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return { citations: parsed as ChatCitation[], accuracySummary: null, judgeVerdict: null, scrapedPages: [], generatedMedia: [], slideDeck: null };
    }
    return {
      citations: Array.isArray(parsed?.citations) ? (parsed.citations as ChatCitation[]) : [],
      accuracySummary: (parsed?.accuracySummary as AlgorithmAccuracySummary | null) ?? null,
      judgeVerdict: (parsed?.judgeVerdict as JudgeVerdict | null) ?? null,
      scrapedPages: Array.isArray(parsed?.scrapedPages) ? (parsed.scrapedPages as ScrapedPageMeta[]) : [],
      generatedMedia: Array.isArray(parsed?.generatedMedia) ? (parsed.generatedMedia as GeneratedMediaItem[]) : [],
      slideDeck:
        parsed?.slideDeck && typeof parsed.slideDeck === 'object'
          ? (parsed.slideDeck as SlideDeckDocument)
          : null,
      quotedText: typeof parsed?.quotedText === 'string' ? parsed.quotedText : undefined,
    };
  } catch {
    return { citations: [], accuracySummary: null, judgeVerdict: null, scrapedPages: [], generatedMedia: [], slideDeck: null };
  }
}

const CASUAL_GREETING_RE =
  /^(hi|hello|hey|yo|sup|hola|greetings|good\s+(morning|afternoon|evening)|test|testing|ok|okay|help|start)[\s!?.]*$/i;

function isDefaultOrCasualTitle(title: string): boolean {
  const t = title.trim();
  return !t || t === 'New Research Thread' || CASUAL_GREETING_RE.test(t);
}

function deriveSessionTitle(prompt: string): string {
  let clean = prompt.replace(/\s+/g, ' ').trim();
  if (!clean) return 'New Research Thread';

  const urlMatch = clean.match(/https?:\/\/([^\s/?#]+)([^\s#]*)/i);
  if (urlMatch && clean.replace(urlMatch[0], '').trim().length < 18) {
    const host = urlMatch[1].replace(/^www\./i, '');
    const slug = urlMatch[2].replace(/\/+$/, '');
    const shortPath = slug && slug !== '/' ? slug.slice(0, 26) : '';
    return `${host}${shortPath}`.slice(0, 56);
  }

  clean = clean
    .replace(/^(please\s+|can you\s+|could you\s+|would you\s+|hey\s+lumina[,:\s]*|lumina[,:\s]*)/i, '')
    .replace(/^(help me\s+(to\s+)?|explain\s+to\s+me\s+|tell me\s+about\s+)/i, '')
    .trim();

  if (!clean) clean = prompt.replace(/\s+/g, ' ').trim();

  const sentenceStop = clean.search(/[.!?\n]/);
  if (sentenceStop > 14 && sentenceStop <= 54) {
    clean = clean.slice(0, sentenceStop).trim();
  }
  if (clean.length > 52) {
    const slice = clean.slice(0, 52);
    const lastSpace = slice.lastIndexOf(' ');
    clean = `${(lastSpace > 24 ? slice.slice(0, lastSpace) : slice).trim()}…`;
  }
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

async function getActiveDbNameSafe(): Promise<string | null> {
  try {
    const res = await pool.query<{ db_name: string }>('SELECT current_database() AS db_name');
    return res.rows[0]?.db_name ? String(res.rows[0].db_name) : null;
  } catch {
    return null;
  }
}

async function startServer() {
  // Hydrate encrypted API keys from app-data settings.json into process.env on startup
  hydrateEnvFromAppSettings();
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Localhost-only API: allow the Tauri webview origins and Vite dev origin.
  const ALLOWED_ORIGINS = new Set([
    'tauri://localhost',
    'http://tauri.localhost',
    'https://tauri.localhost',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]);
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // ------------------------------------------------------------------
  // Local Drawing Vault API (DB-free, ~/Documents/Lumina Chatbot default)
  // ------------------------------------------------------------------
  app.get('/api/vault/tree', (req, res) => {
    try {
      const force = req.query.force === '1' || req.query.force === 'true';
      res.json(getVaultTree(force));
    } catch (error) {
      logError('Vault tree failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unable to read drawing vault.' });
    }
  });

  app.get('/api/vault/files', (req, res) => {
    try {
      const rawFolder = typeof req.query.folder === 'string' ? req.query.folder : undefined;
      const folder = rawFolder === undefined || rawFolder === '__all__' ? null : rawFolder;
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      const offset = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0;
      const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 100;
      const withPreviews = req.query.withPreviews === '1' || req.query.withPreviews === 'true';
      res.json(queryVaultFilesPage({ folder, query, offset, limit, withPreviews }));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to query vault files.' });
    }
  });

  app.post('/api/vault/previews', (req, res) => {
    try {
      const paths = Array.isArray(req.body?.paths)
        ? req.body.paths.filter((p: unknown): p is string => typeof p === 'string')
        : [];
      res.json({ previews: hydrateVaultPreviewsBatch(paths) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to load previews.' });
    }
  });

  app.post('/api/vault/root', (req, res) => {
    try {
      const vaultPath = typeof req.body?.vaultPath === 'string' ? req.body.vaultPath : '';
      const createIfMissing = req.body?.createIfMissing !== false;
      const tree = setActiveVaultRoot(vaultPath, createIfMissing);
      res.json(tree);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to switch vault directory.' });
    }
  });

  app.post('/api/vault/browse-dirs', (req, res) => {
    try {
      const dirPath = typeof req.body?.dirPath === 'string' ? req.body.dirPath : undefined;
      res.json(browseDirectories(dirPath));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to browse directories.' });
    }
  });

  app.post('/api/vault/pick-folder', (req, res) => {
    try {
      const initialDir = typeof req.body?.initialDir === 'string' ? req.body.initialDir : undefined;
      res.json(pickNativeFolder(initialDir));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to open folder picker.' });
    }
  });

  // Model Context Protocol (MCP) endpoints — DB-free loopback routes for Codex, Claude & Antigravity
  app.get('/api/mcp/config', (_req, res) => {
    try {
      res.json(getMcpClientConfigs(`http://127.0.0.1:${PORT}/api/mcp`));
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unable to load MCP config.' });
    }
  });

  app.get('/api/mcp/activity', (_req, res) => {
    try {
      res.json({ entries: getMcpActivityLog() });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unable to load MCP activity.' });
    }
  });

  app.get('/api/mcp/events', (_req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (payload: unknown) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    writeEvent({ type: 'connected', timestamp: new Date().toISOString() });
    const unsubscribe = subscribeMcpLiveEvents((evt) => writeEvent(evt));
    const heartbeat = setInterval(() => {
      if (res.writableEnded || res.destroyed) return;
      res.write(': ping\n\n');
    }, 25_000);

    res.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  app.post('/api/mcp', async (req, res) => {
    try {
      const response = await handleMcpJsonRpc(req.body);
      res.json(response);
    } catch (error) {
      res.status(500).json({
        jsonrpc: '2.0',
        id: (req.body as { id?: unknown } | undefined)?.id ?? null,
        error: { code: -32603, message: error instanceof Error ? error.message : 'Internal MCP error' },
      });
    }
  });

  app.post('/api/system/save-file', (req, res) => {
    try {
      const defaultFileName =
        typeof req.body?.defaultFileName === 'string' ? req.body.defaultFileName : 'Lumina_Export';
      const extension = typeof req.body?.extension === 'string' ? req.body.extension : 'pptx';
      const filterLabel =
        typeof req.body?.filterLabel === 'string' ? req.body.filterLabel : 'Presentation';
      const extraFilters = Array.isArray(req.body?.extraFilters)
        ? req.body.extraFilters.filter(
            (f: unknown): f is { label: string; extension: string } =>
              Boolean(
                f &&
                  typeof f === 'object' &&
                  typeof (f as { label?: unknown }).label === 'string' &&
                  typeof (f as { extension?: unknown }).extension === 'string'
              )
          )
        : undefined;
      const contentBase64 = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '';
      if (!contentBase64) {
        return res.status(400).json({ error: 'File content is required.' });
      }
      if (contentBase64.length > 48_000_000) {
        return res.status(413).json({ error: 'Exported file is too large.' });
      }
      const result = saveNativeFileWithDialog({
        defaultFileName,
        extension,
        filterLabel,
        extraFilters,
        bytes: Buffer.from(contentBase64, 'base64'),
      });
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to save file.',
      });
    }
  });

  app.get('/api/vault/file', (req, res) => {
    try {
      const relativePath = typeof req.query.path === 'string' ? req.query.path : undefined;
      const absPath = typeof req.query.absPath === 'string' ? req.query.absPath : undefined;
      res.json(readVaultFile({ relativePath, absPath }));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to load drawing file.' });
    }
  });

  app.post('/api/vault/file', (req, res) => {
    try {
      const result = saveVaultFile({
        relativePath: typeof req.body?.relativePath === 'string' ? req.body.relativePath : undefined,
        absPath: typeof req.body?.absPath === 'string' ? req.body.absPath : undefined,
        folder: typeof req.body?.folder === 'string' ? req.body.folder : undefined,
        name: typeof req.body?.name === 'string' ? req.body.name : undefined,
        content: typeof req.body?.content === 'string' ? req.body.content : '',
        overwrite: req.body?.overwrite === true,
      });
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to save drawing file.' });
    }
  });

  app.post('/api/vault/folder', (req, res) => {
    try {
      const folderPath = typeof req.body?.folderPath === 'string' ? req.body.folderPath : '';
      res.json(createVaultFolder(folderPath));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to create folder.' });
    }
  });

  app.post('/api/vault/rename', (req, res) => {
    try {
      const fromPath = typeof req.body?.fromPath === 'string' ? req.body.fromPath : '';
      const newName = typeof req.body?.newName === 'string' ? req.body.newName : '';
      res.json(renameVaultEntry(fromPath, newName));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to rename item.' });
    }
  });

  app.post('/api/vault/move', (req, res) => {
    try {
      const result = moveVaultEntry({
        fromPath: typeof req.body?.fromPath === 'string' ? req.body.fromPath : undefined,
        fromAbsPath: typeof req.body?.fromAbsPath === 'string' ? req.body.fromAbsPath : undefined,
        targetFolder: typeof req.body?.targetFolder === 'string' ? req.body.targetFolder : undefined,
        destinationDir: typeof req.body?.destinationDir === 'string' ? req.body.destinationDir : undefined,
        mode: req.body?.mode === 'copy' ? 'copy' : 'move',
      });
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to move drawing.' });
    }
  });

  app.delete('/api/vault/file', (req, res) => {
    try {
      const relativePath =
        typeof req.body?.relativePath === 'string'
          ? req.body.relativePath
          : typeof req.query.path === 'string'
            ? req.query.path
            : '';
      res.json(deleteVaultEntry(relativePath));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to delete item.' });
    }
  });

  app.post('/api/vault/bulk-delete', (req, res) => {
    try {
      const paths = Array.isArray(req.body?.paths)
        ? req.body.paths.filter((p: unknown): p is string => typeof p === 'string')
        : [];
      res.json(bulkDeleteVaultEntries(paths));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to delete selected items.' });
    }
  });

  app.post('/api/vault/bulk-move', (req, res) => {
    try {
      const paths = Array.isArray(req.body?.paths)
        ? req.body.paths.filter((p: unknown): p is string => typeof p === 'string')
        : [];
      res.json(
        bulkMoveVaultEntries({
          paths,
          targetFolder: typeof req.body?.targetFolder === 'string' ? req.body.targetFolder : undefined,
          destinationDir: typeof req.body?.destinationDir === 'string' ? req.body.destinationDir : undefined,
          mode: req.body?.mode === 'copy' ? 'copy' : 'move',
        })
      );
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to move selected items.' });
    }
  });

  // Canvas Version History Snapshots (100% local, DB-free)
  app.get('/api/vault/snapshots', (req, res) => {
    try {
      const key = typeof req.query.key === 'string' ? req.query.key : '';
      res.json({ snapshots: listDrawingSnapshots(key) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to load version history.' });
    }
  });

  app.post('/api/vault/snapshots', (req, res) => {
    try {
      const key = typeof req.body?.key === 'string' ? req.body.key : '';
      const label = typeof req.body?.label === 'string' ? req.body.label : undefined;
      const source =
        req.body?.source === 'auto' || req.body?.source === 'restore-backup'
          ? req.body.source
          : 'manual';
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      res.json(createDrawingSnapshot({ key, label, source, content }));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to save snapshot.' });
    }
  });

  app.get('/api/vault/snapshots/:id', (req, res) => {
    try {
      const key = typeof req.query.key === 'string' ? req.query.key : '';
      res.json(loadDrawingSnapshot(key, req.params.id));
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to load snapshot.' });
    }
  });

  app.delete('/api/vault/snapshots/:id', (req, res) => {
    try {
      const key =
        typeof req.query.key === 'string'
          ? req.query.key
          : typeof req.body?.key === 'string'
            ? req.body.key
            : '';
      res.json({ snapshots: deleteDrawingSnapshot(key, req.params.id) });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to delete snapshot.' });
    }
  });

  // ------------------------------------------------------------------
  // Bootstrap & Workspace Context
  // ------------------------------------------------------------------
  app.get('/api/bootstrap', dbOptionalAuth, async (req: AuthRequest, res) => {
    try {
      const basePayload = {
        providers: luminaAgent.getProviderCatalog(),
        localModels: luminaAgent.getLocalModels(),
        localConfig: luminaAgent.getLocalEngineConfig(),
        downloads: luminaAgent.getDownloadJobs(),
        faculties: ARXIV_FACULTIES,
      };

      if (!req.dbUser) {
        return res.json({
          ...basePayload,
          dbConnected: false,
          activeDatabase: null,
          user: null,
          sessions: [],
          corpusStats: { papers: 0, chunks: 0 },
        });
      }

      const [activeDatabase, sessions, approxStatsRes] = await Promise.all([
        getActiveDbNameSafe(),
        db
          .select()
          .from(chatSessions)
          .orderBy(desc(chatSessions.pinned), desc(chatSessions.updatedAt))
          .limit(200),
        pool.query<{ relname: string; est: string }>(
          `SELECT relname, GREATEST(reltuples, 0)::bigint::text AS est
           FROM pg_class
           WHERE relname IN ('document', 'papers')`
        ),
      ]);

      const estMap = new Map(approxStatsRes.rows.map((r) => [r.relname, Number(r.est) || 0]));
      const hasPapersTable = estMap.has('papers');
      const hasDocTable = estMap.has('document');
      const estDocs = estMap.get('document') ?? 0;
      let paperCount = estMap.get('papers') ?? 0;
      let chunkCount = estDocs;
      if (estDocs < 10_000 && (hasPapersTable || hasDocTable)) {
        const [paperCountRes, docCountRes] = await Promise.all([
          hasPapersTable
            ? db.select({ count: sql<number>`count(*)::int` }).from(papers).catch(() => [{ count: 0 }])
            : Promise.resolve([{ count: 0 }]),
          hasDocTable
            ? db.select({ count: sql<number>`count(*)::int` }).from(sql`document`).catch(() => [{ count: 0 }])
            : Promise.resolve([{ count: 0 }]),
        ]);
        paperCount = paperCountRes[0]?.count ?? 0;
        chunkCount = docCountRes[0]?.count ?? 0;
      }

      res.json({
        ...basePayload,
        dbConnected: true,
        activeDatabase,
        user: {
          id: req.dbUser.id,
          uid: req.dbUser.uid,
          email: req.dbUser.email,
          displayName: req.dbUser.displayName,
          photoUrl: req.dbUser.photoUrl,
          isAuthenticated: Boolean(req.user),
        },
        sessions: sessions.map((s) => ({
          ...s,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        })),
        corpusStats: {
          papers: paperCount,
          chunks: chunkCount,
        },
      });
    } catch (error) {
      logError('Bootstrap failed:', error);
      res.status(500).json({ error: 'Unable to load workspace state.' });
    }
  });

  // ------------------------------------------------------------------
  // Chat Sessions & Messages (Virtualized Sidebar Ready)
  // ------------------------------------------------------------------
  app.get('/api/sessions', dbOptionalAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.dbUser) {
        return res.json({ sessions: [], dbConnected: false, activeDatabase: null });
      }
      const q = String(req.query.q ?? '').trim();
      const limit = Math.min(500, Math.max(10, Number(req.query.limit) || 200));

      const baseQuery = db.select().from(chatSessions);
      const [activeDatabase, rows] = await Promise.all([
        getActiveDbNameSafe(),
        (q ? baseQuery.where(ilike(chatSessions.title, `%${q}%`)) : baseQuery)
          .orderBy(desc(chatSessions.pinned), desc(chatSessions.updatedAt))
          .limit(limit),
      ]);

      res.json({
        dbConnected: true,
        activeDatabase,
        sessions: rows.map((s) => ({
          ...s,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        })),
      });
    } catch (error) {
      logError('Fetch sessions failed:', error);
      res.status(500).json({ error: 'Unable to load chat sessions.' });
    }
  });

  app.post('/api/sessions', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.dbUser!.id;
      const title = String(req.body?.title ?? 'New Research Thread').trim().slice(0, 140) || 'New Research Thread';
      const provider = VALID_PROVIDERS.has(req.body?.provider) ? (req.body.provider as AIProviderId) : 'gemini';
      const model = String(req.body?.model ?? 'gemini-4-hydrogen').slice(0, 100);
      const searchAlgorithm = VALID_ALGORITHMS.has(req.body?.searchAlgorithm)
        ? (req.body.searchAlgorithm as SearchAlgorithm)
        : 'hybrid';
      const alpha = Math.min(1, Math.max(0, Number(req.body?.alpha ?? 0.5)));

      const inserted = await db
        .insert(chatSessions)
        .values({
          userId,
          title,
          provider,
          model,
          searchAlgorithm,
          alpha,
        })
        .returning();

      const s = inserted[0];
      res.status(201).json({
        session: {
          ...s,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        },
      });
    } catch (error) {
      logError('Create session failed:', error);
      res.status(500).json({ error: 'Unable to create chat session.' });
    }
  });

  app.patch('/api/sessions/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const sessionId = Number(req.params.id);
      if (!Number.isInteger(sessionId) || sessionId <= 0) {
        return res.status(400).json({ error: 'Invalid session ID.' });
      }

      const updates: Partial<typeof chatSessions.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (typeof req.body?.title === 'string' && req.body.title.trim()) {
        updates.title = req.body.title.trim().slice(0, 140);
      }
      if (typeof req.body?.pinned === 'boolean') {
        updates.pinned = req.body.pinned;
      }
      if (VALID_PROVIDERS.has(req.body?.provider)) {
        updates.provider = req.body.provider;
      }
      if (typeof req.body?.model === 'string' && req.body.model.trim()) {
        updates.model = req.body.model.trim().slice(0, 100);
      }
      if (VALID_ALGORITHMS.has(req.body?.searchAlgorithm)) {
        updates.searchAlgorithm = req.body.searchAlgorithm;
      }
      if (typeof req.body?.alpha === 'number') {
        updates.alpha = Math.min(1, Math.max(0, req.body.alpha));
      }

      const updated = await db
        .update(chatSessions)
        .set(updates)
        .where(eq(chatSessions.id, sessionId))
        .returning();

      if (!updated[0]) {
        return res.status(404).json({ error: 'Session not found.' });
      }

      res.json({
        session: {
          ...updated[0],
          createdAt: updated[0].createdAt.toISOString(),
          updatedAt: updated[0].updatedAt.toISOString(),
        },
      });
    } catch (error) {
      logError('Update session failed:', error);
      res.status(500).json({ error: 'Unable to update session.' });
    }
  });

  app.delete('/api/sessions/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const sessionId = Number(req.params.id);
      if (!Number.isInteger(sessionId) || sessionId <= 0) {
        return res.status(400).json({ error: 'Invalid session ID.' });
      }

      await db.delete(chatSessions).where(eq(chatSessions.id, sessionId));

      res.json({ deleted: true });
    } catch (error) {
      logError('Delete session failed:', error);
      res.status(500).json({ error: 'Unable to delete session.' });
    }
  });

  app.get('/api/sessions/:id/messages', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const sessionId = Number(req.params.id);
      if (!Number.isInteger(sessionId) || sessionId <= 0) {
        return res.status(400).json({ error: 'Invalid session ID.' });
      }

      const owned = await db
        .select({ id: chatSessions.id })
        .from(chatSessions)
        .where(eq(chatSessions.id, sessionId))
        .limit(1);

      if (!owned[0]) {
        return res.status(404).json({ error: 'Session not found.' });
      }

      const rows = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.sessionId, sessionId))
        .orderBy(asc(chatMessages.createdAt));

      res.json({
        messages: rows.map((m) => {
          const meta = parsePersistedMessageMeta(m.citationsJson);
          return {
            id: m.id,
            sessionId: m.sessionId,
            role: m.role,
            content: m.content,
            provider: m.provider,
            model: m.model,
            searchAlgorithm: m.searchAlgorithm,
            tokenCount: m.tokenCount,
            latencyMs: m.latencyMs,
            citations: meta.citations,
            accuracySummary: meta.accuracySummary ?? null,
            judgeVerdict: meta.judgeVerdict ?? null,
            scrapedPages: meta.scrapedPages ?? [],
            generatedMedia: meta.generatedMedia ?? [],
            slideDeck: meta.slideDeck ?? undefined,
            quotedText: meta.quotedText,
            createdAt: m.createdAt.toISOString(),
          };
        }),
      });
    } catch (error) {
      logError('Fetch messages failed:', error);
      res.status(500).json({ error: 'Unable to load conversation messages.' });
    }
  });

  app.delete('/api/sessions/:id/messages-from/:messageId', dbOptionalAuth, async (req: AuthRequest, res) => {
    try {
      const sessionId = Number(req.params.id);
      const messageId = Number(req.params.messageId);
      if (!Number.isInteger(sessionId) || sessionId <= 0 || !Number.isInteger(messageId) || messageId <= 0) {
        return res.status(400).json({ error: 'Valid positive sessionId and messageId are required.' });
      }
      if (!req.dbUser) {
        return res.json({ truncated: true, persisted: false });
      }

      const owned = await db
        .select({ id: chatSessions.id })
        .from(chatSessions)
        .where(eq(chatSessions.id, sessionId))
        .limit(1);

      if (!owned[0]) {
        return res.status(404).json({ error: 'Session not found.' });
      }

      await db
        .delete(chatMessages)
        .where(and(eq(chatMessages.sessionId, sessionId), gte(chatMessages.id, messageId)));

      const remaining = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(chatMessages)
        .where(eq(chatMessages.sessionId, sessionId));

      await db
        .update(chatSessions)
        .set({
          messageCount: remaining[0]?.count ?? 0,
          updatedAt: new Date(),
        })
        .where(eq(chatSessions.id, sessionId));

      res.json({ truncated: true, persisted: true, remainingCount: remaining[0]?.count ?? 0 });
    } catch (error) {
      logError('Truncate session messages failed:', error);
      res.status(500).json({ error: 'Unable to update conversation messages.' });
    }
  });

  // ------------------------------------------------------------------
  // AISourceOfTruth Unified Streaming Chat Endpoint (SSE)
  // ------------------------------------------------------------------
  app.post('/api/chat/stream', dbOptionalAuth, async (req: AuthRequest, res) => {
    const hasDb = Boolean(req.dbUser?.id);
    const userId = req.dbUser?.id ?? null;
    const prompt = String(req.body?.prompt ?? '').trim();
    if (!prompt) {
      return res.status(400).json({ error: 'Prompt cannot be empty.' });
    }

    const provider: AIProviderId = VALID_PROVIDERS.has(req.body?.provider)
      ? req.body.provider
      : 'gemini';
    const model = String(req.body?.model ?? 'gemini-4-hydrogen').slice(0, 120);
    const searchAlgorithm: SearchAlgorithm = VALID_ALGORITHMS.has(req.body?.searchAlgorithm)
      ? req.body.searchAlgorithm
      : 'hybrid';
    const alpha = Math.min(1, Math.max(0, Number(req.body?.alpha ?? 0.5)));
    const useRag = req.body?.useRag !== false;
    const topK = Math.min(10, Math.max(1, Math.round(Number(req.body?.topK) || 5)));
    const judgeMode: JudgeMode = req.body?.judgeMode === 'human' ? 'human' : 'ai';
    const localBaseUrl = typeof req.body?.localBaseUrl === 'string' ? req.body.localBaseUrl : undefined;
    const quotedText =
      typeof req.body?.quotedText === 'string' ? req.body.quotedText.trim().slice(0, 2500) : '';
    const rawMediaReq = req.body?.mediaRequest as Partial<MediaGenerationRequest> | undefined;
    const validMediaKinds = new Set<GeneratedMediaKind>(['image', 'gif', 'video']);
    const validAspectRatios = new Set<MediaAspectRatio>(['16:9', '1:1', '9:16', '4:3']);
    const mediaRequest: MediaGenerationRequest | undefined =
      rawMediaReq && rawMediaReq.kind && validMediaKinds.has(rawMediaReq.kind)
        ? {
            kind: rawMediaReq.kind,
            aspectRatio:
              rawMediaReq.aspectRatio && validAspectRatios.has(rawMediaReq.aspectRatio)
                ? rawMediaReq.aspectRatio
                : undefined,
            enginePreference:
              rawMediaReq.enginePreference === 'native' || rawMediaReq.enginePreference === 'studio'
                ? rawMediaReq.enginePreference
                : 'auto',
          }
        : undefined;

    const rawAttachedImages: unknown[] = Array.isArray(req.body?.attachedImages)
      ? req.body.attachedImages
      : [];
    const attachedImages: AttachedImageInput[] = rawAttachedImages
      .filter((img): img is AttachedImageInput => {
        if (!img || typeof img !== 'object') return false;
        const rec = img as Record<string, unknown>;
        return (
          typeof rec.dataUrl === 'string' &&
          rec.dataUrl.startsWith('data:image/') &&
          rec.dataUrl.includes(';base64,') &&
          rec.dataUrl.length <= 8_500_000
        );
      })
      .slice(0, 4)
      .map((img, i) => ({
        id: typeof img.id === 'string' ? img.id.slice(0, 64) : `img-${i}`,
        name: typeof img.name === 'string' ? img.name.slice(0, 120) : `image-${i + 1}`,
        mimeType: typeof img.mimeType === 'string' ? img.mimeType.slice(0, 40) : 'image/png',
        dataUrl: img.dataUrl,
      }));

    const stripHeavyMedia = (items?: GeneratedMediaItem[]): GeneratedMediaItem[] | undefined => {
      if (!Array.isArray(items) || items.length === 0) return undefined;
      return items.slice(0, 4).map((it) => ({
        ...it,
        motionScript: undefined,
      }));
    };

    const rawClientHistory: unknown[] = Array.isArray(req.body?.history) ? req.body.history : [];
    const sanitizedClientHistory = rawClientHistory
      .filter(
        (m: unknown): m is { role: 'user' | 'assistant' | 'system'; content: string; generatedMedia?: GeneratedMediaItem[] } =>
          Boolean(m) &&
          typeof m === 'object' &&
          typeof (m as { content?: unknown }).content === 'string' &&
          ((m as { role?: unknown }).role === 'user' ||
            (m as { role?: unknown }).role === 'assistant' ||
            (m as { role?: unknown }).role === 'system')
      )
      .slice(-15)
      .map((m) => ({
        role: m.role,
        content: m.content,
        generatedMedia: stripHeavyMedia(m.generatedMedia),
      }));

    let sessionId: number | null = hasDb ? Number(req.body?.sessionId) : null;

    try {
      let messagesForAgent: Array<{
        role: 'user' | 'assistant' | 'system';
        content: string;
        generatedMedia?: GeneratedMediaItem[];
      }> = [
        ...sanitizedClientHistory,
        { role: 'user', content: prompt },
      ];

      let updatedSessionTitle: string | null = null;

      if (hasDb && userId != null) {
        if (!Number.isInteger(sessionId) || (sessionId ?? 0) <= 0) {
          const autoTitle = deriveSessionTitle(prompt);
          const created = await db
            .insert(chatSessions)
            .values({
              userId,
              title: autoTitle,
              provider,
              model,
              searchAlgorithm,
              alpha,
            })
            .returning();
          sessionId = created[0].id;
          updatedSessionTitle = autoTitle;
        } else {
          const owned = await db
            .select()
            .from(chatSessions)
            .where(eq(chatSessions.id, sessionId!))
            .limit(1);
          if (!owned[0]) {
            return res.status(404).json({ error: 'Session not found.' });
          }
          if (isDefaultOrCasualTitle(owned[0].title) && !CASUAL_GREETING_RE.test(prompt)) {
            const autoTitle = deriveSessionTitle(prompt);
            await db
              .update(chatSessions)
              .set({ title: autoTitle, provider, model, searchAlgorithm, alpha, updatedAt: new Date() })
              .where(eq(chatSessions.id, sessionId!));
            updatedSessionTitle = autoTitle;
          }
        }

        // Persist user message
        const userTokens = luminaAgent.estimateTokens(prompt);
        await db.insert(chatMessages).values({
          sessionId: sessionId!,
          role: 'user',
          content: prompt,
          provider,
          model,
          searchAlgorithm,
          tokenCount: userTokens,
          citationsJson: quotedText ? JSON.stringify({ citations: [], quotedText }) : undefined,
        });

        // Load recent conversation history (capped to last 8 turns to keep token usage lean)
        const historyRows = await db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.sessionId, sessionId!))
          .orderBy(desc(chatMessages.createdAt))
          .limit(8);
        historyRows.reverse();
        messagesForAgent = historyRows.map((m) => {
          const parsedMeta = m.citationsJson ? parsePersistedMessageMeta(m.citationsJson) : null;
          return {
            role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
            content: m.content,
            generatedMedia: stripHeavyMedia(parsedMeta?.generatedMedia),
          };
        });
      }

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      let clientClosed = false;
      res.on('close', () => {
        if (!res.writableEnded) clientClosed = true;
      });

      const writeEvent = (payload: Record<string, unknown>) => {
        if (!clientClosed && !res.writableEnded) {
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        }
      };

      const keepaliveTimer = setInterval(() => {
        if (!clientClosed && !res.writableEnded) {
          res.write(': keepalive\n\n');
        }
      }, 12000);

      try {
        writeEvent({ type: 'session', sessionId, dbConnected: hasDb });
        if (sessionId != null && updatedSessionTitle) {
          writeEvent({ type: 'sessionTitle', sessionId, title: updatedSessionTitle });
        }

        const rawActiveSlideDeck = req.body?.activeSlideDeck as Partial<SlideDeckDocument> | undefined;
        let activeSlideDeck: SlideDeckDocument | undefined =
          rawActiveSlideDeck &&
          typeof rawActiveSlideDeck === 'object' &&
          Array.isArray(rawActiveSlideDeck.slides) &&
          rawActiveSlideDeck.slides.length > 0 &&
          rawActiveSlideDeck.slides.length <= 60
            ? sanitizeSlideDeck(rawActiveSlideDeck)
            : undefined;

        // Automatically resolve the most recently saved deck from the local vault whenever
        // the user refers to slides/PPT or asks to add/edit slides — even without typing @ppt!
        if (!activeSlideDeck) {
          const lastMsg = String(messagesForAgent[messagesForAgent.length - 1]?.content ?? '');
          const wantsBrandNew =
            /^\/(slides|slide|deck|pdf|ppt|pptx|docx|doc)\b/i.test(lastMsg.trim()) ||
            /\b(?:new|fresh|brand\s+new)\s+(?:presentation|deck|ppt|pptx)\b/i.test(lastMsg);
          const referencesSlidesOrEdit =
            !wantsBrandNew &&
            /@ppt\b|\b(slides?|ppt|pptx|presentation|deck)\b|\b(add|insert|create|make)\s+(?:\d{1,2}\s+)?(?:more|extra|additional|new)\s+slides?\b|\b(fill|fix)\s+(?:the\s+)?(?:empty|overflow)/i.test(
              lastMsg
            );
          if (referencesSlidesOrEdit) {
            try {
              const latest = listSlideVaultDecks()[0];
              if (latest) {
                const loaded = getSlideVaultDeck(latest.id);
                if (loaded?.deck && loaded.deck.slides.length > 0) {
                  activeSlideDeck = sanitizeSlideDeck(loaded.deck);
                }
              }
            } catch {
              // Non-fatal
            }
          }
        }

        const result = await luminaAgent.streamChat(
          {
            provider,
            model,
            messages: messagesForAgent,
            searchAlgorithm,
            alpha,
            useRag,
            topK,
            judgeMode,
            userId,
            localBaseUrl,
            quotedText: quotedText || undefined,
            mediaRequest,
            attachedImages: attachedImages.length > 0 ? attachedImages : undefined,
            activeSlideDeck,
            activeSlideIndex:
              typeof req.body?.activeSlideIndex === 'number' && Number.isFinite(req.body.activeSlideIndex)
                ? Math.max(0, Math.round(req.body.activeSlideIndex))
                : undefined,
          },
          (evt) => writeEvent(evt as unknown as Record<string, unknown>)
        );

        if (hasDb && sessionId != null) {
          // Persist assistant response with citations, 4-algorithm accuracy winner, judge verdict, scraped pages & generated media
          const persistedMeta: PersistedMessageMeta = {
            citations: result.citations,
            accuracySummary: result.accuracySummary,
            judgeVerdict: result.judgeVerdict,
            scrapedPages: result.scrapedPages.length > 0 ? result.scrapedPages : undefined,
            generatedMedia: result.generatedMedia.length > 0 ? result.generatedMedia : undefined,
            slideDeck: result.slideDeck ?? undefined,
          };
          await db.insert(chatMessages).values({
            sessionId,
            role: 'assistant',
            content: result.fullText,
            provider,
            model,
            searchAlgorithm,
            tokenCount: result.tokenCount,
            latencyMs: result.latencyMs,
            citationsJson: JSON.stringify(persistedMeta),
          });

          await db
            .update(chatSessions)
            .set({
              messageCount: messagesForAgent.length + 1,
              provider,
              model,
              searchAlgorithm,
              alpha,
              updatedAt: new Date(),
            })
            .where(eq(chatSessions.id, sessionId));
        }

        if (!res.writableEnded) res.end();
      } finally {
        clearInterval(keepaliveTimer);
      }
    } catch (error) {
      logError('Streaming chat failed:', error);
      if (!res.headersSent) {
        const msg = error instanceof Error ? error.message : 'Unable to stream response.';
        res.status(500).json({ error: msg });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // ------------------------------------------------------------------
  // Hybrid Search Engine (4 Algorithms + RRF + Thesis Comparison)
  // ------------------------------------------------------------------
  app.post('/api/search', dbOptionalAuth, async (req: AuthRequest, res) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      const algorithm: SearchAlgorithm = VALID_ALGORITHMS.has(req.body?.algorithm)
        ? req.body.algorithm
        : 'hybrid';
      const topK = Math.min(100, Math.max(1, Number(req.body?.topK) || 12));
      const alpha = Math.min(1, Math.max(0, Number(req.body?.alpha ?? 0.5)));

      const tables = await inspectCorpusTables();
      if (!tables.hasDocument) {
        return res.json({
          query,
          results: [],
          dbStatus: 'unmigrated',
          dbReason: `Connected to "${tables.activeDatabase ?? 'PostgreSQL'}", but schema tables are not migrated yet. Click One-Click Setup & Migrate to initialize them.`,
          stats: {
            algorithm,
            latencyMs: 0,
            totalCandidates: 0,
            returned: 0,
            semanticCount: 0,
            bm25Count: 0,
            ftsCount: 0,
            alpha,
            embeddingEngine: 'unmigrated',
          },
        });
      }

      const payload = await executeHybridSearch({
        query,
        algorithm,
        topK,
        alpha,
        userId: req.dbUser?.id ?? null,
      });

      res.json({ ...payload, dbStatus: 'ready' });
    } catch (error) {
      logError('Hybrid search failed:', error);
      const diagnosed = classifyPostgresError(error);
      if (diagnosed.status !== 'error') {
        return res.json({
          query: String(req.body?.query ?? '').trim(),
          results: [],
          dbStatus: diagnosed.status,
          dbReason: diagnosed.reason,
          stats: {
            algorithm: VALID_ALGORITHMS.has(req.body?.algorithm) ? req.body.algorithm : 'hybrid',
            latencyMs: 0,
            totalCandidates: 0,
            returned: 0,
            semanticCount: 0,
            bm25Count: 0,
            ftsCount: 0,
            alpha: Math.min(1, Math.max(0, Number(req.body?.alpha ?? 0.5))),
            embeddingEngine: 'offline',
          },
        });
      }
      res.status(503).json({ error: diagnosed.reason });
    }
  });

  app.post('/api/search/compare', dbOptionalAuth, async (req: AuthRequest, res) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      if (!query) {
        return res.status(400).json({ error: 'Query cannot be empty.' });
      }
      const topK = Math.min(25, Math.max(3, Number(req.body?.topK) || 8));
      const alpha = Math.min(1, Math.max(0, Number(req.body?.alpha ?? 0.5)));

      const tables = await inspectCorpusTables();
      if (!tables.hasDocument) {
        return res.json({
          query,
          alpha,
          entries: [],
          jaccardMatrix: {},
          dbStatus: 'unmigrated',
          dbReason: `Connected to "${tables.activeDatabase ?? 'PostgreSQL'}", but schema tables are not migrated yet. Click One-Click Setup & Migrate to initialize them.`,
        });
      }

      const report = await compareAllSearchAlgorithms(query, topK, alpha, req.dbUser?.id ?? null);
      res.json({ ...report, dbStatus: 'ready' });
    } catch (error) {
      logError('Algorithm comparison failed:', error);
      const diagnosed = classifyPostgresError(error);
      if (diagnosed.status !== 'error') {
        return res.json({
          query: String(req.body?.query ?? '').trim(),
          alpha: Math.min(1, Math.max(0, Number(req.body?.alpha ?? 0.5))),
          entries: [],
          jaccardMatrix: {},
          dbStatus: diagnosed.status,
          dbReason: diagnosed.reason,
        });
      }
      res.status(503).json({ error: diagnosed.reason });
    }
  });

  app.get('/api/search/logs', dbOptionalAuth, async (_req: AuthRequest, res) => {
    try {
      const tables = await inspectCorpusTables();
      if (!tables.hasDocument) {
        return res.json({
          logs: [],
          dbStatus: 'unmigrated',
          dbReason: `Connected to "${tables.activeDatabase ?? 'PostgreSQL'}", but schema tables are not migrated yet.`,
        });
      }
      const rows = await db
        .select()
        .from(searchLogs)
        .orderBy(desc(searchLogs.createdAt))
        .limit(40)
        .catch(() => []);

      res.json({
        dbStatus: 'ready',
        logs: rows.map((l) => ({
          ...l,
          createdAt: l.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      logError('Fetch search logs failed:', error);
      const diagnosed = classifyPostgresError(error);
      return res.json({
        logs: [],
        dbStatus: diagnosed.status === 'error' ? 'unconnected' : diagnosed.status,
        dbReason: diagnosed.reason,
      });
    }
  });

  // ------------------------------------------------------------------
  // arXiv Search, Cached Native PDF Viewer & Offline Ingestion Pipeline
  // ------------------------------------------------------------------
  app.get('/api/arxiv/search', async (req, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const faculty = String(req.query.faculty ?? 'all');
      const maxResults = Math.min(25, Math.max(1, Number(req.query.limit) || 15));
      const rawSource = String(req.query.source ?? 'all');
      const source: AcademicSearchSource =
        rawSource === 'arxiv' || rawSource === 'openalex' || rawSource === 'semanticscholar'
          ? rawSource
          : 'all';

      const results = await searchAcademicPapers(q, faculty, maxResults, source);
      res.json({ papers: results, faculties: ARXIV_FACULTIES });
    } catch (error) {
      logError('Paper search failed:', error);
      res.status(502).json({
        error:
          error instanceof Error
            ? `Paper search failed: ${error.message}`
            : 'Unable to reach academic paper APIs right now. You can still browse your offline library.',
      });
    }
  });

  app.get('/api/arxiv/pdf/:arxivId', async (req, res) => {
    try {
      const safeId = sanitizeArxivId(req.params.arxivId);
      const { buffer } = await fetchAndCacheArxivPdf(safeId);
      const isDownload = req.query.download === '1';

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${safeId}.pdf"`
      );
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buffer);
    } catch (error) {
      logError('arXiv PDF stream failed:', error);
      res.status(404).json({ error: 'Unable to load PDF document.' });
    }
  });

  app.get('/api/papers/pdf-proxy', async (req, res) => {
    try {
      const rawUrl = String(req.query.url ?? '').trim();
      let currentUrl = isPublicHttpUrl(rawUrl);
      if (!currentUrl) {
        return res.status(400).json({ error: 'Valid public HTTP/HTTPS PDF URL is required.' });
      }

      let upstream: Response | null = null;
      for (let hop = 0; hop < 4; hop++) {
        const resp = await fetch(currentUrl.href, {
          headers: { 'User-Agent': 'LuminaChatbotResearchAssistant/1.0', Accept: 'application/pdf,*/*' },
          redirect: 'manual',
          signal: AbortSignal.timeout(15000),
        });
        if (resp.status >= 300 && resp.status < 400) {
          const location = resp.headers.get('location');
          if (!location) {
            return res.status(502).json({ error: 'Upstream PDF redirect missing Location header.' });
          }
          const nextUrl = isPublicHttpUrl(new URL(location, currentUrl.href).href);
          if (!nextUrl) {
            return res.status(400).json({ error: 'Blocked redirect to non-public address.' });
          }
          currentUrl = nextUrl;
          continue;
        }
        upstream = resp;
        break;
      }

      if (!upstream) {
        return res.status(502).json({ error: 'Too many redirects from upstream PDF host.' });
      }
      if (!upstream.ok) {
        return res.status(502).json({ error: `Upstream PDF returned status ${upstream.status}` });
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      const contentType = upstream.headers.get('content-type') || '';
      const isPdfMagic = buf.subarray(0, 5).toString('ascii') === '%PDF-';
      if (!isPdfMagic && !contentType.includes('pdf')) {
        return res.status(422).json({ error: 'Upstream URL did not return a PDF file.' });
      }
      const isDownload = req.query.download === '1';
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="paper.pdf"`
      );
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
    } catch (error) {
      logError('External PDF proxy failed:', error);
      res.status(502).json({ error: 'Unable to stream external open-access PDF.' });
    }
  });

  app.get('/api/papers/local-pdf/:key', async (req, res) => {
    try {
      const rawKey = String(req.params.key ?? '').trim();
      if (!rawKey) {
        return res.status(400).json({ error: 'Paper identifier is required.' });
      }
      const numericId = /^\d+$/.test(rawKey) ? Number(rawKey) : null;
      const { buffer, arxivId } = await getLocalPaperPdfBuffer(numericId ?? rawKey);
      const isDownload = req.query.download === '1';
      const safeFileName = arxivId.replace(/[^a-zA-Z0-9._-]/g, '_') || 'document';

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${safeFileName}.pdf"`
      );
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(buffer);
    } catch (error) {
      logError('Local PDF stream failed:', error);
      res.status(404).json({ error: 'Local PDF document not found.' });
    }
  });

  app.get('/api/papers', dbOptionalAuth, async (req: AuthRequest, res) => {
    try {
      const tables = await inspectCorpusTables();
      if (!tables.hasPapers) {
        return res.json({
          papers: [],
          dbConnected: true,
          dbStatus: 'unmigrated',
          dbReason: `Connected to "${tables.activeDatabase ?? 'PostgreSQL'}", but the papers table has not been migrated yet.`,
        });
      }
      const q = String(req.query.q ?? '').trim();
      const rows = q
        ? await db
            .select()
            .from(papers)
            .where(or(ilike(papers.title, `%${q}%`), ilike(papers.abstract, `%${q}%`)))
            .orderBy(desc(papers.ingestedAt))
        : await db.select().from(papers).orderBy(desc(papers.ingestedAt));

      res.json({
        dbConnected: true,
        dbStatus: 'ready',
        papers: rows.map((p) => ({
          id: p.id,
          arxivId: p.arxivId,
          title: p.title,
          authors: p.authors,
          abstract: p.abstract,
          faculty: p.faculty,
          categories: p.categories,
          publishedAt: p.publishedAt,
          pdfUrl: p.pdfUrl,
          chunkCount: p.chunkCount,
          ingestedAt: p.ingestedAt.toISOString(),
          hasLocalPdf: Boolean(p.localPdfPath && fs.existsSync(p.localPdfPath)),
        })),
      });
    } catch (error) {
      logError('Fetch papers failed:', error);
      const diagnosed = classifyPostgresError(error);
      if (diagnosed.status !== 'error') {
        return res.json({
          papers: [],
          dbConnected: false,
          dbStatus: diagnosed.status,
          dbReason: diagnosed.reason,
        });
      }
      res.status(503).json({ error: diagnosed.reason });
    }
  });

  app.post('/api/papers/ingest', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      if (!body.arxivId || !body.title) {
        return res.status(400).json({ error: 'Paper arxivId and title are required.' });
      }

      const summary = await ingestArxivPaper({
        arxivId: String(body.arxivId),
        title: String(body.title),
        authors: Array.isArray(body.authors)
          ? body.authors.map(String)
          : String(body.authors ?? 'Unknown').split(',').map((s) => s.trim()),
        abstract: String(body.abstract ?? ''),
        categories: Array.isArray(body.categories)
          ? body.categories.map(String)
          : String(body.categories ?? 'cs.IR').split(',').map((s) => s.trim()),
        faculty: String(body.faculty ?? 'Computer Science'),
        publishedAt: String(body.publishedAt ?? new Date().toISOString().slice(0, 10)),
        pdfUrl: typeof body.pdfUrl === 'string' ? body.pdfUrl : undefined,
        userId: req.dbUser!.id,
      });

      res.json({ summary });
    } catch (error) {
      logError('Paper ingestion failed:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to ingest paper.',
      });
    }
  });

  app.post('/api/papers/ingest-text', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const title = String(req.body?.title ?? '').trim();
      const content = String(req.body?.content ?? '').trim();
      const faculty = String(req.body?.faculty ?? 'Research Notes').trim();
      if (!title || content.length < 30) {
        return res.status(400).json({ error: 'Provide a title and at least 30 characters of content.' });
      }

      const summary = await ingestRawDocumentText({
        title,
        content,
        faculty,
        userId: req.dbUser!.id,
      });

      res.json({ summary });
    } catch (error) {
      logError('Raw text ingestion failed:', error);
      res.status(500).json({ error: 'Unable to ingest research note.' });
    }
  });

  app.post('/api/papers/ingest-file', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const fileName = String(req.body?.fileName ?? '').trim();
      const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data : undefined;
      const textContent = typeof req.body?.textContent === 'string' ? req.body.textContent : undefined;
      const faculty = String(req.body?.faculty ?? 'Local Uploads').trim();

      if (!fileName) {
        return res.status(400).json({ error: 'File name is required.' });
      }

      const summary = await ingestLocalUploadedFile({
        fileName,
        base64Data,
        textContent,
        faculty,
        userId: req.dbUser!.id,
      });

      res.json({ summary });
    } catch (error) {
      logError('Local file ingestion failed:', error);
      const msg = error instanceof Error ? error.message : 'Unable to ingest uploaded file.';
      const isValidation =
        msg.includes('Unsupported file type') ||
        msg.includes('not a valid PDF') ||
        msg.includes('exceeds the') ||
        msg.includes('too short') ||
        msg.includes('payload is empty');
      res.status(isValidation ? 400 : 500).json({ error: msg });
    }
  });

  app.delete('/api/papers/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const paperId = Number(req.params.id);
      if (!Number.isInteger(paperId) || paperId <= 0) {
        return res.status(400).json({ error: 'Invalid paper ID.' });
      }
      await db.delete(papers).where(eq(papers.id, paperId));
      bm25Engine.markDirty();
      res.json({ deleted: true });
    } catch (error) {
      logError('Delete paper failed:', error);
      res.status(500).json({ error: 'Unable to delete paper.' });
    }
  });

  // ------------------------------------------------------------------
  // Live In-Chat Re-Retrieval for Instant Retrieval Analytics Switching
  // ------------------------------------------------------------------
  app.post('/api/chat/retrieve', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      if (!query) {
        return res.status(400).json({ error: 'Query cannot be empty.' });
      }
      const algorithm: SearchAlgorithm = VALID_ALGORITHMS.has(req.body?.algorithm)
        ? req.body.algorithm
        : 'hybrid';
      const alpha = Math.min(1, Math.max(0, Number(req.body?.alpha ?? 0.5)));
      const topK = Math.min(10, Math.max(1, Math.round(Number(req.body?.topK) || 5)));

      const retrieved = await luminaAgent.retrieveCitationsForQuery({
        query,
        algorithm,
        alpha,
        topK,
        userId: req.dbUser!.id,
      });

      res.json({
        query,
        algorithm,
        alpha,
        topK,
        latencyMs: retrieved.latencyMs,
        citations: retrieved.citations,
        accuracySummary: retrieved.accuracySummary,
      });
    } catch (error) {
      logError('Chat retrieval failed:', error);
      res.status(500).json({ error: 'Unable to run retrieval analytics.' });
    }
  });

  // ------------------------------------------------------------------
  // AI Judge & Human Judge Persistence
  // ------------------------------------------------------------------
  app.post('/api/chat/judge', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      const citations = Array.isArray(req.body?.citations) ? (req.body.citations as ChatCitation[]) : [];
      const accuracySummary = (req.body?.accuracySummary as AlgorithmAccuracySummary | null) ?? null;
      if (!query || citations.length === 0) {
        return res.status(400).json({ error: 'Query and retrieved results are required for AI Judge.' });
      }
      const verdict = await luminaAgent.evaluateWithAiJudge({
        query,
        citations: citations.slice(0, 10),
        accuracySummary,
      });
      res.json({ verdict });
    } catch (error) {
      logError('AI Judge evaluation failed:', error);
      res.status(500).json({ error: 'Unable to run AI Judge.' });
    }
  });

  app.post('/api/chat/messages/:id/judge', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const msgId = Number(req.params.id);
      if (!Number.isInteger(msgId) || msgId <= 0) {
        return res.status(400).json({ error: 'Invalid message ID.' });
      }
      const verdict = req.body?.verdict as JudgeVerdict | undefined;
      if (!verdict || typeof verdict.winnerDocId !== 'number') {
        return res.status(400).json({ error: 'Valid judge verdict is required.' });
      }

      const found = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.id, msgId))
        .limit(1);
      if (!found[0]) {
        return res.status(404).json({ error: 'Message not found.' });
      }

      const ownedSession = await db
        .select({ id: chatSessions.id })
        .from(chatSessions)
        .where(eq(chatSessions.id, found[0].sessionId))
        .limit(1);
      if (!ownedSession[0]) {
        return res.status(404).json({ error: 'Session not found.' });
      }

      const meta = parsePersistedMessageMeta(found[0].citationsJson);
      meta.judgeVerdict = verdict;

      await db
        .update(chatMessages)
        .set({ citationsJson: JSON.stringify(meta) })
        .where(eq(chatMessages.id, msgId));

      res.json({ saved: true, verdict });
    } catch (error) {
      logError('Save judge verdict failed:', error);
      res.status(500).json({ error: 'Unable to save judgment.' });
    }
  });

  // ------------------------------------------------------------------
  // Encrypted App-Data Settings (theme, provider, model, AES-256-GCM keys)
  // & System Browser URL Opener (for reliable OAuth inside Tauri WebView2)
  // ------------------------------------------------------------------
  app.get('/api/memory', (_req, res) => {
    res.json({ memory: getUserMemory() });
  });

  app.delete('/api/memory', (_req, res) => {
    res.json({ memory: clearUserMemory() });
  });

  // Voice audio transcription + grammar polish (works in Tauri WebView2 via MediaRecorder)
  app.post('/api/voice/transcribe', async (req, res) => {
    try {
      const audioBase64 = String(req.body?.audioBase64 ?? '').trim();
      const mimeType = String(req.body?.mimeType ?? 'audio/webm');
      const provider = req.body?.provider as AIProviderId | undefined;
      if (!audioBase64) return res.status(400).json({ error: 'No audio payload received.' });
      const result = await luminaAgent.transcribeVoiceAudio(audioBase64, mimeType, provider);
      if (result.error && !result.text) {
        return res.status(422).json(result);
      }
      res.json(result);
    } catch (error) {
      logError('Voice transcribe failed:', error);
      res.status(500).json({ error: 'Unable to transcribe recorded audio.' });
    }
  });

  // Voice transcript AI grammar-polish (DB-free, works offline with local fallback)
  app.post('/api/voice/polish', async (req, res) => {
    try {
      const text = String(req.body?.text ?? '').trim();
      const provider = req.body?.provider as AIProviderId | undefined;
      if (!text) return res.json({ polished: '', engine: 'local' });
      const result = await luminaAgent.polishVoiceTranscript(text, provider);
      res.json(result);
    } catch (error) {
      logError('Voice polish failed:', error);
      res.json({ polished: String(req.body?.text ?? '').trim(), engine: 'local' });
    }
  });

  // 3D Studio AI Scene & Lighting Director (DB-free, server-side key failover + local fallback)
  app.post('/api/studio3d/direct', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim().slice(0, 600);
      const sceneBrief = String(req.body?.sceneBrief ?? '').trim().slice(0, 2500);
      const provider = req.body?.provider as AIProviderId | undefined;
      if (!prompt) return res.status(400).json({ error: 'Prompt is required.' });
      const result = await directStudio3DScene(prompt, sceneBrief, provider);
      res.json(result);
    } catch (error) {
      logError('Studio 3D director failed:', error);
      res.json({ rawPlan: null, engine: 'local' });
    }
  });

  // Slide & PDF Presentation Studio AI routes (DB-free, multi-provider with offline fallback)
  app.post('/api/slides/outline', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim().slice(0, 1200);
      if (!prompt) return res.status(400).json({ error: 'Presentation topic prompt is required.' });
      const slideCount = Math.max(3, Math.min(25, Math.round(Number(req.body?.slideCount) || 10)));
      const templateId =
        typeof req.body?.templateId === 'string'
          ? (req.body.templateId as SlideTemplateId)
          : undefined;
      const provider = VALID_PROVIDERS.has(req.body?.provider)
        ? (req.body.provider as AIProviderId)
        : undefined;
      const model = typeof req.body?.model === 'string' ? req.body.model.slice(0, 120) : undefined;
      const result = await generateSlideOutlineWithAgent({
        prompt,
        slideCount,
        templateId,
        provider,
        model,
      });
      res.json(result);
    } catch (error) {
      logError('Slide outline generation failed:', error);
      res.status(500).json({ error: 'Unable to generate presentation outline.' });
    }
  });

  app.post('/api/slides/generate', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim().slice(0, 1200);
      if (!prompt) return res.status(400).json({ error: 'Presentation topic prompt is required.' });
      const slideCount = Math.max(3, Math.min(25, Math.round(Number(req.body?.slideCount) || 10)));
      const templateId =
        typeof req.body?.templateId === 'string'
          ? (req.body.templateId as SlideTemplateId)
          : undefined;
      const rawOutline: unknown[] = Array.isArray(req.body?.outline) ? req.body.outline : [];
      const outline: SlideOutlineItem[] | undefined =
        rawOutline.length >= 3
          ? rawOutline
              .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
              .slice(0, 25)
              .map((o, idx) => ({
                id: typeof o.id === 'string' ? o.id.slice(0, 48) : `out-${idx + 1}`,
                title: String(o.title ?? `Slide ${idx + 1}`).trim().slice(0, 110) || `Slide ${idx + 1}`,
                layout: (typeof o.layout === 'string' ? o.layout : 'bullets') as SlideLayoutId,
                section:
                  typeof o.section === 'string' && o.section.trim()
                    ? o.section.trim().slice(0, 40)
                    : undefined,
                summary: String(o.summary ?? '').trim().slice(0, 200),
              }))
          : undefined;
      const provider = VALID_PROVIDERS.has(req.body?.provider)
        ? (req.body.provider as AIProviderId)
        : undefined;
      const model = typeof req.body?.model === 'string' ? req.body.model.slice(0, 120) : undefined;
      const result = await generateSlideDeckWithAgent({
        prompt,
        slideCount,
        templateId,
        outline,
        provider,
        model,
      });
      try {
        saveSlideVaultDeck(result.deck);
        await syncSlideDeckToWorkspace(result.deck);
      } catch (mirrorError) {
        console.warn('Slide deck workspace mirror failed:', mirrorError);
      }
      res.json(result);
    } catch (error) {
      logError('Slide deck generation failed:', error);
      res.status(500).json({ error: 'Unable to generate presentation deck.' });
    }
  });

  app.post('/api/slides/update', async (req, res) => {
    try {
      const deck = req.body?.deck as SlideDeckDocument | undefined;
      const instruction = String(req.body?.instruction ?? '').trim().slice(0, 1200);
      if (!deck || !Array.isArray(deck.slides)) {
        return res.status(400).json({ error: 'Valid slide deck payload is required.' });
      }
      if (!instruction) {
        return res.status(400).json({ error: 'Update instruction cannot be empty.' });
      }
      const rawScope = req.body?.scope;
      const scope: SlideAgentScope =
        rawScope === 'all' ? 'all' : rawScope === 'range' ? 'range' : 'single';
      const activeSlideIndex = Math.max(0, Math.round(Number(req.body?.activeSlideIndex) || 0));
      const rangeStart =
        req.body?.rangeStart != null
          ? Math.max(1, Math.min(deck.slides.length, Math.round(Number(req.body.rangeStart) || 1)))
          : undefined;
      const rangeEnd =
        req.body?.rangeEnd != null
          ? Math.max(1, Math.min(deck.slides.length, Math.round(Number(req.body.rangeEnd) || deck.slides.length)))
          : undefined;
      const provider = VALID_PROVIDERS.has(req.body?.provider)
        ? (req.body.provider as AIProviderId)
        : undefined;
      const model = typeof req.body?.model === 'string' ? req.body.model.slice(0, 120) : undefined;
      const result = await updateSlideDeckWithAgent({
        deck,
        instruction,
        scope,
        activeSlideIndex,
        rangeStart,
        rangeEnd,
        provider,
        model,
      });
      try {
        saveSlideVaultDeck(result.deck);
        await syncSlideDeckToWorkspace(result.deck);
      } catch (mirrorError) {
        console.warn('Slide deck workspace mirror failed:', mirrorError);
      }
      res.json(result);
    } catch (error) {
      logError('Slide deck update failed:', error);
      res.status(500).json({ error: 'Unable to update slide deck.' });
    }
  });

  app.post('/api/slides/stream-update', async (req, res) => {
    const deck = req.body?.deck as SlideDeckDocument | undefined;
    const instruction = String(req.body?.instruction ?? '').trim().slice(0, 1600);
    if (!deck || !Array.isArray(deck.slides)) {
      return res.status(400).json({ error: 'Valid slide deck payload is required.' });
    }
    if (!instruction) {
      return res.status(400).json({ error: 'Update instruction cannot be empty.' });
    }

    const rawScope = req.body?.scope;
    const scope: SlideAgentScope =
      rawScope === 'all' ? 'all' : rawScope === 'range' ? 'range' : 'single';
    const activeSlideIndex = Math.max(0, Math.round(Number(req.body?.activeSlideIndex) || 0));
    const rangeStart =
      req.body?.rangeStart != null
        ? Math.max(1, Math.min(deck.slides.length, Math.round(Number(req.body.rangeStart) || 1)))
        : undefined;
    const rangeEnd =
      req.body?.rangeEnd != null
        ? Math.max(1, Math.min(deck.slides.length, Math.round(Number(req.body.rangeEnd) || deck.slides.length)))
        : undefined;
    const provider = VALID_PROVIDERS.has(req.body?.provider)
      ? (req.body.provider as AIProviderId)
      : undefined;
    const model = typeof req.body?.model === 'string' ? req.body.model.slice(0, 120) : undefined;
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
    const history: Array<{ role: 'user' | 'assistant'; content: string }> = rawHistory
      .slice(-8)
      .filter(
        (m: unknown): m is { role: 'user' | 'assistant'; content: string } =>
          Boolean(
            m &&
              typeof m === 'object' &&
              ((m as { role?: unknown }).role === 'user' || (m as { role?: unknown }).role === 'assistant') &&
              typeof (m as { content?: unknown }).content === 'string'
          )
      )
      .map((m: { role: 'user' | 'assistant'; content: string }) => ({
        role: m.role,
        content: m.content.slice(0, 900),
      }));

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    let closed = false;
    const handleClose = () => {
      if (closed || res.writableEnded) return;
      closed = true;
      abortController.abort();
    };
    res.on('close', handleClose);

    const emit = (evt: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(evt)}\n\n`);
    };

    const keepalive = setInterval(() => {
      if (!closed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 5000);

    try {
      const updatedDeck = await streamSlideAgentUpdate({
        deck,
        instruction,
        scope,
        activeSlideIndex,
        rangeStart,
        rangeEnd,
        history,
        provider,
        model,
        emit,
        signal: abortController.signal,
      });

      if (updatedDeck && !closed) {
        try {
          saveSlideVaultDeck(updatedDeck);
        } catch (vaultErr) {
          console.warn('Slide vault save failed after stream update:', vaultErr);
        }
        // Mirror .pptx to workspace asynchronously so the UI never waits on disk ZIP export
        void syncSlideDeckToWorkspace(updatedDeck).catch((mirrorErr) => {
          console.warn('Background slide deck workspace mirror failed:', mirrorErr);
        });
      }
    } catch (error) {
      if (!closed && !(error instanceof Error && error.name === 'AbortError')) {
        logError('Streaming slide update failed:', error);
        emit({
          type: 'error',
          message: error instanceof Error ? error.message : 'Unable to stream slide update.',
        });
      }
    } finally {
      clearInterval(keepalive);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/slides/import', async (req, res) => {
    try {
      const fileName = String(req.body?.fileName ?? '').trim().slice(0, 180);
      if (!fileName || !/\.(pptx|md|markdown|txt|csv|tsv|xlsx)$/i.test(fileName)) {
        return res
          .status(400)
          .json({ error: 'Please select a .pptx, .csv, .xlsx, .md, or .txt file.' });
      }
      const contentBase64 =
        typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : undefined;
      const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText : undefined;
      if (contentBase64 && contentBase64.length > 16_800_000) {
        return res.status(413).json({ error: 'Imported .pptx file exceeds the 12 MB limit.' });
      }
      if (rawText && rawText.length > 500_000) {
        return res.status(413).json({ error: 'Imported text file exceeds the 500 KB limit.' });
      }
      if (!contentBase64 && !rawText?.trim()) {
        return res.status(400).json({ error: 'Imported file content is empty.' });
      }
      const templateId =
        typeof req.body?.templateId === 'string'
          ? (req.body.templateId as SlideTemplateId)
          : undefined;
      const restyleWithAi =
        typeof req.body?.restyleWithAi === 'boolean'
          ? req.body.restyleWithAi
          : !/\.pptx$/i.test(fileName);
      const provider = VALID_PROVIDERS.has(req.body?.provider)
        ? (req.body.provider as AIProviderId)
        : undefined;
      const model = typeof req.body?.model === 'string' ? req.body.model.slice(0, 120) : undefined;

      const result = await importPresentationWithAgent({
        fileName,
        contentBase64,
        rawText,
        templateId,
        restyleWithAi,
        provider,
        model,
      });
      try {
        saveSlideVaultDeck(result.deck);
        await syncSlideDeckToWorkspace(result.deck);
      } catch {
        // Non-fatal if vault/workspace write fails
      }
      res.json(result);
    } catch (error) {
      logError('Presentation file import failed:', error);
      const msg = error instanceof Error ? error.message : 'Unable to import presentation file.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/slides/generate-image', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim().slice(0, 600);
      if (!prompt) return res.status(400).json({ error: 'Visual prompt is required.' });
      const templateId =
        typeof req.body?.templateId === 'string'
          ? (req.body.templateId as SlideTemplateId)
          : undefined;
      const provider = VALID_PROVIDERS.has(req.body?.provider)
        ? (req.body.provider as AIProviderId)
        : undefined;
      const model = typeof req.body?.model === 'string' ? req.body.model.slice(0, 120) : undefined;
      const result = await generateSlideImageWithAgent({
        prompt,
        templateId,
        provider,
        model,
      });
      res.json(result);
    } catch (error) {
      logError('Slide image generation failed:', error);
      res.status(500).json({ error: 'Unable to generate slide visual.' });
    }
  });

  app.post('/api/slides/review', async (req, res) => {
    try {
      const deck = req.body?.deck as SlideDeckDocument | undefined;
      if (!deck || !Array.isArray(deck.slides)) {
        return res.status(400).json({ error: 'Valid slide deck payload is required.' });
      }
      const provider = VALID_PROVIDERS.has(req.body?.provider)
        ? (req.body.provider as AIProviderId)
        : undefined;
      const model = typeof req.body?.model === 'string' ? req.body.model.slice(0, 120) : undefined;
      const result = await reviewSlideDeckWithAgent({ deck, provider, model });
      res.json(result);
    } catch (error) {
      logError('Slide deck review failed:', error);
      res.status(500).json({ error: 'Unable to review slide deck.' });
    }
  });

  app.post('/api/slides/from-source', async (req, res) => {
    try {
      const sourceText = String(req.body?.sourceText ?? '').trim();
      if (!sourceText) return res.status(400).json({ error: 'Source text is required.' });
      const sourceTitle = String(req.body?.sourceTitle ?? 'Presentation Briefing').trim().slice(0, 140);
      const citationLabel =
        typeof req.body?.citationLabel === 'string' ? req.body.citationLabel.trim().slice(0, 120) : undefined;
      const slideCount = Math.max(3, Math.min(25, Math.round(Number(req.body?.slideCount) || 10)));
      const templateId =
        typeof req.body?.templateId === 'string'
          ? (req.body.templateId as SlideTemplateId)
          : undefined;
      const provider = VALID_PROVIDERS.has(req.body?.provider)
        ? (req.body.provider as AIProviderId)
        : undefined;
      const model = typeof req.body?.model === 'string' ? req.body.model.slice(0, 120) : undefined;
      const result = await generateDeckFromSourceWithAgent({
        sourceTitle,
        sourceText,
        citationLabel,
        slideCount,
        templateId,
        provider,
        model,
      });
      try {
        saveSlideVaultDeck(result.deck);
        await syncSlideDeckToWorkspace(result.deck);
      } catch (mirrorError) {
        console.warn('Slide deck workspace mirror failed:', mirrorError);
      }
      res.json(result);
    } catch (error) {
      logError('Source-to-slides generation failed:', error);
      res.status(500).json({ error: 'Unable to convert source into presentation.' });
    }
  });

  app.get('/api/slides/stock-photos', async (req, res) => {
    try {
      const q = String(req.query?.q ?? '').trim().slice(0, 140);
      if (!q) return res.json({ items: [] });

      const apiUrl = new URL('https://commons.wikimedia.org/w/api.php');
      apiUrl.searchParams.set('action', 'query');
      apiUrl.searchParams.set('format', 'json');
      apiUrl.searchParams.set('origin', '*');
      apiUrl.searchParams.set('generator', 'search');
      apiUrl.searchParams.set('gsrnamespace', '6');
      apiUrl.searchParams.set('gsrlimit', '12');
      apiUrl.searchParams.set('gsrsearch', `${q} filetype:bitmap`);
      apiUrl.searchParams.set('prop', 'imageinfo');
      apiUrl.searchParams.set('iiprop', 'url|extmetadata');
      apiUrl.searchParams.set('iiurlwidth', '960');

      const upstream = await fetch(apiUrl.toString(), {
        headers: { 'User-Agent': 'LuminaSlideStudio/1.0 (local desktop app)' },
        signal: AbortSignal.timeout(8000),
      });
      if (!upstream.ok) {
        return res.status(502).json({ error: 'Unable to reach Wikimedia Commons image search.' });
      }
      const data = (await upstream.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title?: string;
              imageinfo?: Array<{
                thumburl?: string;
                url?: string;
                extmetadata?: {
                  Artist?: { value?: string };
                  LicenseShortName?: { value?: string };
                };
              }>;
            }
          >;
        };
      };

      const pages = Object.values(data?.query?.pages ?? {});
      const items = pages
        .map((pg) => {
          const info = pg.imageinfo?.[0];
          const thumbUrl = info?.thumburl || info?.url || '';
          const fullUrl = info?.url || thumbUrl;
          if (!/^https:\/\/upload\.wikimedia\.org\//i.test(thumbUrl)) return null;
          if (/\.(svg|tif|tiff|pdf|ogv|webm|djvu)$/i.test(fullUrl)) return null;
          const cleanTitle = (pg.title || 'Photo')
            .replace(/^File:/i, '')
            .replace(/\.[^.]+$/, '')
            .replace(/[_-]+/g, ' ')
            .trim()
            .slice(0, 80);
          const license = info?.extmetadata?.LicenseShortName?.value
            ? info.extmetadata.LicenseShortName.value.replace(/<[^>]+>/g, '').trim()
            : 'Wikimedia Commons';
          return {
            title: cleanTitle || q,
            thumbUrl,
            fullUrl,
            credit: `Photo via Wikimedia Commons (${license})`,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .slice(0, 9);

      res.json({ items });
    } catch (error) {
      logError('Stock photo search failed:', error);
      res.status(500).json({ error: 'Unable to search stock photos right now.' });
    }
  });

  app.get('/api/slides/tts/voices', (_req, res) => {
    res.json({ voices: AI_TTS_VOICES });
  });

  app.post('/api/slides/tts', async (req, res) => {
    try {
      const text = String(req.body?.text ?? '').trim();
      if (!text) return res.status(400).json({ error: 'Narration text is required.' });
      if (text.length > 3000) {
        return res.status(400).json({ error: 'Narration text is too long (max 3000 characters).' });
      }
      const voiceId = typeof req.body?.voiceId === 'string' ? req.body.voiceId.trim().slice(0, 48) : undefined;
      const slideTitle =
        typeof req.body?.slideTitle === 'string' ? req.body.slideTitle.trim().slice(0, 140) : undefined;
      const language =
        typeof req.body?.language === 'string' ? req.body.language.trim().slice(0, 48) : undefined;
      const provider = VALID_PROVIDERS.has(req.body?.provider)
        ? (req.body.provider as AIProviderId)
        : undefined;

      const result = await synthesizeSlideSpeechWithAi({
        text,
        voiceId,
        provider,
        slideTitle,
        language,
      });
      res.json(result);
    } catch (error) {
      logError('Slide AI TTS failed:', error);
      const msg = error instanceof Error ? error.message : 'Unable to generate AI narration audio.';
      const status = msg.includes('No neural AI voice provider') ? 400 : 500;
      res.status(status).json({ error: msg });
    }
  });

  app.get('/api/vault/assets', async (req, res) => {
    try {
      const limit = Math.max(1, Math.min(60, Math.round(Number(req.query?.limit) || 36)));
      res.json({ assets: await listVaultVisualAssetsAsync(limit) });
    } catch (error) {
      logError('Failed to list vault visual assets:', error);
      res.status(500).json({ error: 'Unable to scan vault visual assets.' });
    }
  });

  app.get('/api/slides/vault', (_req, res) => {
    try {
      syncUnindexedWorkspacePresentations();
      res.json({ decks: listSlideVaultDecks() });
    } catch (error) {
      logError('Failed to list slide vault:', error);
      res.status(500).json({ error: 'Unable to load saved presentations.' });
    }
  });

  app.get('/api/slides/vault/:id', (req, res) => {
    try {
      const record = getSlideVaultDeck(String(req.params.id ?? ''));
      if (!record) return res.status(404).json({ error: 'Presentation not found.' });
      res.json(record);
    } catch (error) {
      logError('Failed to load slide vault deck:', error);
      res.status(500).json({ error: 'Unable to load presentation.' });
    }
  });

  app.put('/api/slides/vault/:id', async (req, res) => {
    try {
      const rawDeck = req.body?.deck as SlideDeckDocument | undefined;
      if (!rawDeck || !Array.isArray(rawDeck.slides)) {
        return res.status(400).json({ error: 'Valid slide deck payload is required.' });
      }
      const id = String(req.params.id ?? rawDeck.id);
      const saved = saveSlideVaultDeck(
        { ...rawDeck, id },
        {
          createSnapshot: Boolean(req.body?.createSnapshot),
          snapshotLabel:
            typeof req.body?.snapshotLabel === 'string' ? req.body.snapshotLabel : undefined,
        }
      );
      try {
        await renameSlideDeckWorkspaceFile(saved.deck);
      } catch (mirrorError) {
        console.warn('Slide deck workspace rename failed:', mirrorError);
      }
      res.json(saved);
    } catch (error) {
      logError('Failed to save slide vault deck:', error);
      res.status(500).json({ error: 'Unable to save presentation.' });
    }
  });

  app.post('/api/slides/workspace-save', async (req, res) => {
    try {
      const rawDeck = req.body?.deck as SlideDeckDocument | undefined;
      if (!rawDeck || !Array.isArray(rawDeck.slides)) {
        return res.status(400).json({ error: 'Valid slide deck payload is required.' });
      }
      const deck = sanitizeSlideDeck(rawDeck);
      let pptxBytes: Buffer | undefined;
      if (typeof req.body?.pptxBase64 === 'string' && req.body.pptxBase64.trim()) {
        const encoded = req.body.pptxBase64.trim();
        if (encoded.length > 22_000_000) {
          return res.status(413).json({ error: 'Presentation is too large to mirror to the workspace.' });
        }
        pptxBytes = Buffer.from(encoded, 'base64');
      }
      const saved = await syncSlideDeckToWorkspace(deck, pptxBytes);
      res.json(saved);
    } catch (error) {
      logError('Failed to mirror slide deck to workspace:', error);
      res.status(500).json({ error: 'Unable to save presentation to workspace folder.' });
    }
  });

  app.delete('/api/slides/vault/:id', (req, res) => {
    try {
      const id = String(req.params.id ?? '');
      const deleted = deleteSlideVaultDeck(id);
      removeSlideDeckFromWorkspace(id);
      res.json({ deleted });
    } catch (error) {
      logError('Failed to delete slide vault deck:', error);
      res.status(500).json({ error: 'Unable to delete presentation.' });
    }
  });

  app.get('/api/settings', (_req, res) => {
    res.json({
      settings: getAppSettings(),
      providers: luminaAgent.getProviderCatalog(),
    });
  });

  app.patch('/api/settings', (req, res) => {
    const settings = updateAppSettings(req.body ?? {});
    res.json({
      settings,
      providers: luminaAgent.getProviderCatalog(),
    });
  });

  app.post('/api/system/open-url', (req, res) => {
    const rawUrl = String(req.body?.url ?? '').trim();
    const parsedUrl = isPublicHttpUrl(rawUrl);
    if (!parsedUrl || parsedUrl.protocol !== 'https:') {
      return res.status(400).json({ error: 'Only public HTTPS URLs can be opened.' });
    }
    const safeHref = parsedUrl.href;
    try {
      let child;
      if (process.platform === 'win32') {
        // Use rundll32 directly (no cmd.exe shell) so `&` query params in OAuth PKCE URLs are never truncated
        child = spawn('rundll32', ['url.dll,FileProtocolHandler', safeHref], {
          detached: true,
          stdio: 'ignore',
        });
      } else if (process.platform === 'darwin') {
        child = spawn('open', [safeHref], { detached: true, stdio: 'ignore' });
      } else {
        child = spawn('xdg-open', [safeHref], { detached: true, stdio: 'ignore' });
      }
      child.on('error', () => {});
      child.unref();
      res.json({ opened: true });
    } catch (error) {
      logError('Failed to open external browser:', error);
      res.status(500).json({ error: 'Unable to open system browser.' });
    }
  });

  app.get('/api/code/runtimes', async (_req, res) => {
    try {
      const info = await detectCodeRuntimes();
      res.json(info);
    } catch (error) {
      logError('Runtime detection failed:', error);
      res.status(500).json({ error: 'Unable to detect local code runtimes.' });
    }
  });

  app.post('/api/code/run', async (req, res) => {
    try {
      const language = typeof req.body?.language === 'string' ? req.body.language.trim() : '';
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const timeoutMs = Number(req.body?.timeoutMs) || 25_000;
      if (!code.trim()) {
        return res.status(400).json({ error: 'Code snippet cannot be empty.' });
      }
      if (code.length > 150_000) {
        return res.status(400).json({ error: 'Code snippet exceeds maximum size (150 KB).' });
      }
      const result = await executeLocalCode({ language, code, timeoutMs });
      res.json(result);
    } catch (error) {
      logError('Local code execution failed:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Unable to execute code locally.',
      });
    }
  });

  app.get('/api/providers', (_req, res) => {
    res.json({
      providers: luminaAgent.getProviderCatalog(),
      localModels: luminaAgent.getLocalModels(),
      localConfig: luminaAgent.getLocalEngineConfig(),
      downloads: luminaAgent.getDownloadJobs(),
    });
  });

  app.post('/api/providers/keys', (req, res) => {
    const provider = String(req.body?.provider ?? '').trim() as CloudProviderKeyId;
    if (!['gemini', 'openai', 'deepseek', 'anthropic', 'openrouter'].includes(provider)) {
      return res.status(400).json({ error: 'Unsupported provider. Use gemini, openai, deepseek, anthropic, or openrouter.' });
    }
    const apiKey = String(req.body?.apiKey ?? '').trim();
    const settings = saveProviderApiKey(provider, apiKey);
    res.json({
      saved: true,
      provider,
      configured: Boolean(apiKey),
      settings,
      providers: luminaAgent.getProviderCatalog(),
    });
  });

  app.post('/api/providers/test', async (req, res) => {
    const provider = String(req.body?.provider ?? '').trim() as CloudProviderKeyId;
    if (!['gemini', 'openai', 'deepseek', 'anthropic', 'openrouter'].includes(provider)) {
      return res.status(400).json({ ok: false, message: 'Unsupported provider.' });
    }
    const savedSettings = getAppSettings();
    const draftKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const apiKey = draftKey || savedSettings.apiKeys[provider] || '';
    if (!apiKey) {
      return res.status(400).json({ ok: false, message: 'No API key configured for this provider.' });
    }

    const startedAt = Date.now();
    try {
      let response: globalThis.Response;
      const signal = AbortSignal.timeout(7000);
      if (provider === 'gemini') {
        response = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
          method: 'GET',
          headers: { 'x-goog-api-key': apiKey },
          signal,
        });
      } else if (provider === 'openai') {
        response = await fetch('https://api.openai.com/v1/models?limit=1', {
          method: 'GET',
          headers: { Authorization: `Bearer ${apiKey}` },
          signal,
        });
      } else if (provider === 'deepseek') {
        response = await fetch('https://api.deepseek.com/models', {
          method: 'GET',
          headers: { Authorization: `Bearer ${apiKey}` },
          signal,
        });
      } else if (provider === 'anthropic') {
        response = await fetch('https://api.anthropic.com/v1/models?limit=1', {
          method: 'GET',
          headers: {
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          signal,
        });
      } else {
        response = await fetch('https://openrouter.ai/api/v1/key', {
          method: 'GET',
          headers: { Authorization: `Bearer ${apiKey}` },
          signal,
        });
      }

      const latencyMs = Math.max(1, Date.now() - startedAt);
      if (response.ok) {
        return res.json({
          ok: true,
          latencyMs,
          message: `Connected (${latencyMs} ms)`,
        });
      }
      const statusText =
        response.status === 401 || response.status === 403
          ? 'Invalid or unauthorized API key.'
          : response.status === 429
            ? 'Key valid, but rate limited.'
            : `Provider responded with HTTP ${response.status}.`;
      return res.json({
        ok: response.status === 429,
        latencyMs,
        message: statusText,
      });
    } catch (err) {
      const latencyMs = Math.max(1, Date.now() - startedAt);
      const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      return res.json({
        ok: false,
        latencyMs,
        message: isTimeout ? 'Connection timed out after 7s.' : 'Unable to reach provider endpoint.',
      });
    }
  });

  // ------------------------------------------------------------------
  // DB-Free Media Serving & Direct Multi-Provider Media Regeneration
  // ------------------------------------------------------------------
  // Raw binary slide media upload + HTTP 206 byte-range video streaming (persists in vault/lumina-ppt/.media)
  const slideMediaDir = () => {
    const dir = path.join(getVaultTree().vaultRoot, 'lumina-ppt', '.media');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  };

  app.post(
    '/api/slides/media/upload',
    express.raw({ type: '*/*', limit: '250mb' }),
    (req, res) => {
      try {
        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from([]);
        if (buf.length === 0) {
          return res.status(400).json({ error: 'Empty media upload.' });
        }
        const rawName = decodeURIComponent(String(req.headers['x-file-name'] ?? 'media.mp4'));
        const extMatch = rawName.toLowerCase().match(/\.(mp4|webm|mov|ogg|m4v|mkv|gif|png|jpg|jpeg|webp)$/);
        const ext = extMatch ? extMatch[1] : 'mp4';
        const id = `sm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
        const dest = path.join(slideMediaDir(), id);
        fs.writeFileSync(dest, buf);
        return res.json({ url: `/api/slides/media/${id}` });
      } catch (err) {
        logError('Slide media upload failed:', err);
        return res.status(500).json({ error: 'Failed to save slide media.' });
      }
    }
  );

  app.get('/api/slides/media/:name', (req, res) => {
    const safeName = path.basename(String(req.params.name ?? '').trim());
    if (!safeName || !/^sm-[a-z0-9-]+\.(mp4|webm|mov|ogg|m4v|mkv|gif|png|jpg|jpeg|webp)$/i.test(safeName)) {
      return res.status(400).end();
    }
    const filePath = path.join(slideMediaDir(), safeName);
    if (!fs.existsSync(filePath)) return res.status(404).end();

    const ext = path.extname(safeName).slice(1).toLowerCase();
    const mimeMap: Record<string, string> = {
      mp4: 'video/mp4',
      m4v: 'video/mp4',
      webm: 'video/webm',
      mov: 'video/quicktime',
      ogg: 'video/ogg',
      mkv: 'video/x-matroska',
      gif: 'image/gif',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
    };
    const contentType = mimeMap[ext] || 'application/octet-stream';
    const stat = fs.statSync(filePath);
    const total = stat.size;
    const range = req.headers.range;

    if (range) {
      const match = range.match(/bytes=(\d*)-(\d*)/);
      const start = match && match[1] ? parseInt(match[1], 10) : 0;
      const end = match && match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
      if (start >= total || end < start) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Accept-Ranges': 'bytes',
      'Content-Length': total,
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  app.get('/api/media/:filename', (req, res) => {
    const filename = String(req.params.filename ?? '').trim();
    const cached = getCachedMediaFile(filename);
    if (!cached) {
      return res.status(404).json({ error: 'Media asset not found.' });
    }
    res.setHeader('Content-Type', cached.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(cached.filePath);
  });

  app.post('/api/media/generate', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim().slice(0, 1200);
      if (!prompt) {
        return res.status(400).json({ error: 'Prompt cannot be empty.' });
      }
      const rawKind = String(req.body?.kind ?? 'image');
      const kind: GeneratedMediaKind =
        rawKind === 'gif' || rawKind === 'video' ? rawKind : 'image';
      const rawAr = String(req.body?.aspectRatio ?? '');
      const aspectRatio: MediaAspectRatio | undefined =
        rawAr === '16:9' || rawAr === '1:1' || rawAr === '9:16' || rawAr === '4:3' ? rawAr : undefined;
      const settings = getAppSettings();
      const provider: AIProviderId = VALID_PROVIDERS.has(req.body?.provider)
        ? (req.body.provider as AIProviderId)
        : settings.selectedProvider;
      const model =
        typeof req.body?.model === 'string' && req.body.model.trim()
          ? req.body.model.trim().slice(0, 120)
          : settings.selectedModel;
      const enginePref =
        req.body?.enginePreference === 'native' || req.body?.enginePreference === 'studio'
          ? req.body.enginePreference
          : 'auto';

      const item = await orchestrateMediaGeneration({
        prompt,
        request: { kind, aspectRatio, enginePreference: enginePref },
        provider,
        model,
      });
      return res.json({ item });
    } catch (err) {
      logError('Direct media generation failed:', err);
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to generate media.' });
    }
  });

  // ------------------------------------------------------------------
  // OpenRouter One-Click OAuth PKCE + Live Free Models Loader
  // ------------------------------------------------------------------
  const OPENROUTER_PKCE_TTL_MS = 15 * 60 * 1000;
  const OPENROUTER_PKCE_FILE = path.join(
    process.env.LUMINA_DATA_DIR || process.cwd(),
    '.lumina-cache',
    'openrouter-pkce.json'
  );
  interface OpenRouterPkceEntry {
    verifier: string;
    createdAt: number;
  }
  const completedOpenRouterCodes = new Map<string, number>();

  function readOpenRouterPkceQueue(): OpenRouterPkceEntry[] {
    try {
      if (!fs.existsSync(OPENROUTER_PKCE_FILE)) return [];
      const raw = JSON.parse(fs.readFileSync(OPENROUTER_PKCE_FILE, 'utf8'));
      const now = Date.now();
      const list = Array.isArray(raw) ? raw : [];
      return list.filter(
        (e): e is OpenRouterPkceEntry =>
          Boolean(
            e &&
              typeof e.verifier === 'string' &&
              typeof e.createdAt === 'number' &&
              now - e.createdAt < OPENROUTER_PKCE_TTL_MS
          )
      );
    } catch {
      return [];
    }
  }

  function writeOpenRouterPkceQueue(entries: OpenRouterPkceEntry[]): void {
    try {
      fs.mkdirSync(path.dirname(OPENROUTER_PKCE_FILE), { recursive: true });
      fs.writeFileSync(OPENROUTER_PKCE_FILE, JSON.stringify(entries.slice(0, 6)), { mode: 0o600 });
    } catch {
      // Non-fatal if cache directory is read-only
    }
  }

  function escapeHtmlText(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function buildOpenRouterSuccessHtml(): string {
    return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>OpenRouter Connected — Lumina Chatbot</title></head>
  <body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f121a;color:#eceff4;font-family:system-ui,-apple-system,sans-serif">
    <div style="max-width:420px;padding:28px 32px;border-radius:14px;background:#16181f;border:1px solid rgba(255,255,255,0.08);text-align:center">
      <div style="font-size:28px;margin-bottom:10px">✓</div>
      <h2 style="margin:0 0 8px;font-size:18px">OpenRouter Connected</h2>
      <p style="margin:0;font-size:13px;color:#9ca3b4;line-height:1.5">
        Your OpenRouter account and free models are now active in Lumina Chatbot. You can close this tab and return to the app.
      </p>
    </div>
    <script>setTimeout(() => { try { window.close(); } catch {} }, 1800);</script>
  </body>
</html>`;
  }

  app.get('/api/providers/openrouter/auth-url', (req, res) => {
    const verifier = crypto.randomBytes(48).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const existing = readOpenRouterPkceQueue();
    writeOpenRouterPkceQueue([{ verifier, createdAt: Date.now() }, ...existing]);

    const host = req.get('host') || `127.0.0.1:${process.env.PORT || 3000}`;
    const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
    const callbackUrl = `${proto}://${host}/api/providers/openrouter/callback`;
    const authUrl =
      `https://openrouter.ai/auth?callback_url=${encodeURIComponent(callbackUrl)}` +
      `&code_challenge=${encodeURIComponent(challenge)}&code_challenge_method=S256`;

    res.json({ url: authUrl, callbackUrl });
  });

  app.get('/api/providers/openrouter/callback', async (req, res) => {
    const code = String(req.query.code ?? '').trim();
    if (!code) {
      res.status(400).send('<html><body style="font-family:sans-serif;padding:32px"><h3>Missing OpenRouter authorization code.</h3></body></html>');
      return;
    }

    // Prune completed-code cache and return success idempotently on duplicate/reloaded callbacks
    const now = Date.now();
    for (const [k, ts] of completedOpenRouterCodes.entries()) {
      if (now - ts > 5 * 60 * 1000) completedOpenRouterCodes.delete(k);
    }
    if (completedOpenRouterCodes.has(code)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(buildOpenRouterSuccessHtml());
      return;
    }

    const pkceQueue = readOpenRouterPkceQueue();

    try {
      const candidates: Array<{ payload: Record<string, string>; verifier?: string }> = pkceQueue.map(
        (entry) => ({
          payload: {
            code,
            code_verifier: entry.verifier,
            code_challenge_method: 'S256',
          },
          verifier: entry.verifier,
        })
      );
      // Fallback for non-PKCE authorization links (only tried if S256 candidates fail or queue is empty)
      candidates.push({ payload: { code } });

      let exchangedKey: string | null = null;
      let matchedVerifier: string | undefined;
      let lastErrorMsg = 'OpenRouter key exchange failed.';

      for (const candidate of candidates) {
        const exchangeRes = await fetch('https://openrouter.ai/api/v1/auth/keys', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(candidate.payload),
          signal: AbortSignal.timeout(15000),
        });

        if (exchangeRes.ok) {
          const data = (await exchangeRes.json()) as { key?: string };
          if (data.key) {
            exchangedKey = data.key;
            matchedVerifier = candidate.verifier;
            break;
          }
          lastErrorMsg = 'OpenRouter did not return an API key.';
          break;
        }

        const errText = await exchangeRes.text();
        lastErrorMsg = `OpenRouter key exchange failed (${exchangeRes.status}): ${errText.slice(0, 180)}`;
        // Only retry alternate verifiers / non-PKCE fallback on 400 PKCE mismatch errors
        if (exchangeRes.status !== 400) {
          break;
        }
      }

      if (!exchangedKey) {
        if (pkceQueue.length === 0 && getAppSettings().apiKeys.openrouter) {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.send(buildOpenRouterSuccessHtml());
          return;
        }
        throw new Error(lastErrorMsg);
      }

      if (matchedVerifier) {
        writeOpenRouterPkceQueue(pkceQueue.filter((e) => e.verifier !== matchedVerifier));
      }
      completedOpenRouterCodes.set(code, Date.now());
      saveProviderApiKey('openrouter', exchangedKey);

      // Immediately refresh live free models catalog in the background
      await luminaAgent.fetchOpenRouterFreeModels().catch(() => {});

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(buildOpenRouterSuccessHtml());
    } catch (error) {
      logError('OpenRouter OAuth callback failed:', error);
      const msg = error instanceof Error ? error.message : 'Authorization failed.';
      res.status(502).send(
        `<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:32px;background:#0f121a;color:#eceff4"><h3>OpenRouter Connection Failed</h3><p style="color:#f87171">${escapeHtmlText(msg)}</p><p style="color:#9ca3b4;font-size:13px">Close this tab and click <strong>Connect OpenRouter</strong> in Lumina Settings to start a fresh sign-in.</p></body></html>`
      );
    }
  });

  app.get('/api/providers/openrouter/free-models', async (_req, res) => {
    try {
      const models = await luminaAgent.fetchOpenRouterFreeModels();
      res.json({
        models,
        providers: luminaAgent.getProviderCatalog(),
      });
    } catch (error) {
      logError('OpenRouter free models fetch failed:', error);
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Unable to fetch OpenRouter free models.',
      });
    }
  });

  app.post('/api/providers/local/config', (req, res) => {
    const config = luminaAgent.updateLocalEngineConfig(req.body ?? {});
    res.json({
      localConfig: config,
      providers: luminaAgent.getProviderCatalog(),
      localModels: luminaAgent.getLocalModels(),
    });
  });

  app.get('/api/providers/huggingface/search', async (req, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const models = await luminaAgent.searchHuggingFaceGguf(q);
      res.json({ models });
    } catch (error) {
      logError('HuggingFace search failed:', error);
      res.status(502).json({
        error: 'Unable to query HuggingFace Hub right now. Check network connectivity or select a curated local model.',
      });
    }
  });

  app.post('/api/providers/local/download', optionalAuth, async (req, res) => {
    try {
      const repoId = String(req.body?.repoId ?? '').trim();
      const quantization = typeof req.body?.quantization === 'string' ? req.body.quantization : 'Q4_K_M';
      const modelName = typeof req.body?.modelName === 'string' ? req.body.modelName : undefined;
      if (!repoId) {
        return res.status(400).json({ error: 'Repository ID is required.' });
      }
      const job = await luminaAgent.downloadFromHuggingFace({
        repoId,
        quantization,
        modelName,
      });
      res.json({
        job,
        localModels: luminaAgent.getLocalModels(),
        localConfig: luminaAgent.getLocalEngineConfig(),
        providers: luminaAgent.getProviderCatalog(),
        downloads: luminaAgent.getDownloadJobs(),
      });
    } catch (error) {
      logError('Local model download failed:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Unable to download model from HuggingFace.',
      });
    }
  });

  app.delete('/api/providers/local/models/:id(*)', optionalAuth, (req, res) => {
    const modelId = decodeURIComponent(req.params.id || '');
    const removed = luminaAgent.removeLocalModel(modelId);
    if (!removed) {
      return res.status(400).json({ error: 'Cannot remove built-in or unknown model.' });
    }
    res.json({
      removed: true,
      localModels: luminaAgent.getLocalModels(),
      localConfig: luminaAgent.getLocalEngineConfig(),
      providers: luminaAgent.getProviderCatalog(),
    });
  });

  app.post('/api/providers/local/probe', optionalAuth, async (req, res) => {
    const baseUrl = typeof req.body?.baseUrl === 'string' ? req.body.baseUrl : undefined;
    const status = await luminaAgent.probeLocalDaemon(baseUrl);
    res.json({
      ...status,
      localModels: luminaAgent.getLocalModels(),
      providers: luminaAgent.getProviderCatalog(),
    });
  });

  // ------------------------------------------------------------------
  // Local PostgreSQL One-Click Setup, Migrations & Extension Validator
  // ------------------------------------------------------------------
  app.get('/api/db/status', dbAdmin, async (_req, res) => {
    try {
      const report = await getDatabaseStatusFast();
      res.json({ report });
    } catch (error) {
      logError('Database verification failed:', error);
      res.status(503).json({ error: 'Unable to connect to PostgreSQL instance.' });
    }
  });

  app.get('/api/db/databases', dbAdmin, async (req, res) => {
    try {
      const result = await listPostgresDatabases({
        host: typeof req.query?.host === 'string' ? req.query.host : undefined,
        port: req.query?.port ? Number(req.query.port) : undefined,
        user: typeof req.query?.user === 'string' ? req.query.user : undefined,
        databaseName: typeof req.query?.databaseName === 'string' ? req.query.databaseName : undefined,
      });
      res.json(result);
    } catch (error) {
      res.status(400).json({
        reachable: false,
        databases: [],
        exists: false,
        error: error instanceof Error ? error.message : 'Unable to list PostgreSQL databases.',
      });
    }
  });

  app.post('/api/db/databases', dbAdmin, async (req, res) => {
    try {
      const result = await listPostgresDatabases({
        host: typeof req.body?.host === 'string' ? req.body.host : undefined,
        port: req.body?.port ? Number(req.body.port) : undefined,
        user: typeof req.body?.user === 'string' ? req.body.user : undefined,
        password: typeof req.body?.password === 'string' ? req.body.password : undefined,
        databaseName: typeof req.body?.databaseName === 'string' ? req.body.databaseName : undefined,
      });
      res.json(result);
    } catch (error) {
      res.status(400).json({
        reachable: false,
        databases: [],
        exists: false,
        error: error instanceof Error ? error.message : 'Unable to list PostgreSQL databases.',
      });
    }
  });

  app.post('/api/db/create', dbAdmin, async (req, res) => {
    try {
      const host = typeof req.body?.host === 'string' ? req.body.host : '127.0.0.1';
      const port = Number(req.body?.port) || 5432;
      const user = typeof req.body?.user === 'string' ? req.body.user : 'postgres';
      const password = typeof req.body?.password === 'string' ? req.body.password : undefined;
      const databaseName = String(req.body?.databaseName ?? '').trim().slice(0, 64);
      if (!databaseName) {
        return res.status(400).json({ error: 'Database name is required.' });
      }
      const created = await createPostgresDatabase({ host, port, user, password, databaseName });
      const report = await runConnectAndVerifyMigrations({
        host,
        port,
        user,
        password,
        databaseName: created.databaseName,
        preferLocal: true,
        createIfMissing: true,
      });
      const databasesPayload = await listPostgresDatabases({
        host,
        port,
        user,
        password,
        databaseName: created.databaseName,
      });
      res.json({ created: created.created, report, databasesPayload });
    } catch (error) {
      logError('Create database failed:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Unable to create PostgreSQL database.',
      });
    }
  });

  app.post('/api/db/migrate', dbAdmin, async (req, res) => {
    try {
      const host = typeof req.body?.host === 'string' ? req.body.host : '127.0.0.1';
      const port = Number(req.body?.port) || 5432;
      const user = typeof req.body?.user === 'string' ? req.body.user : 'postgres';
      const password = typeof req.body?.password === 'string' ? req.body.password : undefined;
      const databaseName = String(req.body?.databaseName ?? '').trim().slice(0, 64);
      const preferLocal = req.body?.preferLocal !== false;
      const createIfMissing = req.body?.createIfMissing !== false;

      const report = await runConnectAndVerifyMigrations({
        host,
        port,
        user,
        password,
        databaseName: databaseName || 'lumina_research',
        preferLocal,
        createIfMissing,
      });
      res.json({ report });
    } catch (error) {
      logError('Database migration verification failed:', error);
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : 'PostgreSQL connection or migration check failed.',
      });
    }
  });

  app.post('/api/db/delete', dbAdmin, async (req, res) => {
    try {
      const host = typeof req.body?.host === 'string' ? req.body.host : '127.0.0.1';
      const port = Number(req.body?.port) || 5432;
      const user = typeof req.body?.user === 'string' ? req.body.user : 'postgres';
      const password = typeof req.body?.password === 'string' ? req.body.password : undefined;
      const databaseName = String(req.body?.databaseName ?? '').trim().slice(0, 64);
      if (!databaseName) {
        return res.status(400).json({ error: 'Database name is required.' });
      }
      const deleted = await deletePostgresDatabase({ host, port, user, password, databaseName });
      const databasesPayload = await listPostgresDatabases({
        host,
        port,
        user,
        password,
        databaseName,
      });
      res.json({ deleted: deleted.deleted, databaseName: deleted.databaseName, databasesPayload });
    } catch (error) {
      logError('Delete database failed:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Unable to delete PostgreSQL database.',
      });
    }
  });

  app.post('/api/db/reindex', dbAdmin, async (_req, res) => {
    try {
      const result = await reembedAllDocumentsWithFastLocal();
      res.json(result);
    } catch (error) {
      logError('Fast-local re-embedding failed:', error);
      res.status(500).json({ error: 'Unable to re-embed local corpus.' });
    }
  });

  // ------------------------------------------------------------------
  // 1-Click Save Scraped Web Page into Local PostgreSQL Knowledge Base
  // ------------------------------------------------------------------
  app.post('/api/scrape/save', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const url = typeof req.body?.url === 'string' ? req.body.url.trim().slice(0, 1200) : '';
      const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 240) : 'Scraped Web Page';
      const cleanMarkdown = typeof req.body?.cleanMarkdown === 'string' ? req.body.cleanMarkdown.trim() : '';
      const siteName = typeof req.body?.siteName === 'string' ? req.body.siteName.trim().slice(0, 120) : '';
      const messageId = Number(req.body?.messageId);

      if (cleanMarkdown.length < 20) {
        return res.status(400).json({ error: 'Scraped content is too short to store.' });
      }

      const fullContent = [
        `# ${title}`,
        url ? `Source URL: ${url}` : '',
        siteName ? `Site: ${siteName}` : '',
        '',
        cleanMarkdown,
      ]
        .filter(Boolean)
        .join('\n');

      const summary = await ingestRawDocumentText({
        title: title || 'Scraped Web Page',
        content: fullContent,
        faculty: 'Web Scrapes',
        userId: req.dbUser!.id,
      });

      if (url) {
        await db.update(papers).set({ pdfUrl: url, authors: siteName || 'Web Scrape' }).where(eq(papers.id, summary.paperId));
      }

      if (Number.isInteger(messageId) && messageId > 0) {
        const msgRows = await db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.id, messageId))
          .limit(1);
        if (msgRows[0]) {
          const meta = parsePersistedMessageMeta(msgRows[0].citationsJson);
          if (meta.scrapedPages?.length) {
            meta.scrapedPages = meta.scrapedPages.map((p) =>
              p.url === url || p.finalUrl === url ? { ...p, savedPaperId: summary.paperId } : p
            );
            await db
              .update(chatMessages)
              .set({ citationsJson: JSON.stringify(meta) })
              .where(eq(chatMessages.id, messageId));
          }
        }
      }

      res.json({ saved: true, summary });
    } catch (error) {
      logError('Save scraped page failed:', error);
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to save scraped page into PostgreSQL.',
      });
    }
  });

  // ------------------------------------------------------------------
  // Database Explorer (Keyset Pagination for 1M–2M+ Chunks, Scored Search,
  // Single-Row Update/Re-Embed/Delete, and Safe Corpus Truncate)
  // ------------------------------------------------------------------
  async function inspectCorpusTables(): Promise<{
    activeDatabase: string | null;
    hasDocument: boolean;
    hasEmbedding: boolean;
    hasPapers: boolean;
  }> {
    const [dbRes, tblRes] = await Promise.all([
      pool.query<{ db_name: string }>('SELECT current_database() AS db_name'),
      pool.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name IN ('document', 'document_embedding', 'papers')`
      ),
    ]);
    const tblSet = new Set(tblRes.rows.map((r) => String(r.table_name)));
    return {
      activeDatabase: dbRes.rows[0]?.db_name ? String(dbRes.rows[0].db_name) : null,
      hasDocument: tblSet.has('document'),
      hasEmbedding: tblSet.has('document_embedding'),
      hasPapers: tblSet.has('papers'),
    };
  }

  async function getCorpusTableStats(tables: {
    hasDocument: boolean;
    hasEmbedding: boolean;
    hasPapers: boolean;
  }) {
    if (!tables.hasDocument && !tables.hasEmbedding && !tables.hasPapers) {
      return { totalChunks: 0, totalEmbeddings: 0, totalPapers: 0, approx: false };
    }

    const approxRes = await pool.query<{ relname: string; est: string }>(
      `SELECT relname, GREATEST(reltuples, 0)::bigint::text AS est
       FROM pg_class
       WHERE relname IN ('document', 'document_embedding', 'papers')`
    );
    const estMap = new Map(approxRes.rows.map((r) => [r.relname, Number(r.est) || 0]));
    const estDocs = estMap.get('document') ?? 0;

    // Exact count when under 10k rows; O(1) pg_class estimate for larger tables
    if (estDocs < 10_000) {
      const exactRes = await pool.query<{ docs: number; embeds: number; papers: number }>(
        `SELECT
           ${tables.hasDocument ? '(SELECT count(*)::int FROM document)' : '0'} AS docs,
           ${tables.hasEmbedding ? '(SELECT count(*)::int FROM document_embedding)' : '0'} AS embeds,
           ${tables.hasPapers ? '(SELECT count(*)::int FROM papers)' : '0'} AS papers`
      );
      const row = exactRes.rows[0];
      return {
        totalChunks: row?.docs ?? 0,
        totalEmbeddings: row?.embeds ?? 0,
        totalPapers: row?.papers ?? 0,
        approx: false,
      };
    }

    return {
      totalChunks: estDocs,
      totalEmbeddings: tables.hasEmbedding ? (estMap.get('document_embedding') ?? 0) : 0,
      totalPapers: tables.hasPapers ? (estMap.get('papers') ?? 0) : 0,
      approx: true,
    };
  }

  function classifyPostgresError(error: unknown): {
    status: 'unconnected' | 'unmigrated' | 'auth_required' | 'error';
    reason: string;
  } {
    const err = error as { code?: string; message?: string; errno?: string } | null;
    const code = String(err?.code ?? '');
    const msg = String(err?.message ?? 'Unable to query PostgreSQL documents.');

    if (code === '28P01' || code === '28000' || /password authentication failed|no password supplied/i.test(msg)) {
      return {
        status: 'auth_required',
        reason: 'PostgreSQL rejected the current credentials. Enter your PostgreSQL username & password in Database Settings.',
      };
    }
    if (code === '3D000' || /database ".*" does not exist/i.test(msg)) {
      return {
        status: 'unmigrated',
        reason: `Target database "${process.env.SQL_DB_NAME || 'lumina_research'}" does not exist yet. Click One-Click Setup & Migrate to create and initialize it.`,
      };
    }
    if (code === '42P01' || code === '42703' || /relation ".*" does not exist|column .* does not exist/i.test(msg)) {
      return {
        status: 'unmigrated',
        reason: 'PostgreSQL is connected, but Lumina schema tables or columns are missing. Click One-Click Setup & Migrate to initialize them.',
      };
    }
    if (
      code === 'ECONNREFUSED' ||
      code === 'ENOTFOUND' ||
      code === 'ETIMEDOUT' ||
      code === 'ECONNRESET' ||
      code === '57P03' ||
      /ECONNREFUSED|timeout expired|connect ETIMEDOUT|Connection terminated/i.test(msg)
    ) {
      return {
        status: 'unconnected',
        reason: `Could not reach local PostgreSQL (${process.env.SQL_HOST || '127.0.0.1'}:${process.env.SQL_PORT || 5432}). Start your PostgreSQL service or verify host/port in Database Settings.`,
      };
    }
    return {
      status: 'error',
      reason: code ? `[PG ${code}] ${msg}` : msg,
    };
  }

  app.get('/api/db/documents', dbAdmin, async (req, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 50));
      const cursorRaw = req.query.cursor ? Number(req.query.cursor) : null;
      const cursor = cursorRaw && Number.isInteger(cursorRaw) && cursorRaw > 0 ? cursorRaw : null;
      const algParam = String(req.query.algorithm ?? '') as SearchAlgorithm;
      const algorithm: SearchAlgorithm = VALID_ALGORITHMS.has(algParam) ? algParam : 'hybrid';

      const tables = await inspectCorpusTables();
      if (!tables.hasDocument) {
        return res.json({
          items: [],
          nextCursor: null,
          hasMore: false,
          stats: { totalChunks: 0, totalEmbeddings: 0, totalPapers: 0, approx: false },
          mode: 'browse',
          dbStatus: 'unmigrated',
          activeDatabase: tables.activeDatabase,
          dbReason: `Connected to "${tables.activeDatabase ?? 'PostgreSQL'}", but the document schema has not been migrated yet. Click One-Click Setup & Migrate to create the required tables.`,
        });
      }

      // Skip recounting corpus stats on cursor pagination ("Load more")
      const stats = cursor ? null : await getCorpusTableStats(tables);
      const paperJoin = tables.hasPapers ? 'LEFT JOIN papers p ON p.id = d.paper_id' : '';
      const paperSelect = tables.hasPapers
        ? 'p.title AS paper_title, p.arxiv_id, p.faculty'
        : 'NULL::text AS paper_title, NULL::text AS arxiv_id, NULL::text AS faculty';
      const hasEmbSelect = tables.hasEmbedding
        ? 'EXISTS (SELECT 1 FROM document_embedding e WHERE e.doc_id = d.id) AS has_embedding'
        : 'FALSE AS has_embedding';

      // Direct primary-key lookup when user enters `#123` or `123`
      if (/^#?\d+$/.test(q)) {
        const targetId = Number(q.replace(/^#/, ''));
        const pkRes = await pool.query(
          `SELECT d.id, d.paper_id, d.content, d.raw_content, d.language, d.chunk_index, d.page_number, d.created_at,
                  ${paperSelect},
                  ${hasEmbSelect}
           FROM document d
           ${paperJoin}
           WHERE d.id = $1`,
          [targetId]
        );
        const items = pkRes.rows.map((r) => ({
          id: Number(r.id),
          paperId: r.paper_id ? Number(r.paper_id) : null,
          paperTitle: r.paper_title || `Document #${r.id}`,
          arxivId: r.arxiv_id || null,
          faculty: r.faculty || null,
          content: String(r.raw_content || r.content || ''),
          cleanedContent: String(r.content || ''),
          language: r.language || 'en',
          chunkIndex: Number(r.chunk_index ?? 0),
          pageNumber: r.page_number ? Number(r.page_number) : null,
          hasEmbedding: Boolean(r.has_embedding),
          createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
          score: null,
          cosine: null,
          rrfScore: null,
          bm25Score: null,
          ftsScore: null,
        }));
        return res.json({
          items,
          nextCursor: null,
          hasMore: false,
          stats,
          mode: 'id',
          dbStatus: 'ready',
          activeDatabase: tables.activeDatabase,
        });
      }

      // Text search mode: return live Cosine / RRF / BM25 / FTS scores
      if (q.length > 0) {
        // Fall back to lexical BM25 if pgvector/document_embedding table is not installed yet
        const effectiveAlgorithm: SearchAlgorithm =
          !tables.hasEmbedding && (algorithm === 'hybrid' || algorithm === 'semantic' || algorithm === 'rrf')
            ? 'bm25'
            : algorithm;

        const searchResp = await executeHybridSearch({
          query: q,
          algorithm: effectiveAlgorithm,
          topK: limit,
          alpha: 0.5,
          logQuery: false,
        });

        const docIds = searchResp.results.map((r) => r.docId);
        let metaMap = new Map<number, { createdAt: string | null; language: string; faculty: string | null; hasEmbedding: boolean; cleanedContent: string }>();
        if (docIds.length > 0) {
          const metaRes = await pool.query(
            `SELECT d.id, d.content, d.language, d.created_at,
                    ${tables.hasPapers ? 'p.faculty' : 'NULL::text AS faculty'},
                    ${hasEmbSelect}
             FROM document d
             ${paperJoin}
             WHERE d.id = ANY($1::int[])`,
            [docIds]
          );
          metaMap = new Map(
            metaRes.rows.map((r) => [
              Number(r.id),
              {
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
                language: r.language || 'en',
                faculty: r.faculty || null,
                hasEmbedding: Boolean(r.has_embedding),
                cleanedContent: String(r.content || ''),
              },
            ])
          );
        }

        const items = searchResp.results.map((r) => {
          const meta = metaMap.get(r.docId);
          return {
            id: r.docId,
            paperId: r.paperId,
            paperTitle: r.paperTitle || `Document #${r.docId}`,
            arxivId: r.arxivId,
            faculty: meta?.faculty ?? null,
            content: r.rawContent,
            cleanedContent: meta?.cleanedContent ?? r.content,
            language: meta?.language ?? 'en',
            chunkIndex: r.chunkIndex,
            pageNumber: r.pageNumber,
            hasEmbedding: meta?.hasEmbedding ?? tables.hasEmbedding,
            createdAt: meta?.createdAt ?? null,
            score: r.score,
            cosine: r.vectorSimilarity,
            rrfScore: r.rrfScore,
            bm25Score: r.bm25Score ?? 0,
            ftsScore: r.ftsScore ?? 0,
          };
        });

        return res.json({
          items,
          nextCursor: null,
          hasMore: false,
          stats,
          latencyMs: searchResp.stats.latencyMs,
          mode: 'search',
          dbStatus: 'ready',
          activeDatabase: tables.activeDatabase,
        });
      }

      // Browse mode: O(log N) keyset pagination using primary key index (handles 2M+ rows)
      const browseRes = await pool.query(
        `SELECT d.id, d.paper_id, d.content, d.raw_content, d.language, d.chunk_index, d.page_number, d.created_at,
                ${paperSelect}
         FROM document d
         ${paperJoin}
         WHERE ($1::int IS NULL OR d.id < $1::int)
         ORDER BY d.id DESC
         LIMIT $2`,
        [cursor, limit + 1]
      );

      const hasMore = browseRes.rows.length > limit;
      const pageRows = hasMore ? browseRes.rows.slice(0, limit) : browseRes.rows;
      const nextCursor = hasMore ? Number(pageRows[pageRows.length - 1].id) : null;

      // Single batched embedding existence check instead of per-row correlated EXISTS
      const pageIds = pageRows.map((r) => Number(r.id));
      let embeddedIdSet = new Set<number>();
      if (tables.hasEmbedding && pageIds.length > 0) {
        const embCheckRes = await pool.query<{ doc_id: number }>(
          `SELECT DISTINCT doc_id FROM document_embedding WHERE doc_id = ANY($1::int[])`,
          [pageIds]
        );
        embeddedIdSet = new Set(embCheckRes.rows.map((r) => Number(r.doc_id)));
      }

      const items = pageRows.map((r) => {
        const id = Number(r.id);
        return {
          id,
          paperId: r.paper_id ? Number(r.paper_id) : null,
          paperTitle: r.paper_title || `Document #${id}`,
          arxivId: r.arxiv_id || null,
          faculty: r.faculty || null,
          content: String(r.raw_content || r.content || ''),
          cleanedContent: String(r.content || ''),
          language: r.language || 'en',
          chunkIndex: Number(r.chunk_index ?? 0),
          pageNumber: r.page_number ? Number(r.page_number) : null,
          hasEmbedding: embeddedIdSet.has(id),
          createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
          score: null,
          cosine: null,
          rrfScore: null,
          bm25Score: null,
          ftsScore: null,
        };
      });

      res.json({
        items,
        nextCursor,
        hasMore,
        stats,
        mode: 'browse',
        dbStatus: 'ready',
        activeDatabase: tables.activeDatabase,
      });
    } catch (error) {
      logError('Fetch DB documents failed:', error);
      const diagnosed = classifyPostgresError(error);
      if (diagnosed.status !== 'error') {
        return res.json({
          items: [],
          nextCursor: null,
          hasMore: false,
          stats: { totalChunks: 0, totalEmbeddings: 0, totalPapers: 0, approx: false },
          mode: 'browse',
          dbStatus: diagnosed.status,
          activeDatabase: null,
          dbReason: diagnosed.reason,
        });
      }
      res.status(503).json({
        error: diagnosed.reason,
      });
    }
  });

  app.patch('/api/db/documents/:id', dbAdmin, async (req, res) => {
    try {
      const docId = Number(req.params.id);
      if (!Number.isInteger(docId) || docId <= 0) {
        return res.status(400).json({ error: 'Invalid document ID.' });
      }
      const rawContent = String(req.body?.content ?? '').trim();
      if (!rawContent) {
        return res.status(400).json({ error: 'Document content cannot be empty.' });
      }

      const cleaned = cleanText(rawContent);
      const vec = computeFastLocalEmbedding384(cleaned);

      const updated = await pool.query(
        `UPDATE document
         SET raw_content = $1,
             content = $2,
             content_tsvector = to_tsvector('english', $2)
         WHERE id = $3
         RETURNING id, created_at`,
        [rawContent, cleaned, docId]
      );
      if (updated.rowCount === 0) {
        return res.status(404).json({ error: `Document #${docId} not found.` });
      }

      // Immediately refresh 384-d vector embedding if document_embedding (pgvector) is installed
      const tables = await inspectCorpusTables();
      let hasEmbedding = false;
      if (tables.hasEmbedding) {
        const vecLiteral = formatPgVector(vec);
        const existingEmb = await pool.query(`SELECT id FROM document_embedding WHERE doc_id = $1 LIMIT 1`, [docId]);
        if (existingEmb.rowCount && existingEmb.rowCount > 0) {
          await pool.query(`UPDATE document_embedding SET embedding = $1::vector WHERE doc_id = $2`, [vecLiteral, docId]);
        } else {
          await pool.query(`INSERT INTO document_embedding (doc_id, embedding) VALUES ($1, $2::vector)`, [docId, vecLiteral]);
        }
        hasEmbedding = true;
      }
      bm25Engine.markDirty();

      res.json({
        updated: true,
        id: docId,
        content: rawContent,
        cleanedContent: cleaned,
        hasEmbedding,
      });
    } catch (error) {
      logError('Update document failed:', error);
      res.status(500).json({ error: classifyPostgresError(error).reason });
    }
  });

  app.post('/api/db/documents/:id/reembed', dbAdmin, async (req, res) => {
    try {
      const docId = Number(req.params.id);
      if (!Number.isInteger(docId) || docId <= 0) {
        return res.status(400).json({ error: 'Invalid document ID.' });
      }
      const found = await pool.query<{ content: string; raw_content: string | null }>(
        `SELECT content, raw_content FROM document WHERE id = $1 LIMIT 1`,
        [docId]
      );
      const row = found.rows[0];
      if (!row) {
        return res.status(404).json({ error: `Document #${docId} not found.` });
      }

      const cleaned = cleanText(row.raw_content || row.content);
      await pool.query(
        `UPDATE document SET content = $1, content_tsvector = to_tsvector('english', $1) WHERE id = $2`,
        [cleaned, docId]
      );

      const tables = await inspectCorpusTables();
      let hasEmbedding = false;
      if (tables.hasEmbedding) {
        const vec = computeFastLocalEmbedding384(cleaned);
        const vecLiteral = formatPgVector(vec);
        const existingEmb = await pool.query(`SELECT id FROM document_embedding WHERE doc_id = $1 LIMIT 1`, [docId]);
        if (existingEmb.rowCount && existingEmb.rowCount > 0) {
          await pool.query(`UPDATE document_embedding SET embedding = $1::vector WHERE doc_id = $2`, [vecLiteral, docId]);
        } else {
          await pool.query(`INSERT INTO document_embedding (doc_id, embedding) VALUES ($1, $2::vector)`, [docId, vecLiteral]);
        }
        hasEmbedding = true;
      }
      bm25Engine.markDirty();

      res.json({ reembedded: true, id: docId, hasEmbedding });
    } catch (error) {
      logError('Single chunk re-embed failed:', error);
      res.status(500).json({ error: classifyPostgresError(error).reason });
    }
  });

  app.delete('/api/db/documents/:id', dbAdmin, async (req, res) => {
    try {
      const docId = Number(req.params.id);
      if (!Number.isInteger(docId) || docId <= 0) {
        return res.status(400).json({ error: 'Invalid document ID.' });
      }
      const deleted = await pool.query<{ paper_id: number | null }>(
        `DELETE FROM document WHERE id = $1 RETURNING paper_id`,
        [docId]
      );
      if (deleted.rowCount === 0) {
        return res.status(404).json({ error: `Document #${docId} not found.` });
      }
      const paperId = deleted.rows[0]?.paper_id;
      if (paperId) {
        await pool
          .query(`UPDATE papers SET chunk_count = GREATEST(chunk_count - 1, 0) WHERE id = $1`, [paperId])
          .catch(() => {});
      }
      bm25Engine.markDirty();
      res.json({ deleted: true, id: docId });
    } catch (error) {
      logError('Delete document chunk failed:', error);
      res.status(500).json({ error: classifyPostgresError(error).reason });
    }
  });

  app.post('/api/db/truncate', dbAdmin, async (_req, res) => {
    try {
      // Truncate only existing corpus data tables — preserves users, provider configs, and chat threads
      const tblRes = await pool.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name IN ('document_embedding', 'document', 'papers', 'search_logs')`
      );
      const existingTables = tblRes.rows
        .map((r) => String(r.table_name))
        .filter((t) => ['document_embedding', 'document', 'papers', 'search_logs'].includes(t));

      if (existingTables.length > 0) {
        await pool.query(`TRUNCATE TABLE ${existingTables.join(', ')} RESTART IDENTITY CASCADE`);
      }
      bm25Engine.markDirty();
      res.json({
        truncated: true,
        preserved: ['users', 'user_provider_configs', 'chat_sessions', 'chat_messages'],
      });
    } catch (error) {
      logError('Truncate corpus tables failed:', error);
      res.status(500).json({ error: classifyPostgresError(error).reason });
    }
  });

  // ------------------------------------------------------------------
  // Frontend SPA Middleware (Vite dev middleware in dev, dist/ in prod)
  // ------------------------------------------------------------------
  const apiOnly = process.env.LUMINA_API_ONLY === '1';
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distDir, 'index.html');
  if (!apiOnly) {
    if (process.env.NODE_ENV === 'production' && fs.existsSync(distIndex)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(distIndex);
      });
    } else if (process.env.NODE_ENV !== 'production') {
      // Initialize Vite middleware in the background so Express binds PORT
      // immediately and passes container readiness checks without cold-start timeouts.
      const viteReady = (async () => {
        try {
          const vitePkg = 'vite';
          const { createServer: createViteServer } = await import(vitePkg);
          const vite = await createViteServer({
            server: { middlewareMode: true, hmr: false, ws: false },
            appType: 'spa',
          });
          return vite.middlewares;
        } catch (err) {
          logError('Vite dev middleware unavailable; continuing in API-only mode:', err);
          return null;
        }
      })();

      app.use((req, res, next) => {
        viteReady
          .then((middlewares) => {
            if (middlewares) {
              middlewares(req, res, next);
            } else {
              next();
            }
          })
          .catch(next);
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`lumina-chatbot server running on http://${HOST}:${PORT}`);
    // Defer self-knowledge brain indexing until after the server is accepting requests
    setTimeout(() => {
      initLuminaBrainInBackground();
    }, 1500);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
