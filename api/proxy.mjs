/**
 * Vercel reverse proxy for a separately deployed Cloudflare Worker API.
 *
 * Required Vercel environment variable:
 *   CF_WORKER_URL=https://your-worker.workers.dev
 *
 * The frontend keeps calling same-origin /api/*. This function forwards method,
 * query, headers, body, Set-Cookie and streaming (SSE) responses unchanged.
 */
export const config = { api: { bodyParser: false } };

const HOP_BY_HOP = new Set([
  'connection',
  'content-length',
  'host',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

const STRIP_RESPONSE_HEADERS = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'keep-alive',
  'transfer-encoding',
]);

function targetBase() {
  const value = process.env.CF_WORKER_URL || process.env.CLOUDFLARE_WORKER_URL || '';
  return value.replace(/\/+$/, '');
}

function incomingUrl(req) {
  const raw = req.url || '/api';
  const queryIndex = raw.indexOf('?');
  let path = queryIndex >= 0 ? raw.slice(0, queryIndex) : raw;
  const params = new URLSearchParams(queryIndex >= 0 ? raw.slice(queryIndex + 1) : '');

  // vercel.json routes nested API requests to /api with __vercel_path.
  let rewrittenPath = params.get('__vercel_path') || '';
  if (!rewrittenPath && req.query?.__vercel_path) {
    rewrittenPath = Array.isArray(req.query.__vercel_path)
      ? req.query.__vercel_path.join('/')
      : String(req.query.__vercel_path);
  }
  params.delete('__vercel_path');
  if (rewrittenPath) path = `/api/${rewrittenPath.replace(/^\/+/, '')}`;

  if (!path.startsWith('/api')) path = `/api${path}`;
  const queryString = params.toString();
  return { path, query: queryString ? `?${queryString}` : '' };
}

async function readBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) return req.body;
    if (typeof req.body === 'string') return req.body;
    return JSON.stringify(req.body);
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

function responseHeaders(upstream, res) {
  const setCookie =
    typeof upstream.headers.getSetCookie === 'function'
      ? upstream.headers.getSetCookie()
      : upstream.headers.get('set-cookie')
        ? [upstream.headers.get('set-cookie')]
        : [];

  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (STRIP_RESPONSE_HEADERS.has(lower) || lower === 'set-cookie') return;
    res.setHeader(key, value);
  });
  if (setCookie.length) res.setHeader('Set-Cookie', setCookie);
}

export default async function handler(req, res) {
  const base = targetBase();
  if (!base) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'CF_WORKER_URL is not configured.', code: 'WORKER_URL_MISSING' }));
    return;
  }

  const { path, query } = incomingUrl(req);
  const upstreamUrl = `${base}${path}${query}`;
  const headers = {};
  for (const [key, value] of Object.entries(req.headers || {})) {
    if (HOP_BY_HOP.has(key.toLowerCase()) || value === undefined) continue;
    headers[key] = Array.isArray(value) ? value.join(', ') : value;
  }

  // Let the Cloudflare Worker verify this against its own APP_URL.
  headers['x-forwarded-proto'] = 'https';

  let upstream;
  try {
    upstream = await fetch(upstreamUrl, {
      method: req.method,
      headers,
      body: await readBody(req),
      redirect: 'manual',
    });
  } catch (error) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Could not reach the Cloudflare Worker.', code: 'BAD_GATEWAY' }));
    return;
  }

  res.statusCode = upstream.status;
  responseHeaders(upstream, res);

  if (!upstream.body) {
    res.end();
    return;
  }

  try {
    const reader = upstream.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
      if (typeof res.flush === 'function') res.flush();
    }
  } catch {
    // The upstream request failed mid-response; close cleanly.
  }
  res.end();
}
