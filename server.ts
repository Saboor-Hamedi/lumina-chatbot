import dotenv from 'dotenv';

import { spawn } from 'child_process';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db, isDatabaseAvailable, pool } from './src/db/index.ts';
import { memoryStore } from './src/db/memoryStore.ts';
import { chatMessages, chatSessions, papers, searchLogs } from './src/db/schema.ts';
import { dbAdmin, optionalAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  clearUserMemory,
  getUserMemory,
  initLuminaBrainInBackground,
  luminaAgent,
} from './src/lumina-agent/index.ts';
import {
  getAppSettings,
  hydrateEnvFromAppSettings,
  saveProviderApiKey,
  updateAppSettings,
  type CloudProviderKeyId,
} from './src/services/appSettingsStore.ts';
import { computeFastLocalEmbedding384, formatPgVector } from './src/services/embeddings.ts';
import { cleanText } from './src/services/textPipeline.ts';
import {
  ARXIV_FACULTIES,
  fetchAndCacheArxivPdf,
  ingestArxivPaper,
  ingestRawDocumentText,
  sanitizeArxivId,
  searchArxivPapers,
  seedStarterCorpusIfEmpty,
} from './src/services/arxivService.ts';
import { bm25Engine } from './src/services/bm25Engine.ts';
import {
  compareAllSearchAlgorithms,
  executeHybridSearch,
  reembedAllDocumentsWithFastLocal,
} from './src/services/hybridSearch.ts';
import { runConnectAndVerifyMigrations } from './src/services/migrationRunner.ts';
import type {
  AIProviderId,
  AlgorithmAccuracySummary,
  ChatCitation,
  JudgeMode,
  JudgeVerdict,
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

const PORT = Number(process.env.PORT) || 3000;

/**
 * Route errors stay off the console by default: a fresh install has no
 * database yet, and that normal first-run state must not spam the log.
 * Set LUMINA_DEBUG=1 to see full request error stacks while developing.
 */
const logError = (...args: unknown[]) => {
  if (process.env.LUMINA_DEBUG === '1') console.error(...args);
};
const VALID_ALGORITHMS = new Set<SearchAlgorithm>(['hybrid', 'semantic', 'bm25', 'keyword', 'rrf']);
const VALID_PROVIDERS = new Set<AIProviderId>(['gemini', 'openrouter', 'deepseek', 'anthropic', 'local']);

interface PersistedMessageMeta {
  citations: ChatCitation[];
  accuracySummary?: AlgorithmAccuracySummary | null;
  judgeVerdict?: JudgeVerdict | null;
}

function parsePersistedMessageMeta(raw: string | null): PersistedMessageMeta {
  if (!raw) return { citations: [], accuracySummary: null, judgeVerdict: null };
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return { citations: parsed as ChatCitation[], accuracySummary: null, judgeVerdict: null };
    }
    return {
      citations: Array.isArray(parsed?.citations) ? (parsed.citations as ChatCitation[]) : [],
      accuracySummary: (parsed?.accuracySummary as AlgorithmAccuracySummary | null) ?? null,
      judgeVerdict: (parsed?.judgeVerdict as JudgeVerdict | null) ?? null,
    };
  } catch {
    return { citations: [], accuracySummary: null, judgeVerdict: null };
  }
}

