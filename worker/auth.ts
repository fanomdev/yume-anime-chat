/** Password hashing, cookie sessions and request authentication. */
import type { Env, Row } from './env';
import type { User } from '../shared/types';
import { cookie, fail, isHttps, now, parseCookies, randomToken, sha256, str } from './http';

export const SESSION_COOKIE = 'yume_session';
const SESSION_DAYS = 30;
const PBKDF2_ITERATIONS = 100_000;

export interface AuthResult {
  userId: string;
  user: User;
  token: string;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(value: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(Math.floor(value.length / 2)));
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function deriveBits(password: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(saltHex), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return toHex(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const saltHex = toHex(salt.buffer);
  return `${saltHex}:${await deriveBits(password, saltHex)}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored || stored.indexOf(':') < 1) return false;
  const [saltHex, expected] = stored.split(':');
  if (!/^[0-9a-f]+$/.test(saltHex) || !/^[0-9a-f]+$/.test(expected)) return false;
  try {
    return constantTimeEqual(await deriveBits(password, saltHex), expected);
  } catch {
    return false;
  }
}

export function toUser(row: Row): User {
  return {
    id: str(row.id),
    username: str(row.username),
    displayName: str(row.display_name, str(row.username)),
    avatarUrl: typeof row.avatar_url === 'string' ? row.avatar_url : null,
    createdAt: str(row.created_at),
  };
}

export function validateUsername(value: unknown): string {
  const username = str(value).trim();
  if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
    fail(400, 'Username must be 3–24 characters: letters, numbers or underscore.', 'INVALID_USERNAME', {
      username: 'Use 3–24 letters, numbers or underscores.',
    });
  }
  return username;
}

export function validatePassword(value: unknown): string {
  const password = str(value);
  if (password.length < 8) {
    fail(400, 'Password must be at least 8 characters.', 'INVALID_PASSWORD', {
      password: 'At least 8 characters.',
    });
  }
  if (password.length > 200) {
    fail(400, 'Password is too long.', 'INVALID_PASSWORD', { password: 'At most 200 characters.' });
  }
  return password;
}

export function sessionCookie(request: Request, token: string): string {
  return cookie(SESSION_COOKIE, token, { maxAge: SESSION_DAYS * 24 * 60 * 60, secure: isHttps(request) });
}

export function clearSessionCookie(request: Request): string {
  return cookie(SESSION_COOKIE, '', { maxAge: 0, secure: isHttps(request) });
}

export async function createSession(env: Env, userId: string): Promise<string> {
  const token = randomToken(32);
  const timestamp = now();
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
  )
    .bind(await sha256(token), userId, timestamp, new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString())
    .run();
  return token;
}

export async function authenticate(request: Request, env: Env): Promise<AuthResult | null> {
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT u.*, s.expires_at AS session_expires
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`,
  )
    .bind(await sha256(token))
    .first<Row>();
  if (!row) return null;
  if (Date.parse(str(row.session_expires)) <= Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    return null;
  }
  return { userId: str(row.id), user: toUser(row), token };
}

export async function destroySession(env: Env, token: string): Promise<void> {
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
}
