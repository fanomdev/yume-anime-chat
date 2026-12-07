/** Two-layer response cache for exact repeated requests. Caching never blocks chat. */
import type { Env } from './env';
import { now, sha256 } from './http';

export const AI_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface CachedReply {
  response: string;
  provider: string;
}

interface MemoryEntry extends CachedReply { expiresAt: number }
const memory = new Map<string, MemoryEntry>();

export function normalizeRepeatedInput(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export async function repeatedReplyCacheKey(input: {
  ownerId: string;
  characterId: string;
  message: string;
  relationshipLevel: string;
  displayName: string;
}): Promise<string> {
  const normalized = normalizeRepeatedInput(input.message);
  return sha256(
    [input.ownerId, input.characterId, input.relationshipLevel, input.displayName, normalized].join('\n'),
  );
}

export async function getCachedReply(env: Env, key: string): Promise<CachedReply | null> {
  const local = memory.get(key);
  if (local) {
    if (local.expiresAt > Date.now()) {
      return { response: local.response, provider: local.provider };
    }
    memory.delete(key);
  }

  try {
    const row = await env.DB.prepare(
      'SELECT response, provider FROM ai_response_cache WHERE cache_key = ? AND expires_at > ? LIMIT 1',
    )
      .bind(key, now())
      .first<{ response?: unknown; provider?: unknown }>();
    const response = typeof row?.response === 'string' ? row.response : '';
    if (!response) return null;
    const cached = { response, provider: typeof row?.provider === 'string' ? row.provider : '' };
    memory.set(key, { ...cached, expiresAt: Date.now() + 60_000 });
    try {
      await env.DB.prepare('UPDATE ai_response_cache SET hit_count = hit_count + 1 WHERE cache_key = ?').bind(key).run();
    } catch {
      // Cache hit accounting is optional.
    }
    return cached;
  } catch {
    // A cache miss or an older DB schema must never break conversation.
    return null;
  }
}

export async function storeCachedReply(
  env: Env,
  key: string,
  ownerId: string,
  characterId: string,
  response: string,
  provider: string,
): Promise<void> {
  const trimmed = response.trim();
  if (!trimmed) return;
  const timestamp = now();
  const expiresAt = new Date(Date.now() + AI_CACHE_TTL_MS).toISOString();
  memory.set(key, { response: trimmed, provider, expiresAt: Date.now() + AI_CACHE_TTL_MS });
  // Bound per-isolate memory.
  if (memory.size > 500) {
    const first = memory.keys().next().value;
    if (first) memory.delete(first);
  }

  try {
    await env.DB.prepare(
      `INSERT INTO ai_response_cache (
        cache_key, owner_id, character_id, input_hash, response, provider, hit_count, created_at, updated_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        response = excluded.response,
        provider = excluded.provider,
        updated_at = excluded.updated_at,
        expires_at = excluded.expires_at`,
    )
      .bind(key, ownerId, characterId, key, trimmed, provider, timestamp, timestamp, expiresAt)
      .run();
  } catch {
    // Keep the in-memory cache even when persistence isn't available.
  }
}
