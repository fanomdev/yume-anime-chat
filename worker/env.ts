/** Cloudflare bindings and secrets for Yume. */
export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  APP_URL?: string;
  APP_NAME?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

export type Row = Record<string, unknown>;

export interface RouteContext {
  request: Request;
  env: Env;
  url: URL;
  params: Record<string, string>;
  user: import('../shared/types').User;
  userId: string;
}
