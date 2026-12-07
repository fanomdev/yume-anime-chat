/** Small HTTP, cookie, crypto and rate-limit helpers for the Worker. */

export class HttpError extends Error {
  status: number;
  code?: string;
  fields?: Record<string, string>;

  constructor(status: number, message: string, code?: string, fields?: Record<string, string>) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export function fail(status: number, message: string, code?: string, fields?: Record<string, string>): never {
  throw new HttpError(status, message, code, fields);
}

export function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  const merged = new Headers(headers);
  merged.set('content-type', 'application/json; charset=utf-8');
  merged.set('cache-control', 'no-store');
  return new Response(JSON.stringify(data), { status, headers: merged });
}

export async function readJson<T = Record<string, unknown>>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    return fail(400, 'Request body must be valid JSON', 'INVALID_JSON');
  }
}

export function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : value == null ? fallback : String(value);
}

export function num(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function bool(value: unknown): boolean {
  return value === 1 || value === true || value === '1';
}

export function uid(prefix = ''): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const random = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}${Date.now().toString(36)}_${random}`;
}

export function now(): string {
  return new Date().toISOString();
}

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256(value: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

export function randomToken(bytes = 32): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ---------------------------------- cookies --------------------------------- */

export function parseCookies(request: Request): Record<string, string> {
  const out: Record<string, string> = {};
  const header = request.headers.get('cookie');
  if (!header) return out;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const raw = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(raw);
    } catch {
      out[key] = raw;
    }
  }
  return out;
}

export interface CookieOptions {
  maxAge?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Lax' | 'Strict' | 'None';
  path?: string;
}

export function cookie(name: string, value: string, options: CookieOptions = {}): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  parts.push(`Path=${options.path ?? '/'}`);
  parts.push(`SameSite=${options.sameSite ?? 'Lax'}`);
  if (options.httpOnly !== false) parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

export function isHttps(request: Request): boolean {
  const url = new URL(request.url);
  return (
    url.protocol === 'https:' ||
    (request.headers.get('x-forwarded-proto') ?? '').split(',')[0].trim() === 'https'
  );
}

/* ---------------------------------- origin ---------------------------------- */

export function allowedOrigins(env: { APP_URL?: string; ALLOWED_ORIGINS?: string }): Set<string> {
  const origins = new Set<string>();
  const configured = [env.APP_URL ?? '', env.ALLOWED_ORIGINS ?? ''].join(' ').split(/[\s,]+/);
  for (const value of configured) {
    const origin = value.trim().replace(/\/+$/, '');
    if (origin) origins.add(origin);
  }

  // Both currently assigned Vercel production aliases. Additional preview,
  // branch or custom domains can be supplied through ALLOWED_ORIGINS.
  origins.add('https://asdasd-asd-b44e.vercel.app');
  origins.add('https://yume-anime-chat-asd-b44e.vercel.app');
  origins.add('https://asdasd-six-amber.vercel.app');

  // Local development only.
  origins.add('http://localhost:5173');
  origins.add('http://127.0.0.1:5173');
  origins.add('http://localhost:8787');
  origins.add('http://127.0.0.1:8787');
  return origins;
}

export function assertOrigin(request: Request, env: { APP_URL?: string }): void {
  if (request.method === 'GET' || request.method === 'HEAD') return;
  const origin = request.headers.get('origin');
  if (!origin) return; // same-origin fetches may omit it; cookies are SameSite=Lax.
  const normalized = origin.replace(/\/+$/, '');
  if (allowedOrigins(env).has(normalized)) return;
  fail(403, 'Request origin is not allowed', 'ORIGIN_FORBIDDEN');
}

/* -------------------------------- rate limit -------------------------------- */

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

/** Best-effort per-isolate limiter. Good enough for a personal deployment. */
export function rateLimit(key: string, limit: number, windowSec = 60): void {
  const current = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= current) {
    buckets.set(key, { count: 1, resetAt: current + windowSec * 1000 });
    if (buckets.size > 2000) {
      for (const [k, v] of buckets) if (v.resetAt <= current) buckets.delete(k);
    }
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) fail(429, 'Too many requests. Take a breath and try again.', 'RATE_LIMITED');
}
