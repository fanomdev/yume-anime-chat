/** Yume Worker: JSON API, Gemini streaming and static SPA fallback. */
import type { Env, Row } from './env';
import {
  HttpError,
  assertOrigin,
  fail,
  json,
  now,
  rateLimit,
  readJson,
  str,
  uid,
} from './http';
import {
  authenticate,
  clearSessionCookie,
  createSession,
  destroySession,
  hashPassword,
  sessionCookie,
  toUser,
  validatePassword,
  validateUsername,
  verifyPassword,
} from './auth';
import {
  createConversation,
  createCustomCharacter,
  defaultSettings,
  findCharacter,
  findLatestConversation,
  firstAction,
  getConversation,
  getRelationship,
  getSettings,
  listConversations,
  listMessages,
  recordInteraction,
  saveSettings,
  searchCharacters,
  touchConversation,
} from './db';
import {
  affinityDelta,
  buildSystemPrompt,
  detectAction,
  inferMood,
  streamGemini,
  streamOffline,
  suggestionsFor,
  type AiTurn,
} from './ai';
import { searchAniList } from './anilist';
import { getCachedReply, repeatedReplyCacheKey, storeCachedReply } from './cache';
import type {
  AniListCandidate,
  AuthResponse,
  Bootstrap,
  ConversationDetail,
  Message,
  StreamFrame,
} from '../shared/types';

const MAX_MESSAGE = 4000;
const encoder = new TextEncoder();

