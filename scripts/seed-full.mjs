#!/usr/bin/env node
/**
 * Seed the complete AniPersonaCaps roster (50,653 characters) in chunks.
 * Usage:
 *   npm run seed:full              # local D1
 *   node scripts/seed-full.mjs --remote
 */
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const remote = process.argv.includes('--remote');
const files = readdirSync('full-seed')
  .filter((name) => name.startsWith('part-') && name.endsWith('.sql'))
  .sort();

if (files.length === 0) {
  console.error('No seed parts found. Run: python3 scripts/build_full_roster.py --metadata <metadata.jsonl>');
  process.exit(1);
}

console.log(`Seeding ${files.length} parts ${remote ? 'to remote' : 'to local'} D1…`);
for (let i = 0; i < files.length; i += 1) {
  const args = ['wrangler', 'd1', 'execute', 'yume-db', '--file=full-seed/' + files[i]];
  if (remote) args.push('--remote');
  const result = spawnSync('npx', args, { stdio: 'pipe', encoding: 'utf8', shell: process.platform === 'win32' });
  if (result.status !== 0) {
    console.error(`Failed on ${files[i]}:\n${result.stdout}\n${result.stderr}`);
    process.exit(result.status ?? 1);
  }
  process.stdout.write(`\r  ${i + 1}/${files.length} parts`);
}
console.log('\nDone.');
