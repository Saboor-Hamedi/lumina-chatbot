-- Lumina Chatbot Migration 001: Required PostgreSQL Extensions
-- Extracted & adapted from Saboor-Hamedi/hybrid-search (backup/pre-clean-hybrid)

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
