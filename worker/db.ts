/** D1 row mappers plus character, conversation, setting and relationship queries. */
import type { Env, Row } from './env';
import type {
  Character,
  ConversationSummary,
  Message,
  Mood,
  Relationship,
  Settings,
} from '../shared/types';
import { clamp, now, num, str, bool, uid } from './http';

export const LEVELS = [
  { name: 'Stranger', min: 0 },
  { name: 'Acquaintance', min: 8 },
  { name: 'Friend', min: 20 },
  { name: 'Close Friend', min: 45 },
  { name: 'Trusted Companion', min: 90 },
  { name: 'Soulbound', min: 160 },
] as const;

const MOODS: Mood[] = ['calm', 'happy', 'shy', 'excited', 'sad', 'angry', 'playful', 'proud', 'curious'];

export function defaultSettings(): Settings {
  return {
    theme: 'dark',
    background: 'aurora',
    accent: 'violet',
    fontSize: 'medium',
    reducedMotion: false,
    streaming: true,
  };
}

export async function getSettings(env: Env, userId: string): Promise<Settings> {
  const row = await env.DB.prepare('SELECT * FROM user_settings WHERE user_id = ?').bind(userId).first<Row>();
  if (!row) return defaultSettings();
  const theme = str(row.theme, 'dark') === 'light' ? 'light' : 'dark';
  const background = ['aurora', 'sunset', 'forest', 'midnight'].includes(str(row.background))
    ? (str(row.background) as Settings['background'])
    : 'aurora';
  const accent = ['violet', 'cyan', 'rose', 'amber'].includes(str(row.accent))
    ? (str(row.accent) as Settings['accent'])
    : 'violet';
  const fontSize = ['small', 'medium', 'large'].includes(str(row.font_size))
    ? (str(row.font_size) as Settings['fontSize'])
    : 'medium';
  return {
    theme,
    background,
    accent,
    fontSize,
    reducedMotion: bool(row.reduced_motion),
    streaming: row.streaming === undefined || row.streaming === null ? true : bool(row.streaming),
  };
}

export async function saveSettings(env: Env, userId: string, input: Partial<Settings>): Promise<Settings> {
  const current = await getSettings(env, userId);
  const next: Settings = {
    theme: input.theme === 'light' || input.theme === 'dark' ? input.theme : current.theme,
    background: (['aurora', 'sunset', 'forest', 'midnight'] as const).includes(input.background as never)
      ? (input.background as Settings['background'])
      : current.background,
    accent: (['violet', 'cyan', 'rose', 'amber'] as const).includes(input.accent as never)
      ? (input.accent as Settings['accent'])
      : current.accent,
    fontSize: (['small', 'medium', 'large'] as const).includes(input.fontSize as never)
      ? (input.fontSize as Settings['fontSize'])
      : current.fontSize,
    reducedMotion: typeof input.reducedMotion === 'boolean' ? input.reducedMotion : current.reducedMotion,
    streaming: typeof input.streaming === 'boolean' ? input.streaming : current.streaming,
  };
  await env.DB.prepare(
    `INSERT INTO user_settings (user_id, theme, background, accent, font_size, reduced_motion, streaming, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       theme = excluded.theme,
       background = excluded.background,
       accent = excluded.accent,
       font_size = excluded.font_size,
       reduced_motion = excluded.reduced_motion,
       streaming = excluded.streaming,
       updated_at = excluded.updated_at`,
  )
    .bind(
      userId,
      next.theme,
      next.background,
      next.accent,
      next.fontSize,
      next.reducedMotion ? 1 : 0,
      next.streaming ? 1 : 0,
      now(),
    )
    .run();
  return next;
}

function parseArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function toCharacter(row: Row): Character {
  return {
    id: str(row.id),
    slug: str(row.slug),
    name: str(row.name),
    universe: str(row.universe),
    category: str(row.category, 'Anime'),
    avatarUrl: str(row.avatar_url),
    tagline: str(row.tagline),
    description: str(row.description),
    personality: parseArray(row.personality),
    appearance: str(row.appearance),
    speakingStyle: str(row.speaking_style),
    greeting: str(row.greeting),
    tags: parseArray(row.tags),
    popularity: num(row.popularity),
    isOfficial: bool(row.is_official),
    isCustom: row.owner_id != null && row.owner_id !== '',
  };
}

