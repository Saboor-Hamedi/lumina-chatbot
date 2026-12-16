-- Lumina Chatbot Migration 002: Hybrid Search Core Schema
-- Ported directly from Saboor-Hamedi/hybrid-search (backup/pre-clean-hybrid/queries.sql)

CREATE TABLE IF NOT EXISTS document (
    id SERIAL PRIMARY KEY,
    paper_id INTEGER,
    user_id INTEGER,
    content TEXT NOT NULL,
    raw_content TEXT,
    language VARCHAR(10) DEFAULT 'en',
    chunk_index INTEGER DEFAULT 0,
    page_number INTEGER,
    content_tsvector TSVECTOR,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE document ADD COLUMN IF NOT EXISTS paper_id INTEGER;
ALTER TABLE document ADD COLUMN IF NOT EXISTS user_id INTEGER;
ALTER TABLE document ADD COLUMN IF NOT EXISTS raw_content TEXT;
ALTER TABLE document ADD COLUMN IF NOT EXISTS language VARCHAR(10) DEFAULT 'en';
ALTER TABLE document ADD COLUMN IF NOT EXISTS chunk_index INTEGER DEFAULT 0;
ALTER TABLE document ADD COLUMN IF NOT EXISTS page_number INTEGER;
ALTER TABLE document ADD COLUMN IF NOT EXISTS content_tsvector TSVECTOR;
ALTER TABLE document ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

CREATE TABLE IF NOT EXISTS document_embedding (
    id SERIAL PRIMARY KEY,
    doc_id INTEGER NOT NULL REFERENCES document(id) ON DELETE CASCADE,
    embedding VECTOR(384) NOT NULL -- 384-d vectors (MiniLM-L12-v2 / 384-d embeddings)
);

CREATE TABLE IF NOT EXISTS search_logs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER,
    query TEXT NOT NULL,
    search_type VARCHAR(30) NOT NULL,
    top_k INT DEFAULT 10 NOT NULL,
    results_count INT DEFAULT 0 NOT NULL,
    latency_ms DOUBLE PRECISION DEFAULT 0 NOT NULL,
    alpha DOUBLE PRECISION DEFAULT 0.5,
    created_at TIMESTAMP DEFAULT NOW() NOT NULL
);

-- Populate tsvector for any existing rows
UPDATE document
SET content_tsvector = to_tsvector('simple', content)
WHERE content_tsvector IS NULL;

-- GIN index for PostgreSQL Full-Text Search
CREATE INDEX IF NOT EXISTS idx_document_content_tsvector
    ON document USING GIN (content_tsvector);

-- Trigger to keep content_tsvector synchronized on INSERT/UPDATE
CREATE OR REPLACE FUNCTION update_tsvector_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.content_tsvector := to_tsvector('simple', NEW.content);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_tsvector ON document;
CREATE TRIGGER trigger_update_tsvector
    BEFORE INSERT OR UPDATE OF content ON document
    FOR EACH ROW
    EXECUTE FUNCTION update_tsvector_column();

-- HNSW index for cosine similarity search on pgvector
CREATE INDEX IF NOT EXISTS idx_document_embedding_hnsw
    ON document_embedding USING hnsw (embedding vector_cosine_ops);