function sse(frame: StreamFrame): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(frame)}\n\n`);
}

function authFromHeaders(): HeadersInit {
  return { 'cache-control': 'no-store' };
}

async function requireUser(request: Request, env: Env) {
  const auth = await authenticate(request, env);
  if (!auth) fail(401, 'Please sign in to continue.', 'UNAUTHENTICATED');
  return auth;
}

function messageText(content: string): string {
  const trimmed = content.trim();
  if (!trimmed) fail(400, 'Message cannot be empty.', 'EMPTY_MESSAGE', { content: 'Write something first.' });
  if (trimmed.length > MAX_MESSAGE) {
    fail(400, 'Message is too long.', 'MESSAGE_TOO_LONG', { content: `Keep it under ${MAX_MESSAGE} characters.` });
  }
  return trimmed;
}

async function handleBootstrap(request: Request, env: Env): Promise<Response> {
  const auth = await authenticate(request, env);
  const settings = auth ? await getSettings(env, auth.userId) : defaultSettings();
  const body: Bootstrap = {
    user: auth?.user ?? null,
    settings,
    config: { streaming: true, gemini: Boolean(env.GEMINI_API_KEY?.trim()) },
  };
  return json(body, 200, authFromHeaders());
}

async function handleRegister(request: Request, env: Env): Promise<Response> {
  rateLimit(`register:${request.headers.get('cf-connecting-ip') ?? 'local'}`, 10, 300);
  const body = await readJson<Record<string, unknown>>(request);
  const username = validateUsername(body.username);
  const password = validatePassword(body.password);
  const displayName = str(body.displayName).trim().slice(0, 40) || username;

  const existing = await env.DB.prepare('SELECT id FROM users WHERE username = ?').bind(username).first<Row>();
  if (existing) {
    fail(409, 'That username is already taken.', 'USERNAME_TAKEN', { username: 'Already taken.' });
  }

  const id = uid('user_');
  const timestamp = now();
  const passwordHash = await hashPassword(password);
  try {
    await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO users (id, username, display_name, password_hash, avatar_url, created_at, updated_at) VALUES (?, ?, ?, ?, NULL, ?, ?)',
      ).bind(id, username, displayName, passwordHash, timestamp, timestamp),
      env.DB.prepare(
        'INSERT INTO user_settings (user_id, theme, background, accent, font_size, reduced_motion, streaming, updated_at) VALUES (?, ?, ?, ?, ?, 0, 1, ?)',
      ).bind(id, defaultSettings().theme, defaultSettings().background, defaultSettings().accent, defaultSettings().fontSize, timestamp),
    ]);
  } catch (error) {
    if (error instanceof Error && /UNIQUE/i.test(error.message)) {
      fail(409, 'That username is already taken.', 'USERNAME_TAKEN', { username: 'Already taken.' });
    }
    throw error;
  }

  const token = await createSession(env, id);
  const response: AuthResponse = {
    user: { id, username, displayName, avatarUrl: null, createdAt: timestamp },
    settings: await getSettings(env, id),
  };
  return json(response, 201, {
    'set-cookie': sessionCookie(request, token),
    ...authFromHeaders(),
  });
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
  const body = await readJson<Record<string, unknown>>(request);
  const username = str(body.username).trim();
  const password = str(body.password);
  rateLimit(`login:${username.toLowerCase()}:${request.headers.get('cf-connecting-ip') ?? 'local'}`, 12, 300);

  const row = await env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(username).first<Row>();
  if (!row || !(await verifyPassword(password, str(row.password_hash)))) {
    fail(401, 'Incorrect username or password.', 'INVALID_CREDENTIALS');
  }

  const token = await createSession(env, str(row.id));
  const response: AuthResponse = {
    user: toUser(row),
    settings: await getSettings(env, str(row.id)),
  };
  return json(response, 200, {
    'set-cookie': sessionCookie(request, token),
    ...authFromHeaders(),
  });
}

async function handleLogout(request: Request, env: Env): Promise<Response> {
  const auth = await authenticate(request, env);
  if (auth) await destroySession(env, auth.token);
  return json({ ok: true }, 200, {
    'set-cookie': clearSessionCookie(request),
    ...authFromHeaders(),
  });
}

function cleanField(value: unknown, max: number, fallback = ''): string {
  const trimmed = str(value).trim();
  return (trimmed || fallback).slice(0, max);
}

function parsePersonality(value: unknown): string[] {
  const source = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return source
    .map((item) => str(item).trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((item) => item.slice(0, 48));
}

function safeAvatarUrl(value: unknown): string {
  const raw = str(value).trim();
  if (!raw) return '';
  if (raw.startsWith('/')) return raw.slice(0, 500);
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString().slice(0, 500);
  } catch {
    // Fall back to generated artwork rather than emitting an unsafe URL.
  }
  return '';
}

async function handleCreateCharacter(request: Request, env: Env): Promise<Response> {
  const auth = await requireUser(request, env);
  const body = await readJson<Record<string, unknown>>(request);
  const name = cleanField(body.name, 80);
  if (name.length < 1) fail(400, 'Name is required.', 'NAME_REQUIRED', { name: 'Give your character a name.' });
  if (name.length > 80) fail(400, 'Name is too long.', 'NAME_TOO_LONG');

  const description = cleanField(body.description, 1200);
  const tagline = cleanField(body.tagline, 180, description.slice(0, 160));
  const universe = cleanField(body.universe, 120, 'Original');
  const category = cleanField(body.category, 32, 'Custom');
  const personality = parsePersonality(body.personality);
  const created = await createCustomCharacter(env, auth.userId, {
    name,
    universe,
    category,
    avatarUrl: safeAvatarUrl(body.avatarUrl || body.imageUrl),
    tagline,
    description,
    personality,
    appearance: cleanField(body.appearance, 800),
    speakingStyle: cleanField(body.speakingStyle, 300, 'natural, in-character speech'),
    greeting: cleanField(body.greeting, 300, `*meets your eyes* I'm ${name}. What would you like to talk about?`),
    tags: parsePersonality(body.tags).length ? parsePersonality(body.tags) : undefined,
  });
  if (!created) fail(500, 'Could not create character.');
  return json(created, 201);
}

async function handleAniListSearch(request: Request, env: Env, url: URL): Promise<Response> {
  await requireUser(request, env);
  const query = url.searchParams.get('q')?.trim() || '';
  if (!query) return json({ items: [] });
  try {
    const items: AniListCandidate[] = await searchAniList(query.slice(0, 120));
    return json({ items });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'AniList is unavailable.';
    fail(502, `Could not search AniList: ${message}`, 'ANILIST_ERROR');
  }
}

