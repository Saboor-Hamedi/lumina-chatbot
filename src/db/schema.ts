import { relations } from 'drizzle-orm';
import {
  boolean,
  customType,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
  vector,
} from 'drizzle-orm/pg-core';

const tsvector = customType<{ data: string }>({
  dataType() {
    return 'tsvector';
  },
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const papers = pgTable('papers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  arxivId: text('arxiv_id').notNull().unique(),
  title: text('title').notNull(),
  authors: text('authors').notNull(),
  abstract: text('abstract').notNull(),
  faculty: text('faculty').notNull(),
  categories: text('categories').notNull(),
  publishedAt: text('published_at'),
  pdfUrl: text('pdf_url').notNull(),
  localPdfPath: text('local_pdf_path'),
  chunkCount: integer('chunk_count').default(0).notNull(),
  ingestedAt: timestamp('ingested_at').defaultNow().notNull(),
});

// Exact core schema ported from Saboor-Hamedi/hybrid-search (backup/pre-clean-hybrid)
export const document = pgTable('document', {
  id: serial('id').primaryKey(),
  paperId: integer('paper_id').references(() => papers.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  content: text('content').notNull(),
  rawContent: text('raw_content'),
  language: varchar('language', { length: 10 }).default('en'),
  chunkIndex: integer('chunk_index').default(0),
  pageNumber: integer('page_number'),
  contentTsvector: tsvector('content_tsvector'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const documentEmbedding = pgTable('document_embedding', {
  id: serial('id').primaryKey(),
  docId: integer('doc_id')
    .references(() => document.id, { onDelete: 'cascade' })
    .notNull(),
  // VECTOR(384) matching MiniLM-L12-v2 / 384-d embeddings from queries.sql
  embedding: vector('embedding', { dimensions: 384 }).notNull(),
});

export const searchLogs = pgTable('search_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  query: text('query').notNull(),
  searchType: varchar('search_type', { length: 30 }).notNull(),
  topK: integer('top_k').default(10).notNull(),
  resultsCount: integer('results_count').default(0).notNull(),
  latencyMs: doublePrecision('latency_ms').default(0).notNull(),
  alpha: doublePrecision('alpha').default(0.5),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatSessions = pgTable('chat_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  provider: varchar('provider', { length: 40 }).default('gemini').notNull(),
  model: varchar('model', { length: 100 }).default('gemini-4-hydrogen').notNull(),
  searchAlgorithm: varchar('search_algorithm', { length: 30 }).default('hybrid').notNull(),
  alpha: doublePrecision('alpha').default(0.5).notNull(),
  pinned: boolean('pinned').default(false).notNull(),
  messageCount: integer('message_count').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  sessionId: integer('session_id')
    .references(() => chatSessions.id, { onDelete: 'cascade' })
    .notNull(),
  role: varchar('role', { length: 20 }).notNull(),
  content: text('content').notNull(),
  provider: varchar('provider', { length: 40 }),
  model: varchar('model', { length: 100 }),
  searchAlgorithm: varchar('search_algorithm', { length: 30 }),
  tokenCount: integer('token_count').default(0).notNull(),
  latencyMs: doublePrecision('latency_ms').default(0).notNull(),
  citationsJson: text('citations_json'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userProviderConfigs = pgTable('user_provider_configs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  provider: varchar('provider', { length: 40 }).notNull(),
  defaultModel: varchar('default_model', { length: 120 }),
  baseUrl: text('base_url'),
  quantization: varchar('quantization', { length: 30 }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  papers: many(papers),
  documents: many(document),
  sessions: many(chatSessions),
  searchLogs: many(searchLogs),
  providerConfigs: many(userProviderConfigs),
}));

export const papersRelations = relations(papers, ({ one, many }) => ({
  owner: one(users, {
    fields: [papers.userId],
    references: [users.id],
  }),
  chunks: many(document),
}));

export const documentRelations = relations(document, ({ one, many }) => ({
  paper: one(papers, {
    fields: [document.paperId],
    references: [papers.id],
  }),
  embeddings: many(documentEmbedding),
}));

export const documentEmbeddingRelations = relations(documentEmbedding, ({ one }) => ({
  doc: one(document, {
    fields: [documentEmbedding.docId],
    references: [document.id],
  }),
}));

export const chatSessionsRelations = relations(chatSessions, ({ one, many }) => ({
  owner: one(users, {
    fields: [chatSessions.userId],
    references: [users.id],
  }),
  messages: many(chatMessages),
}));

export const chatMessagesRelations = relations(chatMessages, ({ one }) => ({
  session: one(chatSessions, {
    fields: [chatMessages.sessionId],
    references: [chatSessions.id],
  }),
}));
