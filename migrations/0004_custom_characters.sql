-- Private user-created characters. Shared AniPersonaCaps + AniList entries keep owner_id NULL.
ALTER TABLE characters ADD COLUMN owner_id TEXT REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_characters_owner ON characters(owner_id);
