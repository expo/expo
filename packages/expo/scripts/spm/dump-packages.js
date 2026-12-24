/**
 * Runs `swift package dump-package` for the module roots read as a JSON array from stdin,
 * several at a time, and prints `[{ root, json } | { root, error }]` in input order.
 * `runDumpPackages` in cli.js spawns it, because RN invokes the plugin synchronously.
 */

'use strict';

const { execFile } = require('child_process');
const os = require('os');

const MAX_BUFFER = 64 * 1024 * 1024;

function dump(root) {
  return new Promise((resolve) => {
    execFile(
      'swift',
      ['package', '--package-path', root, 'dump-package'],
      { encoding: 'utf8', maxBuffer: MAX_BUFFER },
      (error, stdout, stderr) => {
        if (error == null) {
          resolve({ root, json: stdout });
        } else {
          resolve({ root, error: { code: error.code, stderr, message: error.message } });
        }
      }
    );
  });
}

async function main() {
  const roots = JSON.parse(require('fs').readFileSync(0, 'utf8'));
  const results = new Array(roots.length);
  let next = 0;
  const worker = async () => {
    while (next < roots.length) {
      const index = next++;
      results[index] = await dump(roots[index]);
    }
  };
  const concurrency = Math.min(roots.length, os.availableParallelism());
  await Promise.all(Array.from({ length: concurrency }, worker));
  process.stdout.write(JSON.stringify(results));
}

main();