export function toMessage(row: Row): Message {
  const rawMood = str(row.mood, 'calm');
  const mood = (MOODS as string[]).includes(rawMood) ? (rawMood as Mood) : null;
  return {
    id: str(row.id),
    conversationId: str(row.conversation_id),
    role: str(row.role, 'assistant') === 'user' ? 'user' : 'assistant',
    content: str(row.content),
    mood,
    action: typeof row.action === 'string' && row.action ? row.action : null,
    clientId: typeof row.client_id === 'string' && row.client_id ? row.client_id : null,
    createdAt: str(row.created_at),
  };
}

function toConversationBase(row: Row): Omit<ConversationSummary, 'character'> {
  return {
    id: str(row.id),
    characterId: str(row.character_id),
    title: str(row.title, 'New chat'),
    lastMessage: typeof row.last_message === 'string' ? row.last_message : null,
    messageCount: num(row.message_count),
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export async function getCharactersByIds(env: Env, ids: string[]): Promise<Map<string, Character>> {
  const map = new Map<string, Character>();
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (!unique.length) return map;
  const placeholders = unique.map(() => '?').join(',');
  const rows = await env.DB.prepare(`SELECT * FROM characters WHERE id IN (${placeholders})`)
    .bind(...unique)
    .all<Row>();
  for (const row of rows.results) map.set(str(row.id), toCharacter(row));
  return map;
}

export async function listConversations(env: Env, userId: string): Promise<ConversationSummary[]> {
  const rows = await env.DB.prepare(
    'SELECT * FROM conversations WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 80',
  )
    .bind(userId)
    .all<Row>();
  const characters = await getCharactersByIds(
    env,
    rows.results.map((row) => str(row.character_id)),
  );
  const items: ConversationSummary[] = [];
  for (const row of rows.results) {
    const character = characters.get(str(row.character_id));
    if (!character) continue;
    items.push({ ...toConversationBase(row), character });
  }
  return items;
}

export async function getConversation(
  env: Env,
  conversationId: string,
  userId: string,
): Promise<ConversationSummary | null> {
  const row = await env.DB.prepare('SELECT * FROM conversations WHERE id = ? AND owner_id = ?')
    .bind(conversationId, userId)
    .first<Row>();
  if (!row) return null;
  const character = await env.DB.prepare('SELECT * FROM characters WHERE id = ?')
    .bind(str(row.character_id))
    .first<Row>();
  if (!character) return null;
  return { ...toConversationBase(row), character: toCharacter(character) };
}

/** Latest conversation between a user and a character, if one exists. */
export async function findLatestConversation(
  env: Env,
  userId: string,
  characterId: string,
): Promise<ConversationSummary | null> {
  const row = await env.DB.prepare(
    'SELECT id FROM conversations WHERE owner_id = ? AND character_id = ? ORDER BY updated_at DESC LIMIT 1',
  )
    .bind(userId, characterId)
    .first<Row>();
  if (!row) return null;
  return getConversation(env, str(row.id), userId);
}

export async function listMessages(env: Env, conversationId: string, limit = 200): Promise<Message[]> {
  const rows = await env.DB.prepare(
    'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC LIMIT ?',
  )
    .bind(conversationId, limit)
    .all<Row>();
  return rows.results.map(toMessage);
}

/* ------------------------------- relationships ------------------------------ */

export function levelIndexFor(affinity: number): number {
  let index = 0;
  for (let i = 0; i < LEVELS.length; i += 1) if (affinity >= LEVELS[i].min) index = i;
  return index;
}

export function levelFor(affinity: number): string {
  return LEVELS[levelIndexFor(affinity)].name;
}

function toRelationship(row: Row): Relationship {
  const affinity = num(row.affinity);
  const index = levelIndexFor(affinity);
  const next = LEVELS[index + 1]?.min ?? null;
  const currentMin = LEVELS[index].min;
  const progress = next === null ? 1 : clamp((affinity - currentMin) / Math.max(1, next - currentMin), 0, 1);
  const rawMood = str(row.mood, 'calm');
  return {
    level: LEVELS[index].name,
    levelIndex: index + 1,
    affinity,
    interactions: num(row.interactions),
    mood: (MOODS as string[]).includes(rawMood) ? (rawMood as Mood) : 'calm',
    nextLevelAt: next,
    progress: Math.round(progress * 1000) / 1000,
    updatedAt: str(row.updated_at),
  };
}

export async function ensureRelationship(env: Env, userId: string, characterId: string): Promise<Relationship> {
  const timestamp = now();
  await env.DB.prepare(
    `INSERT OR IGNORE INTO relationships (id, owner_id, character_id, level, affinity, interactions, mood, updated_at)
     VALUES (?, ?, ?, 'Stranger', 0, 0, 'calm', ?)`,
  )
    .bind(`rel_${userId}_${characterId}`, userId, characterId, timestamp)
    .run();
  return getRelationship(env, userId, characterId);
}

export async function getRelationship(env: Env, userId: string, characterId: string): Promise<Relationship> {
  const row = await env.DB.prepare('SELECT * FROM relationships WHERE owner_id = ? AND character_id = ?')
    .bind(userId, characterId)
    .first<Row>();
  if (!row) return ensureRelationship(env, userId, characterId);
  return toRelationship(row);
}

export async function recordInteraction(
  env: Env,
  userId: string,
  characterId: string,
  delta: number,
  mood: Mood,
): Promise<Relationship> {
  const current = await ensureRelationship(env, userId, characterId);
  const affinity = clamp(current.affinity + delta, 0, 999);
  await env.DB.prepare(
    'UPDATE relationships SET affinity = ?, level = ?, interactions = interactions + 1, mood = ?, updated_at = ? WHERE owner_id = ? AND character_id = ?',
  )
    .bind(affinity, levelFor(affinity), mood, now(), userId, characterId)
    .run();
  return getRelationship(env, userId, characterId);
}

/* --------------------------------- characters -------------------------------- */

export interface CharacterQuery {
  q?: string;
  category?: string;
  limit?: number;
  offset?: number;
}

export async function searchCharacters(
  env: Env,
  { q, category, limit = 60, offset = 0 }: CharacterQuery,
  viewerId: string | null = null,
): Promise<{ items: Character[]; total: number; categories: string[] }> {
  const where: string[] = ['(owner_id IS NULL OR owner_id = ?)'];
  const bindings: unknown[] = [viewerId ?? '__no_custom_characters__'];
  if (q) {
    where.push('(name LIKE ? OR universe LIKE ? OR tagline LIKE ? OR tags LIKE ? OR description LIKE ?)');
    const like = `%${q.replace(/[%_]/g, (m) => `\\${m}`)}%`;
    bindings.push(like, like, like, like, like);
  }
  if (category && category !== 'All') {
    where.push('category = ?');
    bindings.push(category);
  }
  const clause = `WHERE ${where.join(' AND ')}`;
  const categoryClause = viewerId
    ? 'WHERE owner_id IS NULL OR owner_id = ?'
    : 'WHERE owner_id IS NULL';
  const categoryBindings = viewerId ? [viewerId] : [];
  const [items, count, categories] = await Promise.all([
    env.DB.prepare(
      `SELECT * FROM characters ${clause} ORDER BY popularity DESC, name ASC LIMIT ? OFFSET ?`,
    )
      .bind(...bindings, clamp(limit, 1, 100), Math.max(0, offset))
      .all<Row>(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM characters ${clause}`)
      .bind(...bindings)
      .first<Row>(),
    env.DB.prepare(`SELECT DISTINCT category FROM characters ${categoryClause} ORDER BY category ASC`)
      .bind(...categoryBindings)
      .all<Row>(),
  ]);
  return {
    items: items.results.map(toCharacter),
    total: num(count?.n),
    categories: categories.results.map((row) => str(row.category)).filter(Boolean),
  };
}

export async function findCharacter(
  env: Env,
  idOrSlug: string,
  viewerId: string | null = null,
): Promise<Character | null> {
  const row = await env.DB.prepare(
    'SELECT * FROM characters WHERE (id = ? OR slug = ?) AND (owner_id IS NULL OR owner_id = ?) LIMIT 1',
  )
    .bind(idOrSlug, idOrSlug, viewerId ?? '__no_custom_characters__')
    .first<Row>();
  return row ? toCharacter(row) : null;
}

export interface CustomCharacterInput {
  name: string;
  universe: string;
  category: string;
  avatarUrl: string;
  tagline: string;
  description: string;
  personality: string[];
  appearance: string;
  speakingStyle: string;
  greeting: string;
  tags?: string[];
}

function slugify(value: string): string {
  return (
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 50) || 'character'
  );
}

export async function createCustomCharacter(
  env: Env,
  ownerId: string,
  input: CustomCharacterInput,
): Promise<Character | null> {
  const id = uid('custom_');
  const timestamp = now();
  const slug = `${slugify(input.name)}-${id.slice(-8)}`;
  const tags = input.tags?.length ? input.tags : [input.category, input.universe, ...input.personality.slice(0, 4)];
  await env.DB.prepare(
    `INSERT INTO characters (
      id, slug, name, universe, category, avatar_url, tagline, description, personality, appearance,
      speaking_style, greeting, tags, popularity, is_official, created_at, owner_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  )
    .bind(
      id,
      slug,
      input.name,
      input.universe,
      input.category,
      input.avatarUrl,
      input.tagline,
      input.description,
      JSON.stringify(input.personality),
      input.appearance,
      input.speakingStyle,
      input.greeting,
      JSON.stringify(tags.filter(Boolean).slice(0, 24)),
      1200,
      timestamp,
      ownerId,
    )
    .run();
  return findCharacter(env, id, ownerId);
}

/* -------------------------------- conversations ------------------------------- */

export async function createConversation(
  env: Env,
  userId: string,
  character: Character,
): Promise<ConversationSummary> {
  const id = uid('conv_');
  const timestamp = now();
  await env.DB.prepare(
    `INSERT INTO conversations (id, owner_id, character_id, title, last_message, message_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
  )
    .bind(id, userId, character.id, character.name, null, timestamp, timestamp)
    .run();

  if (character.greeting) {
    await env.DB.prepare(
      `INSERT INTO messages (id, conversation_id, owner_id, role, content, mood, action, client_id, created_at)
       VALUES (?, ?, ?, 'assistant', ?, 'calm', ?, NULL, ?)`,
    )
      .bind(uid('msg_'), id, userId, character.greeting, firstAction(character.greeting), timestamp)
      .run();
    await env.DB.prepare(
      'UPDATE conversations SET message_count = 1, last_message = ?, updated_at = ? WHERE id = ?',
    )
      .bind(character.greeting.slice(0, 160), timestamp, id)
      .run();
  }

  await ensureRelationship(env, userId, character.id);
  const created = await getConversation(env, id, userId);
  if (!created) throw new Error('Conversation creation failed');
  return created;
}

export function firstAction(content: string): string | null {
  const match = /^\s*\*([^*]{2,80})\*/.exec(content);
  return match ? match[1].trim() : null;
}

export async function touchConversation(
  env: Env,
  conversationId: string,
  lastMessage: string,
): Promise<void> {
  await env.DB.prepare(
    `UPDATE conversations
        SET last_message = ?, message_count = (SELECT COUNT(*) FROM messages WHERE conversation_id = ?), updated_at = ?
      WHERE id = ?`,
  )
    .bind(lastMessage.slice(0, 220), conversationId, now(), conversationId)
    .run();
}
