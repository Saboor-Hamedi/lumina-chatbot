/**
 * In-memory fallback data store used automatically when PostgreSQL is not running
 * in the hosted preview container. Allows chat sessions, messages, arXiv ingestion,
 * hybrid search (cosine + BM25 + keyword), and Database Explorer to work seamlessly
 * without requiring a live PostgreSQL daemon.
 */

export interface MemoryUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  createdAt: Date;
}

export interface MemoryPaperRecord {
  id: number;
  userId: number | null;
  arxivId: string;
  title: string;
  authors: string;
  abstract: string;
  faculty: string;
  categories: string;
  publishedAt: string | null;
  pdfUrl: string;
  localPdfPath: string | null;
  chunkCount: number;
  ingestedAt: Date;
}

export interface MemoryDocRecord {
  id: number;
  paperId: number | null;
  userId: number | null;
  content: string;
  rawContent: string | null;
  language: string;
  chunkIndex: number;
  pageNumber: number | null;
  createdAt: Date;
}

export interface MemorySearchLogRecord {
  id: number;
  userId: number | null;
  query: string;
  searchType: string;
  topK: number;
  resultsCount: number;
  latencyMs: number;
  alpha: number | null;
  createdAt: Date;
}

export interface MemorySessionRecord {
  id: number;
  userId: number | null;
  title: string;
  provider: string;
  model: string;
  searchAlgorithm: string;
  alpha: number;
  pinned: boolean;
  messageCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface MemoryMessageRecord {
  id: number;
  sessionId: number;
  role: string;
  content: string;
  provider: string | null;
  model: string | null;
  searchAlgorithm: string | null;
  tokenCount: number;
  latencyMs: number;
  citationsJson: string | null;
  createdAt: Date;
}

class LuminaMemoryStore {
  private nextIds = {
    user: 1,
    paper: 1,
    doc: 1,
    log: 1,
    session: 1,
    message: 1,
  };

  public users: MemoryUserRecord[] = [];
  public papers: MemoryPaperRecord[] = [];
  public documents: MemoryDocRecord[] = [];
  public embeddings = new Map<number, number[]>(); // docId -> 384-d vector
  public searchLogs: MemorySearchLogRecord[] = [];
  public sessions: MemorySessionRecord[] = [];
  public messages: MemoryMessageRecord[] = [];

  public getOrCreateUser(
    uid: string,
    email: string,
    displayName?: string | null,
    photoUrl?: string | null
  ): MemoryUserRecord {
    const existing = this.users.find((u) => u.uid === uid);
    if (existing) {
      existing.email = email;
      if (displayName !== undefined) existing.displayName = displayName;
      if (photoUrl !== undefined) existing.photoUrl = photoUrl;
      return existing;
    }
    const created: MemoryUserRecord = {
      id: this.nextIds.user++,
      uid,
      email,
      displayName: displayName ?? null,
      photoUrl: photoUrl ?? null,
      createdAt: new Date(),
    };
    this.users.push(created);
    return created;
  }

  public findUserByUid(uid: string): MemoryUserRecord | null {
    return this.users.find((u) => u.uid === uid) ?? null;
  }

  public createSession(input: {
    userId: number;
    title: string;
    provider: string;
    model: string;
    searchAlgorithm: string;
    alpha: number;
  }): MemorySessionRecord {
    const now = new Date();
    const session: MemorySessionRecord = {
      id: this.nextIds.session++,
      userId: input.userId,
      title: input.title,
      provider: input.provider,
      model: input.model,
      searchAlgorithm: input.searchAlgorithm,
      alpha: input.alpha,
      pinned: false,
      messageCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.sessions.push(session);
    return session;
  }

  public listSessions(userId: number, q = '', limit = 200): MemorySessionRecord[] {
    const queryLower = q.trim().toLowerCase();
    return this.sessions
      .filter((s) => s.userId === userId && (!queryLower || s.title.toLowerCase().includes(queryLower)))
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return Number(b.pinned) - Number(a.pinned);
        return b.updatedAt.getTime() - a.updatedAt.getTime();
      })
      .slice(0, limit);
  }

  public getSession(sessionId: number, userId: number): MemorySessionRecord | null {
    return this.sessions.find((s) => s.id === sessionId && s.userId === userId) ?? null;
  }

  public updateSession(
    sessionId: number,
    userId: number,
    updates: Partial<Pick<MemorySessionRecord, 'title' | 'pinned' | 'provider' | 'model' | 'searchAlgorithm' | 'alpha' | 'messageCount' | 'updatedAt'>>
  ): MemorySessionRecord | null {
    const session = this.getSession(sessionId, userId);
    if (!session) return null;
    Object.assign(session, updates, { updatedAt: updates.updatedAt ?? new Date() });
    return session;
  }

