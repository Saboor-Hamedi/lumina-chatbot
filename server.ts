import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { chatMessages, chatSessions, papers, searchLogs } from './src/db/schema.ts';
import { optionalAuth, type AuthRequest } from './src/middleware/auth.ts';
import { aiSourceOfTruth } from './src/services/aiSourceOfTruth.ts';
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

const PORT = Number(process.env.PORT) || 3000;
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
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // ------------------------------------------------------------------
  // Bootstrap & Workspace Context
  // ------------------------------------------------------------------
  app.get('/api/bootstrap', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.dbUser!.id;
      // Auto-seed foundational hybrid-search papers if the corpus is completely empty
      await seedStarterCorpusIfEmpty(userId);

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

      res.json({
        user: {
          id: req.dbUser!.id,
          uid: req.dbUser!.uid,
          email: req.dbUser!.email,
          displayName: req.dbUser!.displayName,
          photoUrl: req.dbUser!.photoUrl,
          isAuthenticated: Boolean(req.user),
        },
        providers: aiSourceOfTruth.getProviderCatalog(),
        localModels: aiSourceOfTruth.getLocalModels(),
        localConfig: aiSourceOfTruth.getLocalEngineConfig(),
        downloads: aiSourceOfTruth.getDownloadJobs(),
        faculties: ARXIV_FACULTIES,
        sessions: sessions.map((s) => ({
          ...s,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        })),
        corpusStats: {
          papers: paperCountRes[0]?.count ?? 0,
          chunks: docCountRes[0]?.count ?? 0,
        },
      });
    } catch (error) {
      console.error('Bootstrap failed:', error);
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
      console.error('Fetch sessions failed:', error);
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
      console.error('Create session failed:', error);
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
      console.error('Update session failed:', error);
      res.status(500).json({ error: 'Unable to update session.' });
    }
  });

  app.delete('/api/sessions/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const sessionId = Number(req.params.id);
      if (!Number.isInteger(sessionId) || sessionId <= 0) {
        return res.status(400).json({ error: 'Invalid session ID.' });
      }

      await db
        .delete(chatSessions)
        .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, req.dbUser!.id)));

      res.json({ deleted: true });
    } catch (error) {
      console.error('Delete session failed:', error);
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
        .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, req.dbUser!.id)))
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
            createdAt: m.createdAt.toISOString(),
          };
        }),
      });
    } catch (error) {
      console.error('Fetch messages failed:', error);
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
      if (!Number.isInteger(sessionId) || sessionId <= 0) {
        const autoTitle = prompt.length > 56 ? `${prompt.slice(0, 56).trim()}…` : prompt;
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

      // Persist user message
      const userTokens = aiSourceOfTruth.estimateTokens(prompt);
      await db.insert(chatMessages).values({
        sessionId,
        role: 'user',
        content: prompt,
        provider,
        model,
        searchAlgorithm,
        tokenCount: userTokens,
      });

      // Load recent conversation history for multi-turn context
      const historyRows = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.sessionId, sessionId))
        .orderBy(asc(chatMessages.createdAt))
        .limit(20);

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const writeEvent = (payload: Record<string, unknown>) => {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      };

      writeEvent({ type: 'session', sessionId });

      const result = await aiSourceOfTruth.streamChat(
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

      res.end();
    } catch (error) {
      console.error('Streaming chat failed:', error);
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
      console.error('Hybrid search failed:', error);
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
      console.error('Algorithm comparison failed:', error);
      res.status(500).json({ error: 'Unable to compare search algorithms.' });
    }
  });

  app.get('/api/search/logs', optionalAuth, async (req: AuthRequest, res) => {
    try {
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
      console.error('Fetch search logs failed:', error);
      res.status(500).json({ error: 'Unable to load search logs.' });
    }
  });

  // ------------------------------------------------------------------
  // arXiv Search, Cached Native PDF Viewer & Offline Ingestion Pipeline
  // ------------------------------------------------------------------
  app.get('/api/arxiv/search', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const faculty = String(req.query.faculty ?? 'all');
      const maxResults = Math.min(25, Math.max(1, Number(req.query.limit) || 12));

      const results = await searchArxivPapers(q, faculty, maxResults);
      res.json({ papers: results, faculties: ARXIV_FACULTIES });
    } catch (error) {
      console.error('arXiv search failed:', error);
      res.status(502).json({
        error: 'Unable to reach arXiv API right now. You can still browse and query your offline library.',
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
      console.error('arXiv PDF stream failed:', error);
      res.status(404).json({ error: 'Unable to load PDF document.' });
    }
  });

  app.get('/api/papers', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const rows = q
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
      console.error('Fetch papers failed:', error);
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
      console.error('Paper ingestion failed:', error);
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
      console.error('Raw text ingestion failed:', error);
      res.status(500).json({ error: 'Unable to ingest research note.' });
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
      console.error('Delete paper failed:', error);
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

      const retrieved = await aiSourceOfTruth.retrieveCitationsForQuery({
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
      console.error('Chat retrieval failed:', error);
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
      const verdict = await aiSourceOfTruth.evaluateWithAiJudge({
        query,
        citations: citations.slice(0, 10),
        accuracySummary,
      });
      res.json({ verdict });
    } catch (error) {
      console.error('AI Judge evaluation failed:', error);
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
      console.error('Save judge verdict failed:', error);
      res.status(500).json({ error: 'Unable to save judgment.' });
    }
  });

  // ------------------------------------------------------------------
  // AI Providers, Local Models & HuggingFace GGUF Hub
  // ------------------------------------------------------------------
  app.get('/api/providers', optionalAuth, (_req, res) => {
    res.json({
      providers: aiSourceOfTruth.getProviderCatalog(),
      localModels: aiSourceOfTruth.getLocalModels(),
      localConfig: aiSourceOfTruth.getLocalEngineConfig(),
      downloads: aiSourceOfTruth.getDownloadJobs(),
    });
  });

  app.post('/api/providers/local/config', optionalAuth, (req, res) => {
    const config = aiSourceOfTruth.updateLocalEngineConfig(req.body ?? {});
    res.json({
      localConfig: config,
      providers: aiSourceOfTruth.getProviderCatalog(),
      localModels: aiSourceOfTruth.getLocalModels(),
    });
  });

  app.get('/api/providers/huggingface/search', optionalAuth, async (req, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      const models = await aiSourceOfTruth.searchHuggingFaceGguf(q);
      res.json({ models });
    } catch (error) {
      console.error('HuggingFace search failed:', error);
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
      const job = await aiSourceOfTruth.downloadFromHuggingFace({
        repoId,
        quantization,
        modelName,
      });
      res.json({
        job,
        localModels: aiSourceOfTruth.getLocalModels(),
        localConfig: aiSourceOfTruth.getLocalEngineConfig(),
        providers: aiSourceOfTruth.getProviderCatalog(),
        downloads: aiSourceOfTruth.getDownloadJobs(),
      });
    } catch (error) {
      console.error('Local model download failed:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Unable to download model from HuggingFace.',
      });
    }
  });

  app.delete('/api/providers/local/models/:id(*)', optionalAuth, (req, res) => {
    const modelId = decodeURIComponent(req.params.id || '');
    const removed = aiSourceOfTruth.removeLocalModel(modelId);
    if (!removed) {
      return res.status(400).json({ error: 'Cannot remove built-in or unknown model.' });
    }
    res.json({
      removed: true,
      localModels: aiSourceOfTruth.getLocalModels(),
      localConfig: aiSourceOfTruth.getLocalEngineConfig(),
      providers: aiSourceOfTruth.getProviderCatalog(),
    });
  });

  app.post('/api/providers/local/probe', optionalAuth, async (req, res) => {
    const baseUrl = typeof req.body?.baseUrl === 'string' ? req.body.baseUrl : undefined;
    const status = await aiSourceOfTruth.probeLocalDaemon(baseUrl);
    res.json({
      ...status,
      localModels: aiSourceOfTruth.getLocalModels(),
      providers: aiSourceOfTruth.getProviderCatalog(),
    });
  });

  // ------------------------------------------------------------------
  // Local PostgreSQL One-Click Setup, Migrations & Extension Validator
  // ------------------------------------------------------------------
  app.get('/api/db/status', optionalAuth, async (_req, res) => {
    try {
      const report = await runConnectAndVerifyMigrations();
      res.json({ report });
    } catch (error) {
      console.error('Database verification failed:', error);
      res.status(503).json({ error: 'Unable to connect to PostgreSQL instance.' });
    }
  });

  app.post('/api/db/migrate', optionalAuth, async (req, res) => {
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
      console.error('Database migration verification failed:', error);
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : 'PostgreSQL connection or migration check failed.',
      });
    }
  });

  app.post('/api/db/reindex', optionalAuth, async (_req, res) => {
    try {
      const result = await reembedAllDocumentsWithFastLocal();
      res.json(result);
    } catch (error) {
      console.error('Fast-local re-embedding failed:', error);
      res.status(500).json({ error: 'Unable to re-embed local corpus.' });
    }
  });

  // ------------------------------------------------------------------
  // Frontend Mounting (Vite dev middleware or built static dist/)
  // ------------------------------------------------------------------
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`lumina-chatbot server running on http://0.0.0.0:${PORT}`);
    // Silently align starter/existing corpus vectors into the fast-local-384 noise-cleaned space
    void reembedAllDocumentsWithFastLocal()
      .then((r) => {
        if (r.reembedded > 0) {
          console.log(`Aligned ${r.reembedded} chunks in fast-local-384 (${r.elapsedMs}ms)`);
        }
      })
      .catch(() => {
        // Non-fatal if DB is not yet initialized
      });
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
