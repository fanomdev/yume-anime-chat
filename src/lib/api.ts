/** Typed fetch + SSE client. Cookies are HttpOnly, so every call sends credentials. */

export class ApiError extends Error {
  status: number;
  code?: string;
  fields?: Record<string, string>;

  constructor(message: string, status: number, code?: string, fields?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function errorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'error' in body) {
    const value = (body as { error?: unknown }).error;
    if (typeof value === 'string' && value) return value;
  }
  return fallback;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init.body instanceof FormData ? {} : { 'content-type': 'application/json' }),
      ...(init.headers || {}),
    },
  });
  const body = await parseBody(response);
  if (!response.ok) {
    const record = (body || {}) as Record<string, unknown>;
    throw new ApiError(
      errorMessage(body, `Request failed (${response.status})`),
      response.status,
      typeof record.code === 'string' ? record.code : undefined,
      record.fields && typeof record.fields === 'object'
        ? (record.fields as Record<string, string>)
        : undefined,
    );
  }
  return body as T;
}

export interface StreamHandlers {
  onStart?: (data: { assistantId: string }) => void;
  onDelta?: (text: string) => void;
  onDone?: (data: any) => void;
  onError?: (message: string) => void;
}

export interface StreamHandle {
  abort(): void;
  done: Promise<void>;
}

function stream(path: string, body: unknown, handlers: StreamHandlers): StreamHandle {
  const controller = new AbortController();
  const done = (async () => {
    try {
      const response = await fetch(path, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
        signal: controller.signal,
      });

      if (!response.ok) {
        const raw = await parseBody(response);
        handlers.onError?.(errorMessage(raw, `Request failed (${response.status})`));
        return;
      }
      if (!response.body) {
        handlers.onError?.('Streaming is not supported by this browser.');
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const handleFrame = (frame: string) => {
        const data = frame
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).replace(/^ /, ''))
          .join('\n')
          .trim();
        if (!data) return;
        let parsed: { type?: string; data?: any } | null = null;
        try {
          parsed = JSON.parse(data);
        } catch {
          handlers.onDelta?.(data);
          return;
        }
        if (!parsed?.type) return;
        if (parsed.type === 'start') handlers.onStart?.(parsed.data);
        else if (parsed.type === 'delta') handlers.onDelta?.(String(parsed.data?.text ?? ''));
        else if (parsed.type === 'done') handlers.onDone?.(parsed.data);
        else if (parsed.type === 'error') handlers.onError?.(String(parsed.data?.error ?? 'Generation failed'));
      };

      for (;;) {
        const { value, done: finished } = await reader.read();
        if (value) buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf('\n\n');
        while (boundary >= 0) {
          handleFrame(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf('\n\n');
        }
        if (finished) break;
      }
      if (buffer.trim()) handleFrame(buffer);
    } catch (error) {
      if (controller.signal.aborted) return;
      handlers.onError?.(error instanceof Error ? error.message : 'The connection dropped.');
    }
  })();

  return { abort: () => controller.abort(), done };
}

export const api = {
  get<T>(path: string): Promise<T> {
    return request<T>(path, { method: 'GET' });
  },
  post<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, {
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  },
  patch<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, {
      method: 'PATCH',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  },
  del<T>(path: string): Promise<T> {
    return request<T>(path, { method: 'DELETE' });
  },
  stream,
};