  public deleteSession(sessionId: number, userId: number): void {
    const idx = this.sessions.findIndex((s) => s.id === sessionId && s.userId === userId);
    if (idx !== -1) {
      this.sessions.splice(idx, 1);
      this.messages = this.messages.filter((m) => m.sessionId !== sessionId);
    }
  }

  public addMessage(input: {
    sessionId: number;
    role: string;
    content: string;
    provider?: string | null;
    model?: string | null;
    searchAlgorithm?: string | null;
    tokenCount?: number;
    latencyMs?: number;
    citationsJson?: string | null;
  }): MemoryMessageRecord {
    const msg: MemoryMessageRecord = {
      id: this.nextIds.message++,
      sessionId: input.sessionId,
      role: input.role,
      content: input.content,
      provider: input.provider ?? null,
      model: input.model ?? null,
      searchAlgorithm: input.searchAlgorithm ?? null,
      tokenCount: input.tokenCount ?? 0,
      latencyMs: input.latencyMs ?? 0,
      citationsJson: input.citationsJson ?? null,
      createdAt: new Date(),
    };
    this.messages.push(msg);
    return msg;
  }

  public listMessages(sessionId: number): MemoryMessageRecord[] {
    return this.messages
      .filter((m) => m.sessionId === sessionId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id);
  }

  public findMessage(msgId: number): MemoryMessageRecord | null {
    return this.messages.find((m) => m.id === msgId) ?? null;
  }

  public upsertPaper(input: Omit<MemoryPaperRecord, 'id' | 'ingestedAt'>): MemoryPaperRecord {
    const existing = this.papers.find((p) => p.arxivId === input.arxivId);
    if (existing) {
      // Remove previous chunks
      const removedIds = new Set(
        this.documents.filter((d) => d.paperId === existing.id).map((d) => d.id)
      );
      this.documents = this.documents.filter((d) => d.paperId !== existing.id);
      for (const id of removedIds) this.embeddings.delete(id);

      Object.assign(existing, input, { ingestedAt: new Date() });
      return existing;
    }
    const created: MemoryPaperRecord = {
      ...input,
      id: this.nextIds.paper++,
      ingestedAt: new Date(),
    };
    this.papers.push(created);
    return created;
  }

  public addDocumentChunk(input: {
    paperId: number | null;
    userId: number | null;
    content: string;
    rawContent: string | null;
    language: string;
    chunkIndex: number;
    pageNumber: number | null;
    embedding: number[];
  }): MemoryDocRecord {
    const doc: MemoryDocRecord = {
      id: this.nextIds.doc++,
      paperId: input.paperId,
      userId: input.userId,
      content: input.content,
      rawContent: input.rawContent,
      language: input.language,
      chunkIndex: input.chunkIndex,
      pageNumber: input.pageNumber,
      createdAt: new Date(),
    };
    this.documents.push(doc);
    this.embeddings.set(doc.id, input.embedding);
    return doc;
  }

  public deletePaper(paperId: number): void {
    this.papers = this.papers.filter((p) => p.id !== paperId);
    const removedIds = new Set(
      this.documents.filter((d) => d.paperId === paperId).map((d) => d.id)
    );
    this.documents = this.documents.filter((d) => d.paperId !== paperId);
    for (const id of removedIds) this.embeddings.delete(id);
  }

  public deleteDocument(docId: number): { deleted: boolean; paperId: number | null } {
    const idx = this.documents.findIndex((d) => d.id === docId);
    if (idx === -1) return { deleted: false, paperId: null };
    const paperId = this.documents[idx].paperId;
    this.documents.splice(idx, 1);
    this.embeddings.delete(docId);
    if (paperId) {
      const paper = this.papers.find((p) => p.id === paperId);
      if (paper) paper.chunkCount = Math.max(0, paper.chunkCount - 1);
    }
    return { deleted: true, paperId };
  }

  public addSearchLog(input: Omit<MemorySearchLogRecord, 'id' | 'createdAt'>): MemorySearchLogRecord {
    const entry: MemorySearchLogRecord = {
      ...input,
      id: this.nextIds.log++,
      createdAt: new Date(),
    };
    this.searchLogs.unshift(entry);
    if (this.searchLogs.length > 200) this.searchLogs.length = 200;
    return entry;
  }

  public truncateCorpus(): void {
    this.papers = [];
    this.documents = [];
    this.embeddings.clear();
    this.searchLogs = [];
  }
}

export const memoryStore = new LuminaMemoryStore();