async function handleCharacters(request: Request, env: Env, url: URL): Promise<Response> {
  const auth = await authenticate(request, env);
  const q = url.searchParams.get('q')?.trim() || '';
  const category = url.searchParams.get('category') || 'All';
  const limit = Number(url.searchParams.get('limit') || 60);
  const offset = Number(url.searchParams.get('offset') || 0);
  return json(await searchCharacters(env, { q, category, limit, offset }, auth?.userId ?? null));
}

async function handleCharacter(request: Request, env: Env, idOrSlug: string): Promise<Response> {
  const auth = await authenticate(request, env);
  const character = await findCharacter(env, idOrSlug, auth?.userId ?? null);
  if (!character) fail(404, 'Character not found.', 'NOT_FOUND');
  return json(character);
}

async function handleConversations(request: Request, env: Env): Promise<Response> {
  const auth = await requireUser(request, env);
  return json({ items: await listConversations(env, auth.userId) });
}

async function handleCreateConversation(request: Request, env: Env): Promise<Response> {
  const auth = await requireUser(request, env);
  const body = await readJson<Record<string, unknown>>(request);
  const characterId = str(body.characterId);
  const character = await findCharacter(env, characterId, auth.userId);
  if (!character) fail(404, 'Character not found.', 'NOT_FOUND');
  if (body.new !== true) {
    const existing = await findLatestConversation(env, auth.userId, character.id);
    if (existing) return json(existing, 200);
  }
  const conversation = await createConversation(env, auth.userId, character);
  return json(conversation, 201);
}

async function handleConversationDetail(request: Request, env: Env, conversationId: string): Promise<Response> {
  const auth = await requireUser(request, env);
  const conversation = await getConversation(env, conversationId, auth.userId);
  if (!conversation) fail(404, 'Conversation not found.', 'NOT_FOUND');
  const [messages, relationship] = await Promise.all([
    listMessages(env, conversationId),
    getRelationship(env, auth.userId, conversation.characterId),
  ]);
  const detail: ConversationDetail = {
    conversation,
    messages,
    relationship,
    provider: env.GEMINI_API_KEY?.trim() ? env.GEMINI_MODEL || 'gemini-3.5-flash-lite' : 'local',
  };
  return json(detail, 200, authFromHeaders());
}

async function handleDeleteConversation(request: Request, env: Env, conversationId: string): Promise<Response> {
  const auth = await requireUser(request, env);
  const result = await env.DB.prepare('DELETE FROM conversations WHERE id = ? AND owner_id = ?')
    .bind(conversationId, auth.userId)
    .run();
  if (!result.meta.changes) fail(404, 'Conversation not found.', 'NOT_FOUND');
  return json({ ok: true });
}