async function startServer() {
  // Hydrate encrypted API keys from app-data settings.json into process.env on startup
  hydrateEnvFromAppSettings();
  // Silently index & embed Lumina's self-knowledge brain into %APPDATA%/ai.lumina.chatbot/brain/
  initLuminaBrainInBackground();
  const app = express();
  app.use(express.json({ limit: '10mb' }));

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
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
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
  // Bootstrap & Workspace Context
  // ------------------------------------------------------------------
  app.get('/api/bootstrap', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.dbUser!.id;

      let serializedSessions: Record<string, unknown>[];
      let papersCount = 0;
      let chunksCount = 0;

      if (!(await isDatabaseAvailable())) {
        const memSessions = memoryStore.listSessions(userId, '', 200);
        serializedSessions = memSessions.map((s) => ({
          ...s,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        }));
        papersCount = memoryStore.papers.length;
        chunksCount = memoryStore.documents.length;
      } else {
        const [sessions, paperCountRes, docCountRes] = await Promise.all([
          db
            .select()
            .from(chatSessions)
            .where(eq(chatSessions.userId, userId))
            .orderBy(desc(chatSessions.pinned), desc(chatSessions.updatedAt))
            .limit(200),
          db.select({ count: sql<number>`count(*)::int` }).from(papers),
          db.select({ count: sql<number>`count(*)::int` }).from(sql`document`),
        ]);
        serializedSessions = sessions.map((s) => ({
          ...s,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        }));
        papersCount = paperCountRes[0]?.count ?? 0;
        chunksCount = docCountRes[0]?.count ?? 0;
      }

      res.json({
        user: {
          id: req.dbUser!.id,
          uid: req.dbUser!.uid,
          email: req.dbUser!.email,
          displayName: req.dbUser!.displayName,
          photoUrl: req.dbUser!.photoUrl,
          isAuthenticated: Boolean(req.user),
        },
        providers: luminaAgent.getProviderCatalog(),
        localModels: luminaAgent.getLocalModels(),
        localConfig: luminaAgent.getLocalEngineConfig(),
        downloads: luminaAgent.getDownloadJobs(),
        faculties: ARXIV_FACULTIES,
        sessions: serializedSessions,
        corpusStats: {
          papers: papersCount,
          chunks: chunksCount,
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
  app.get('/api/sessions', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.dbUser!.id;
      const q = String(req.query.q ?? '').trim();
      const limit = Math.min(500, Math.max(10, Number(req.query.limit) || 200));

      if (!(await isDatabaseAvailable())) {
        const rows = memoryStore.listSessions(userId, q, limit);
        return res.json({
          sessions: rows.map((s) => ({
            ...s,
            createdAt: s.createdAt.toISOString(),
            updatedAt: s.updatedAt.toISOString(),
          })),
        });
      }

      const whereClause = q
        ? and(eq(chatSessions.userId, userId), ilike(chatSessions.title, `%${q}%`))
        : eq(chatSessions.userId, userId);

      const rows = await db
        .select()
        .from(chatSessions)
        .where(whereClause)
        .orderBy(desc(chatSessions.pinned), desc(chatSessions.updatedAt))
        .limit(limit);

      res.json({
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

      if (!(await isDatabaseAvailable())) {
        const s = memoryStore.createSession({ userId, title, provider, model, searchAlgorithm, alpha });
        return res.status(201).json({
          session: {
            ...s,
            createdAt: s.createdAt.toISOString(),
            updatedAt: s.updatedAt.toISOString(),
          },
        });
      }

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

      if (!(await isDatabaseAvailable())) {
        const s = memoryStore.updateSession(sessionId, req.dbUser!.id, updates);
        if (!s) return res.status(404).json({ error: 'Session not found.' });
        return res.json({
          session: {
            ...s,
            createdAt: s.createdAt.toISOString(),
            updatedAt: s.updatedAt.toISOString(),
          },
        });
      }

      const updated = await db
        .update(chatSessions)
        .set(updates)
        .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, req.dbUser!.id)))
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

      if (!(await isDatabaseAvailable())) {
        memoryStore.deleteSession(sessionId, req.dbUser!.id);
        return res.json({ deleted: true });
      }

      await db
        .delete(chatSessions)
        .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, req.dbUser!.id)));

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

      let rows;
      if (!(await isDatabaseAvailable())) {
        const owned = memoryStore.getSession(sessionId, req.dbUser!.id);
        if (!owned) return res.status(404).json({ error: 'Session not found.' });
        rows = memoryStore.listMessages(sessionId);
      } else {
        const owned = await db
          .select({ id: chatSessions.id })
          .from(chatSessions)
          .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, req.dbUser!.id)))
          .limit(1);

        if (!owned[0]) {
          return res.status(404).json({ error: 'Session not found.' });
        }

        rows = await db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.sessionId, sessionId))
          .orderBy(asc(chatMessages.createdAt));
      }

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
            createdAt: m.createdAt.toISOString(),
          };
        }),
      });
    } catch (error) {
      logError('Fetch messages failed:', error);
      res.status(500).json({ error: 'Unable to load conversation messages.' });
    }
  });

  // ------------------------------------------------------------------
  // AISourceOfTruth Unified Streaming Chat Endpoint (SSE)
  // ------------------------------------------------------------------
  app.post('/api/chat/stream', optionalAuth, async (req: AuthRequest, res) => {
    const userId = req.dbUser!.id;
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

    let sessionId = Number(req.body?.sessionId);

    try {
      const useDb = await isDatabaseAvailable();

      if (!Number.isInteger(sessionId) || sessionId <= 0) {
        const autoTitle = prompt.length > 56 ? `${prompt.slice(0, 56).trim()}…` : prompt;
        if (!useDb) {
          sessionId = memoryStore.createSession({
            userId,
            title: autoTitle,
            provider,
            model,
            searchAlgorithm,
            alpha,
          }).id;
        } else {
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
        }
      } else {
        if (!useDb) {
          const owned = memoryStore.getSession(sessionId, userId);
          if (!owned) return res.status(404).json({ error: 'Session not found.' });
          if (owned.messageCount === 0 && owned.title === 'New Research Thread') {
            const autoTitle = prompt.length > 56 ? `${prompt.slice(0, 56).trim()}…` : prompt;
            memoryStore.updateSession(sessionId, userId, {
              title: autoTitle,
              provider,
              model,
              searchAlgorithm,
              alpha,
            });
          }
        } else {
          const owned = await db
            .select()
            .from(chatSessions)
            .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)))
            .limit(1);
          if (!owned[0]) {
            return res.status(404).json({ error: 'Session not found.' });
          }
          if (owned[0].messageCount === 0 && owned[0].title === 'New Research Thread') {
            const autoTitle = prompt.length > 56 ? `${prompt.slice(0, 56).trim()}…` : prompt;
            await db
              .update(chatSessions)
              .set({ title: autoTitle, provider, model, searchAlgorithm, alpha, updatedAt: new Date() })
              .where(eq(chatSessions.id, sessionId));
          }
        }
      }

      // Persist user message
      const userTokens = luminaAgent.estimateTokens(prompt);
      let historyRows: { role: string; content: string }[];
      if (!useDb) {
        memoryStore.addMessage({
          sessionId,
          role: 'user',
          content: prompt,
          provider,
          model,
          searchAlgorithm,
          tokenCount: userTokens,
        });
        historyRows = memoryStore.listMessages(sessionId).slice(-8);
      } else {
        await db.insert(chatMessages).values({
          sessionId,
          role: 'user',
          content: prompt,
          provider,
          model,
          searchAlgorithm,
          tokenCount: userTokens,
        });

        // Load recent conversation history (capped to last 8 turns to keep token usage lean)
        const dbHistory = await db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.sessionId, sessionId))
          .orderBy(desc(chatMessages.createdAt))
          .limit(8);
        dbHistory.reverse();
        historyRows = dbHistory;
      }

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const writeEvent = (payload: Record<string, unknown>) => {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      };

      writeEvent({ type: 'session', sessionId });

      const result = await luminaAgent.streamChat(
        {
          provider,
          model,
          messages: historyRows.map((m) => ({
            role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
            content: m.content,
          })),
          searchAlgorithm,
          alpha,
          useRag,
          topK,
          judgeMode,
          userId,
          localBaseUrl,
        },
        (evt) => writeEvent(evt as unknown as Record<string, unknown>)
      );

      // Persist assistant response with citations, 4-algorithm accuracy winner, and judge verdict
      const persistedMeta: PersistedMessageMeta = {
        citations: result.citations,
        accuracySummary: result.accuracySummary,
        judgeVerdict: result.judgeVerdict,
      };
      if (!useDb) {
        memoryStore.addMessage({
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
        memoryStore.updateSession(sessionId, userId, {
          messageCount: historyRows.length + 1,
          provider,
          model,
          searchAlgorithm,
          alpha,
        });
      } else {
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
            messageCount: historyRows.length + 1,
            provider,
            model,
            searchAlgorithm,
            alpha,
            updatedAt: new Date(),
          })
          .where(eq(chatSessions.id, sessionId));
      }

      res.end();
    } catch (error) {
      logError('Streaming chat failed:', error);
      if (!res.headersSent) {
        const msg = error instanceof Error ? error.message : 'Unable to stream response.';
        res.status(500).json({ error: msg });
      } else {
        res.end();
      }
    }
  });

  // ------------------------------------------------------------------
  // Hybrid Search Engine (4 Algorithms + RRF + Thesis Comparison)
  // ------------------------------------------------------------------
  app.post('/api/search', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      const algorithm: SearchAlgorithm = VALID_ALGORITHMS.has(req.body?.algorithm)
        ? req.body.algorithm
        : 'hybrid';
      const topK = Math.min(100, Math.max(1, Number(req.body?.topK) || 12));
      const alpha = Math.min(1, Math.max(0, Number(req.body?.alpha ?? 0.5)));

      const payload = await executeHybridSearch({
        query,
        algorithm,
        topK,
        alpha,
        userId: req.dbUser!.id,
      });

      res.json(payload);
    } catch (error) {
      logError('Hybrid search failed:', error);
      res.status(500).json({ error: 'Search query failed. Verify PostgreSQL pgvector status in Settings.' });
    }
  });

  app.post('/api/search/compare', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      if (!query) {
        return res.status(400).json({ error: 'Query cannot be empty.' });
      }
      const topK = Math.min(25, Math.max(3, Number(req.body?.topK) || 8));
      const alpha = Math.min(1, Math.max(0, Number(req.body?.alpha ?? 0.5)));

      const report = await compareAllSearchAlgorithms(query, topK, alpha, req.dbUser!.id);
      res.json(report);
    } catch (error) {
      logError('Algorithm comparison failed:', error);
      res.status(500).json({ error: 'Unable to compare search algorithms.' });
    }
  });

  app.get('/api/search/logs', optionalAuth, async (req: AuthRequest, res) => {
    try {
      if (!(await isDatabaseAvailable())) {
        return res.json({
          logs: memoryStore.searchLogs.slice(0, 40).map((l) => ({
            ...l,
            createdAt: l.createdAt.toISOString(),
          })),
        });
      }
      const rows = await db
        .select()
        .from(searchLogs)
        .orderBy(desc(searchLogs.createdAt))
        .limit(40);

      res.json({
        logs: rows.map((l) => ({
          ...l,
          createdAt: l.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      logError('Fetch search logs failed:', error);
      res.status(500).json({ error: 'Unable to load search logs.' });
    }
  });

  // ------------------------------------------------------------------
  // arXiv Search, Cached Native PDF Viewer & Offline Ingestion Pipeline
  // ------------------------------------------------------------------
  app.get('/api/arxiv/search', async (req, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const faculty = String(req.query.faculty ?? 'all');
      const maxResults = Math.min(25, Math.max(1, Number(req.query.limit) || 12));

      const results = await searchArxivPapers(q, faculty, maxResults);
      res.json({ papers: results, faculties: ARXIV_FACULTIES });
    } catch (error) {
      logError('arXiv search failed:', error);
      res.status(502).json({
        error:
          error instanceof Error
            ? `arXiv search failed: ${error.message}`
            : 'Unable to reach arXiv API right now. You can still browse and query your offline library.',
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

  app.get('/api/papers', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const rows = !(await isDatabaseAvailable())
        ? memoryStore.papers
            .filter((p) => {
              if (!q) return true;
              const ql = q.toLowerCase();
              return p.title.toLowerCase().includes(ql) || p.abstract.toLowerCase().includes(ql);
            })
            .sort((a, b) => b.ingestedAt.getTime() - a.ingestedAt.getTime())
        : q
          ? await db
              .select()
              .from(papers)
              .where(or(ilike(papers.title, `%${q}%`), ilike(papers.abstract, `%${q}%`)))
              .orderBy(desc(papers.ingestedAt))
          : await db.select().from(papers).orderBy(desc(papers.ingestedAt));

      res.json({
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
      res.status(500).json({ error: 'Unable to load ingested papers.' });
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

  app.delete('/api/papers/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const paperId = Number(req.params.id);
      if (!Number.isInteger(paperId) || paperId <= 0) {
        return res.status(400).json({ error: 'Invalid paper ID.' });
      }
      if (!(await isDatabaseAvailable())) {
        memoryStore.deletePaper(paperId);
      } else {
        await db.delete(papers).where(eq(papers.id, paperId));
      }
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

      if (!(await isDatabaseAvailable())) {
        const found = memoryStore.findMessage(msgId);
        if (!found) return res.status(404).json({ error: 'Message not found.' });
        const ownedSession = memoryStore.getSession(found.sessionId, req.dbUser!.id);
        if (!ownedSession) return res.status(403).json({ error: 'Not authorized to judge this message.' });
        const meta = parsePersistedMessageMeta(found.citationsJson);
        meta.judgeVerdict = verdict;
        found.citationsJson = JSON.stringify(meta);
        return res.json({ saved: true, verdict });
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
        .where(and(eq(chatSessions.id, found[0].sessionId), eq(chatSessions.userId, req.dbUser!.id)))
        .limit(1);
      if (!ownedSession[0]) {
        return res.status(403).json({ error: 'Not authorized to judge this message.' });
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
    if (!/^https:\/\/(openrouter\.ai|arxiv\.org|github\.com)\//i.test(rawUrl)) {
      return res.status(400).json({ error: 'Only trusted HTTPS URLs can be opened.' });
    }
    try {
      let child;
      if (process.platform === 'win32') {
        // Use rundll32 directly (no cmd.exe shell) so `&` query params in OAuth PKCE URLs are never truncated
        child = spawn('rundll32', ['url.dll,FileProtocolHandler', rawUrl], {
          detached: true,
          stdio: 'ignore',
        });
      } else if (process.platform === 'darwin') {
        child = spawn('open', [rawUrl], { detached: true, stdio: 'ignore' });
      } else {
        child = spawn('xdg-open', [rawUrl], { detached: true, stdio: 'ignore' });
      }
      child.on('error', () => {});
      child.unref();
      res.json({ opened: true });
    } catch (error) {
      logError('Failed to open external browser:', error);
      res.status(500).json({ error: 'Unable to open system browser.' });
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
    if (!['gemini', 'deepseek', 'anthropic', 'openrouter'].includes(provider)) {
      return res.status(400).json({ error: 'Unsupported provider. Use gemini, deepseek, anthropic, or openrouter.' });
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

  // ------------------------------------------------------------------
  // OpenRouter One-Click OAuth PKCE + Live Free Models Loader
  // ------------------------------------------------------------------
  let pendingOpenRouterPkce: { verifier: string; createdAt: number } | null = null;

  app.get('/api/providers/openrouter/auth-url', (req, res) => {
    const verifier = crypto.randomBytes(48).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    pendingOpenRouterPkce = { verifier, createdAt: Date.now() };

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

    const pkce = pendingOpenRouterPkce;
    pendingOpenRouterPkce = null;

    try {
      const bodyPayload: Record<string, string> = { code };
      if (pkce && Date.now() - pkce.createdAt < 15 * 60 * 1000) {
        bodyPayload.code_verifier = pkce.verifier;
        bodyPayload.code_challenge_method = 'S256';
      }

      const exchangeRes = await fetch('https://openrouter.ai/api/v1/auth/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
        signal: AbortSignal.timeout(15000),
      });

      if (!exchangeRes.ok) {
        const errText = await exchangeRes.text();
        throw new Error(`OpenRouter key exchange failed (${exchangeRes.status}): ${errText.slice(0, 180)}`);
      }

      const data = (await exchangeRes.json()) as { key?: string };
      if (!data.key) {
        throw new Error('OpenRouter did not return an API key.');
      }

      saveProviderApiKey('openrouter', data.key);

      // Immediately refresh live free models catalog in the background
      await luminaAgent.fetchOpenRouterFreeModels().catch(() => {});

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(`<!doctype html>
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
</html>`);
    } catch (error) {
      logError('OpenRouter OAuth callback failed:', error);
      const msg = error instanceof Error ? error.message : 'Authorization failed.';
      res.status(502).send(
        `<html><body style="font-family:system-ui,sans-serif;padding:32px;background:#0f121a;color:#eceff4"><h3>OpenRouter Connection Failed</h3><p style="color:#f87171">${msg}</p></body></html>`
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
      const report = await runConnectAndVerifyMigrations();
      res.json({ report });
    } catch (error) {
      logError('Database verification failed:', error);
      res.status(503).json({ error: 'Unable to connect to PostgreSQL instance.' });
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

      const report = await runConnectAndVerifyMigrations({
        host,
        port,
        user,
        password,
        databaseName: databaseName || 'lumina_research',
        preferLocal,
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
  // Database Explorer (Keyset Pagination for 1M–2M+ Chunks, Scored Search,
  // Single-Row Update/Re-Embed/Delete, and Safe Corpus Truncate)
  // ------------------------------------------------------------------
  async function getCorpusTableStats() {
    if (!(await isDatabaseAvailable())) {
      return {
        totalChunks: memoryStore.documents.length,
        totalEmbeddings: memoryStore.embeddings.size,
        totalPapers: memoryStore.papers.length,
        approx: false,
      };
    }

    const approxRes = await pool.query<{ relname: string; est: string }>(
      `SELECT relname, GREATEST(reltuples, 0)::bigint::text AS est
       FROM pg_class
       WHERE relname IN ('document', 'document_embedding', 'papers')`
    );
    const estMap = new Map(approxRes.rows.map((r) => [r.relname, Number(r.est) || 0]));
    const estDocs = estMap.get('document') ?? 0;

    // Exact count when under 50k rows; O(1) pg_class estimate for million-row tables
    if (estDocs < 50_000) {
      const exactRes = await pool.query<{ docs: number; embeds: number; papers: number }>(
        `SELECT
           (SELECT count(*)::int FROM document) AS docs,
           (SELECT count(*)::int FROM document_embedding) AS embeds,
           (SELECT count(*)::int FROM papers) AS papers`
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
      totalEmbeddings: estMap.get('document_embedding') ?? 0,
      totalPapers: estMap.get('papers') ?? 0,
      approx: true,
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

      const useDb = await isDatabaseAvailable();
      const stats = await getCorpusTableStats();

      // Direct primary-key lookup when user enters `#123` or `123`
      if (/^#?\d+$/.test(q)) {
        const targetId = Number(q.replace(/^#/, ''));
        if (!useDb) {
          const paperMap = new Map(memoryStore.papers.map((p) => [p.id, p]));
          const d = memoryStore.documents.find((doc) => doc.id === targetId);
          const items = d
            ? [
                {
                  id: d.id,
                  paperId: d.paperId,
                  paperTitle: (d.paperId ? paperMap.get(d.paperId)?.title : null) || `Document #${d.id}`,
                  arxivId: (d.paperId ? paperMap.get(d.paperId)?.arxivId : null) || null,
                  faculty: (d.paperId ? paperMap.get(d.paperId)?.faculty : null) || null,
                  content: d.rawContent || d.content,
                  cleanedContent: d.content,
                  language: d.language || 'en',
                  chunkIndex: d.chunkIndex,
                  pageNumber: d.pageNumber,
                  hasEmbedding: memoryStore.embeddings.has(d.id),
                  createdAt: d.createdAt.toISOString(),
                  score: null,
                  cosine: null,
                  rrfScore: null,
                  bm25Score: null,
                  ftsScore: null,
                },
              ]
            : [];
          return res.json({ items, nextCursor: null, hasMore: false, stats, mode: 'id' });
        }

        const pkRes = await pool.query(
          `SELECT d.id, d.paper_id, d.content, d.raw_content, d.language, d.chunk_index, d.page_number, d.created_at,
                  p.title AS paper_title, p.arxiv_id, p.faculty,
                  EXISTS (SELECT 1 FROM document_embedding e WHERE e.doc_id = d.id) AS has_embedding
           FROM document d
           LEFT JOIN papers p ON p.id = d.paper_id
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
        return res.json({ items, nextCursor: null, hasMore: false, stats, mode: 'id' });
      }

      // Text search mode: return live Cosine / RRF / BM25 / FTS scores
      if (q.length > 0) {
        const searchResp = await executeHybridSearch({
          query: q,
          algorithm,
          topK: limit,
          alpha: 0.5,
          logQuery: false,
        });

        const docIds = searchResp.results.map((r) => r.docId);
        let metaMap = new Map<number, { createdAt: string | null; language: string; faculty: string | null; hasEmbedding: boolean; cleanedContent: string }>();
        if (docIds.length > 0) {
          if (!useDb) {
            const paperMap = new Map(memoryStore.papers.map((p) => [p.id, p]));
            const idSet = new Set(docIds);
            for (const d of memoryStore.documents) {
              if (!idSet.has(d.id)) continue;
              metaMap.set(d.id, {
                createdAt: d.createdAt.toISOString(),
                language: d.language || 'en',
                faculty: (d.paperId ? paperMap.get(d.paperId)?.faculty : null) || null,
                hasEmbedding: memoryStore.embeddings.has(d.id),
                cleanedContent: d.content,
              });
            }
          } else {
            const metaRes = await pool.query(
              `SELECT d.id, d.content, d.language, d.created_at, p.faculty,
                      EXISTS (SELECT 1 FROM document_embedding e WHERE e.doc_id = d.id) AS has_embedding
               FROM document d
               LEFT JOIN papers p ON p.id = d.paper_id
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
            hasEmbedding: meta?.hasEmbedding ?? true,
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
        });
      }

      if (!useDb) {
        const paperMap = new Map(memoryStore.papers.map((p) => [p.id, p]));
        const sorted = [...memoryStore.documents]
          .filter((d) => cursor === null || d.id < cursor)
          .sort((a, b) => b.id - a.id);
        const hasMore = sorted.length > limit;
        const pageRows = hasMore ? sorted.slice(0, limit) : sorted;
        const nextCursor = hasMore ? pageRows[pageRows.length - 1].id : null;
        const items = pageRows.map((d) => {
          const paper = d.paperId ? paperMap.get(d.paperId) : undefined;
          return {
            id: d.id,
            paperId: d.paperId,
            paperTitle: paper?.title || `Document #${d.id}`,
            arxivId: paper?.arxivId || null,
            faculty: paper?.faculty || null,
            content: d.rawContent || d.content,
            cleanedContent: d.content,
            language: d.language || 'en',
            chunkIndex: d.chunkIndex,
            pageNumber: d.pageNumber,
            hasEmbedding: memoryStore.embeddings.has(d.id),
            createdAt: d.createdAt.toISOString(),
            score: null,
            cosine: null,
            rrfScore: null,
            bm25Score: null,
            ftsScore: null,
          };
        });
        return res.json({ items, nextCursor, hasMore, stats, mode: 'browse' });
      }

      // Browse mode: O(log N) keyset pagination using primary key index (handles 2M+ rows)
      const browseRes = await pool.query(
        `SELECT d.id, d.paper_id, d.content, d.raw_content, d.language, d.chunk_index, d.page_number, d.created_at,
                p.title AS paper_title, p.arxiv_id, p.faculty,
                EXISTS (SELECT 1 FROM document_embedding e WHERE e.doc_id = d.id) AS has_embedding
         FROM document d
         LEFT JOIN papers p ON p.id = d.paper_id
         WHERE ($1::int IS NULL OR d.id < $1::int)
         ORDER BY d.id DESC
         LIMIT $2`,
        [cursor, limit + 1]
      );

      const hasMore = browseRes.rows.length > limit;
      const pageRows = hasMore ? browseRes.rows.slice(0, limit) : browseRes.rows;
      const nextCursor = hasMore ? Number(pageRows[pageRows.length - 1].id) : null;

      const items = pageRows.map((r) => ({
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

      res.json({ items, nextCursor, hasMore, stats, mode: 'browse' });
    } catch (error) {
      logError('Fetch DB documents failed:', error);
      res.status(503).json({
        error: 'Unable to query PostgreSQL documents. Run One-Click Setup & Migrate in Settings first.',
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

      if (!(await isDatabaseAvailable())) {
        const doc = memoryStore.documents.find((d) => d.id === docId);
        if (!doc) return res.status(404).json({ error: `Document #${docId} not found.` });
        doc.rawContent = rawContent;
        doc.content = cleaned;
        memoryStore.embeddings.set(docId, vec);
        bm25Engine.markDirty();
        return res.json({
          updated: true,
          id: docId,
          content: rawContent,
          cleanedContent: cleaned,
          hasEmbedding: true,
        });
      }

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

      // Immediately refresh 384-d vector embedding for this chunk
      const vecLiteral = formatPgVector(vec);
      const existingEmb = await pool.query(`SELECT id FROM document_embedding WHERE doc_id = $1 LIMIT 1`, [docId]);
      if (existingEmb.rowCount && existingEmb.rowCount > 0) {
        await pool.query(`UPDATE document_embedding SET embedding = $1::vector WHERE doc_id = $2`, [vecLiteral, docId]);
      } else {
        await pool.query(`INSERT INTO document_embedding (doc_id, embedding) VALUES ($1, $2::vector)`, [docId, vecLiteral]);
      }
      bm25Engine.markDirty();

      res.json({
        updated: true,
        id: docId,
        content: rawContent,
        cleanedContent: cleaned,
        hasEmbedding: true,
      });
    } catch (error) {
      logError('Update document failed:', error);
      res.status(500).json({ error: 'Unable to update and re-embed document chunk.' });
    }
  });

  app.post('/api/db/documents/:id/reembed', dbAdmin, async (req, res) => {
    try {
      const docId = Number(req.params.id);
      if (!Number.isInteger(docId) || docId <= 0) {
        return res.status(400).json({ error: 'Invalid document ID.' });
      }
      if (!(await isDatabaseAvailable())) {
        const doc = memoryStore.documents.find((d) => d.id === docId);
        if (!doc) return res.status(404).json({ error: `Document #${docId} not found.` });
        const cleaned = cleanText(doc.rawContent || doc.content);
        doc.content = cleaned;
        memoryStore.embeddings.set(docId, computeFastLocalEmbedding384(cleaned));
        bm25Engine.markDirty();
        return res.json({ reembedded: true, id: docId, hasEmbedding: true });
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
      const vec = computeFastLocalEmbedding384(cleaned);
      const vecLiteral = formatPgVector(vec);
      const existingEmb = await pool.query(`SELECT id FROM document_embedding WHERE doc_id = $1 LIMIT 1`, [docId]);
      if (existingEmb.rowCount && existingEmb.rowCount > 0) {
        await pool.query(`UPDATE document_embedding SET embedding = $1::vector WHERE doc_id = $2`, [vecLiteral, docId]);
      } else {
        await pool.query(`INSERT INTO document_embedding (doc_id, embedding) VALUES ($1, $2::vector)`, [docId, vecLiteral]);
      }
      bm25Engine.markDirty();

      res.json({ reembedded: true, id: docId, hasEmbedding: true });
    } catch (error) {
      logError('Single chunk re-embed failed:', error);
      res.status(500).json({ error: 'Unable to re-embed chunk.' });
    }
  });

  app.delete('/api/db/documents/:id', dbAdmin, async (req, res) => {
    try {
      const docId = Number(req.params.id);
      if (!Number.isInteger(docId) || docId <= 0) {
        return res.status(400).json({ error: 'Invalid document ID.' });
      }
      if (!(await isDatabaseAvailable())) {
        const resDel = memoryStore.deleteDocument(docId);
        if (!resDel.deleted) return res.status(404).json({ error: `Document #${docId} not found.` });
        bm25Engine.markDirty();
        return res.json({ deleted: true, id: docId });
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
        await pool.query(
          `UPDATE papers SET chunk_count = GREATEST(chunk_count - 1, 0) WHERE id = $1`,
          [paperId]
        );
      }
      bm25Engine.markDirty();
      res.json({ deleted: true, id: docId });
    } catch (error) {
      logError('Delete document chunk failed:', error);
      res.status(500).json({ error: 'Unable to delete document chunk.' });
    }
  });

  app.post('/api/db/truncate', dbAdmin, async (_req, res) => {
    try {
      if (!(await isDatabaseAvailable())) {
        memoryStore.truncateCorpus();
      } else {
        // Truncate only corpus data tables — preserves users, provider configs, and chat threads
        await pool.query(
          `TRUNCATE TABLE document_embedding, document, papers, search_logs RESTART IDENTITY CASCADE`
        );
      }
      bm25Engine.markDirty();
      res.json({
        truncated: true,
        preserved: ['users', 'user_provider_configs', 'chat_sessions', 'chat_messages'],
      });
    } catch (error) {
      logError('Truncate corpus tables failed:', error);
      res.status(500).json({ error: 'Unable to truncate corpus tables.' });
    }
  });

  // ------------------------------------------------------------------
  // Frontend SPA Middleware (Vite dev middleware in dev, dist/ in prod)
  // ------------------------------------------------------------------
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distDir, 'index.html');
  if (process.env.NODE_ENV === 'production' && fs.existsSync(distIndex)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`lumina-chatbot server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
