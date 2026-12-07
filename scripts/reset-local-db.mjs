#!/usr/bin/env node
/**
 * Wipe the local D1 database and rebuild it from migrations + seed.
 * Usage: npm run db:reset
 */
import { rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const run = (args) => {
  const result = spawnSync('npx', ['wrangler', ...args], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

console.log('• Removing local D1 state…');
rmSync('.wrangler/state', { recursive: true, force: true });

console.log('• Applying migrations…');
run(['d1', 'migrations', 'apply', 'yume-db', '--local']);

console.log('• Seeding characters…');
run(['d1', 'execute', 'yume-db', '--local', '--file=./migrations/0002_seed.sql']);

console.log('\nLocal database rebuilt.');
