-- Reuse exact repeated AI answers without spending another model request.
CREATE TABLE IF NOT EXISTS ai_response_cache (
  cache_key      TEXT PRIMARY KEY,
  owner_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id   TEXT NOT NULL,
  input_hash     TEXT NOT NULL,
  response       TEXT NOT NULL,
  provider       TEXT NOT NULL DEFAULT '',
  hit_count      INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  expires_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_cache_expiry ON ai_response_cache(expires_at);
CREATE INDEX IF NOT EXISTS idx_ai_cache_owner ON ai_response_cache(owner_id);
