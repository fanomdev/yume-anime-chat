#!/usr/bin/env node
/**
 * `wrangler dev` refuses to start when the assets directory is missing.
 * During development Vite serves the SPA on :5173, so a placeholder is enough.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

if (!existsSync('dist')) {
  mkdirSync('dist', { recursive: true });
  writeFileSync(
    'dist/index.html',
    '<!doctype html><meta charset="utf-8"><title>Yume dev</title><p>Run the Vite dev server on http://localhost:5173</p>\n',
  );
}