async function handleStream(request: Request, env: Env, conversationId: string): Promise<Response> {
  const auth = await requireUser(request, env);
  const body = await readJson<Record<string, unknown>>(request);
  const content = messageText(str(body.content));
  const clientId = str(body.clientId).slice(0, 80) || null;

  const conversation = await getConversation(env, conversationId, auth.userId);
  if (!conversation) fail(404, 'Conversation not found.', 'NOT_FOUND');

  rateLimit(`chat:${auth.userId}`, 30, 60);

  if (clientId) {
    const duplicate = await env.DB.prepare(
      'SELECT id FROM messages WHERE conversation_id = ? AND client_id = ?',
    )
      .bind(conversationId, clientId)
      .first<Row>();
    if (duplicate) fail(409, 'That message was already sent.', 'DUPLICATE_MESSAGE');
  }

  const timestamp = now();
  const userMessageId = uid('msg_');
  await env.DB.prepare(
    `INSERT INTO messages (id, conversation_id, owner_id, role, content, mood, action, client_id, created_at)
     VALUES (?, ?, ?, 'user', ?, NULL, ?, ?, ?)`,
  )
    .bind(userMessageId, conversationId, auth.userId, content, firstAction(content), clientId, timestamp)
    .run();

  const priorMessages = (await listMessages(env, conversationId)).filter((message) => message.id !== userMessageId);
  const history: AiTurn[] = priorMessages.map((message) => ({ role: message.role, content: message.content }));
  const relationship = await getRelationship(env, auth.userId, conversation.characterId);
  const system = buildSystemPrompt(conversation.character, relationship, auth.user.displayName, history, content);
  const repeatCacheKey = env.GEMINI_API_KEY?.trim()
    ? await repeatedReplyCacheKey({
        ownerId: auth.userId,
        characterId: conversation.characterId,
        message: content,
        relationshipLevel: relationship.level,
        displayName: auth.user.displayName,
      })
    : null;
  const cachedReply = repeatCacheKey ? await getCachedReply(env, repeatCacheKey) : null;

  const assistantId = uid('msg_');
  const abort = new AbortController();
  const onAbort = () => abort.abort();
  request.signal.addEventListener('abort', onAbort);

  const userMessage: Message = {
    id: userMessageId,
    conversationId,
    role: 'user',
    content,
    mood: null,
    action: firstAction(content),
    clientId,
    createdAt: timestamp,
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (frame: StreamFrame) => {
        if (closed) return;
        try {
          controller.enqueue(sse(frame));
        } catch {
          closed = true;
        }
      };

      send({ type: 'start', data: { assistantId } });

      let accumulated = '';
      let provider = env.GEMINI_API_KEY?.trim() ? env.GEMINI_MODEL || 'gemini-3.5-flash-lite' : 'local';
      const onDelta = (chunk: string) => {
        accumulated += chunk;
        send({ type: 'delta', data: { text: chunk } });
      };

      try {
        if (cachedReply?.response.trim()) {
          onDelta(cachedReply.response);
          provider = `cache:${cachedReply.provider || 'gemini'}`;
        } else if (env.GEMINI_API_KEY?.trim()) {
          try {
            const result = await streamGemini(env, system, history, content, onDelta, abort.signal);
            provider = result.provider;
            if (accumulated.trim() && repeatCacheKey) {
              await storeCachedReply(
                env,
                repeatCacheKey,
                auth.userId,
                conversation.characterId,
                accumulated.trim(),
                result.provider,
              );
            }
          } catch (error) {
            console.error('Gemini failed, falling back locally', error);
            if (!accumulated.trim()) {
              const result = await streamOffline(
                conversation.character,
                relationship,
                auth.user.displayName,
                content,
                relationship.interactions,
                onDelta,
                abort.signal,
              );
              provider = 'local';
              void result;
            }
          }
        } else {
          await streamOffline(
            conversation.character,
            relationship,
            auth.user.displayName,
            content,
            relationship.interactions,
            onDelta,
            abort.signal,
          );
          provider = 'local';
        }
      } catch (error) {
        console.error('Generation failed', error);
      }

      if (!accumulated.trim()) {
        accumulated = `*stays quiet for a moment* I'm still here, ${auth.user.displayName}. Say that again?`;
        send({ type: 'delta', data: { text: accumulated } });
      }

      const mood = inferMood(accumulated);
      const action = detectAction(accumulated);
      const assistantCreatedAt = now();
      const assistantMessage: Message = {
        id: assistantId,
        conversationId,
        role: 'assistant',
        content: accumulated,
        mood,
        action,
        clientId: null,
        createdAt: assistantCreatedAt,
      };

      try {
        await env.DB.prepare(
          `INSERT INTO messages (id, conversation_id, owner_id, role, content, mood, action, client_id, created_at)
           VALUES (?, ?, ?, 'assistant', ?, ?, ?, NULL, ?)`,
        )
          .bind(assistantId, conversationId, auth.userId, accumulated, mood, action, assistantCreatedAt)
          .run();
        const nextRelationship = await recordInteraction(
          env,
          auth.userId,
          conversation.characterId,
          affinityDelta(content),
          mood,
        );
        await touchConversation(env, conversationId, accumulated);
        send({
          type: 'done',
          data: {
            userMessage,
            assistantMessage,
            relationship: nextRelationship,
            suggestions: suggestionsFor(conversation.character, mood, nextRelationship),
            provider,
          },
        });
      } catch (error) {
        console.error('Failed to persist assistant reply', error);
        send({ type: 'error', data: { error: 'Your reply could not be saved. Please try again.' } });
      }

      closed = true;
      try {
        controller.close();
      } catch {
        // Already closed by a client abort.
      }
      request.signal.removeEventListener('abort', onAbort);
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}

async function handleSettings(request: Request, env: Env): Promise<Response> {
  const auth = await requireUser(request, env);
  if (request.method === 'GET') return json(await getSettings(env, auth.userId));
  const body = await readJson<Record<string, unknown>>(request);
  return json(await saveSettings(env, auth.userId, body as never));
}

async function handleProfile(request: Request, env: Env): Promise<Response> {
  const auth = await requireUser(request, env);
  const body = await readJson<Record<string, unknown>>(request);
  const displayName = str(body.displayName).trim();
  if (!displayName || displayName.length > 40) {
    fail(400, 'Display name must be 1–40 characters.', 'INVALID_DISPLAY_NAME', {
      displayName: '1–40 characters.',
    });
  }
  await env.DB.prepare('UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?')
    .bind(displayName, now(), auth.userId)
    .run();
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(auth.userId).first<Row>();
  return json({ user: row ? toUser(row) : auth.user });
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  assertOrigin(request, env);

  if (!path.startsWith('/api/')) {
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('Yume API is running. Build the frontend with `npm run build`.', {
      headers: { 'content-type': 'text/plain' },
    });
  }

  if (path === '/api/health') return json({ ok: true, name: env.APP_NAME || 'Yume' });
  if (path === '/api/bootstrap' && method === 'GET') return handleBootstrap(request, env);
  if (path === '/api/auth/register' && method === 'POST') return handleRegister(request, env);
  if (path === '/api/auth/login' && method === 'POST') return handleLogin(request, env);
  if (path === '/api/auth/logout' && method === 'POST') return handleLogout(request, env);
  if (path === '/api/characters' && method === 'GET') return handleCharacters(request, env, url);
  if (path === '/api/characters' && method === 'POST') return handleCreateCharacter(request, env);
  if (path === '/api/conversations' && method === 'GET') return handleConversations(request, env);
  if (path === '/api/conversations' && method === 'POST') return handleCreateConversation(request, env);
  if (path === '/api/settings' && (method === 'GET' || method === 'PATCH')) return handleSettings(request, env);
  if (path === '/api/profile' && method === 'PATCH') return handleProfile(request, env);
  if (path === '/api/anilist/search' && method === 'GET') return handleAniListSearch(request, env, url);

  const characterMatch = /^\/api\/characters\/([^/]+)$/.exec(path);
  if (characterMatch && method === 'GET') return handleCharacter(request, env, decodeURIComponent(characterMatch[1]));

  const streamMatch = /^\/api\/conversations\/([^/]+)\/stream$/.exec(path);
  if (streamMatch && method === 'POST') return handleStream(request, env, decodeURIComponent(streamMatch[1]));

  const conversationMatch = /^\/api\/conversations\/([^/]+)$/.exec(path);
  if (conversationMatch) {
    const id = decodeURIComponent(conversationMatch[1]);
    if (method === 'GET') return handleConversationDetail(request, env, id);
    if (method === 'DELETE') return handleDeleteConversation(request, env, id);
  }

  fail(404, 'Endpoint not found.', 'NOT_FOUND');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await route(request, env);
    } catch (error) {
      if (error instanceof HttpError) {
        return json({ error: error.message, code: error.code, fields: error.fields }, error.status);
      }
      console.error('Unhandled error', error);
      return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  },
};
