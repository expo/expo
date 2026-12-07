#!/usr/bin/env node
// Lists the web-platform-tests fetch files that `tests/FetchWPT.ts` runs.
// Usage: node scripts/generate-fetch-wpt-manifest.mjs <path to a wpt checkout>

import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const TEST_ROOTS = ['fetch/api', 'fetch/http-cache', 'fetch/range', 'fetch/stale-while-revalidate'];
// wptserve runs these only over HTTP/2, which the local server setup does not start.
const EXCLUDED = /\.h2\.any\.js$/;

const wptRoot = process.argv[2];
if (!wptRoot) {
  console.error('Pass the path to a web-platform-tests checkout as the first argument.');
  process.exit(1);
}

const commit = execFileSync('git', ['-C', wptRoot, 'rev-parse', 'HEAD'], {
  encoding: 'utf8',
}).trim();
const tests = TEST_ROOTS.flatMap((testRoot) =>
  readdirSync(path.join(wptRoot, testRoot), { recursive: true })
    .filter((file) => file.endsWith('.any.js') && !EXCLUDED.test(file))
    .map((file) => `/${testRoot}/${file.split(path.sep).join('/')}`)
).sort();

const outputPath = path.join(import.meta.dirname, '../tests/fetch-wpt/manifest.json');
writeFileSync(outputPath, JSON.stringify({ wptCommit: commit, tests }, null, 2) + '\n');
console.log(`Wrote ${tests.length} tests at ${commit} to ${outputPath}`);
