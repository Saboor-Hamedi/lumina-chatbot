-- Lumina Chatbot Migration 003: Users, Papers, Chat Sessions & Provider Configs

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    uid TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL,
    display_name TEXT,
    photo_url TEXT,
    created_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS papers (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    arxiv_id TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    authors TEXT NOT NULL,
    abstract TEXT NOT NULL,
    faculty TEXT NOT NULL,
    categories TEXT NOT NULL,
    published_at TEXT,
    pdf_url TEXT NOT NULL,
    local_pdf_path TEXT,
    chunk_count INTEGER DEFAULT 0 NOT NULL,
    ingested_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_sessions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    provider VARCHAR(40) DEFAULT 'gemini' NOT NULL,
    model VARCHAR(100) DEFAULT 'gemini-4-hydrogen' NOT NULL,
    search_algorithm VARCHAR(30) DEFAULT 'hybrid' NOT NULL,
    alpha DOUBLE PRECISION DEFAULT 0.5 NOT NULL,
    pinned BOOLEAN DEFAULT FALSE NOT NULL,
    message_count INTEGER DEFAULT 0 NOT NULL,
    created_at TIMESTAMP DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id SERIAL PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL,
    content TEXT NOT NULL,
    provider VARCHAR(40),
    model VARCHAR(100),
    search_algorithm VARCHAR(30),
    token_count INTEGER DEFAULT 0 NOT NULL,
    latency_ms DOUBLE PRECISION DEFAULT 0 NOT NULL,
    citations_json TEXT,
    created_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS user_provider_configs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider VARCHAR(40) NOT NULL,
    default_model VARCHAR(120),
    base_url TEXT,
    quantization VARCHAR(30),
    updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_sessions_user_updated
    ON chat_sessions (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_messages_session_created
    ON chat_messages (session_id, created_at ASC);
