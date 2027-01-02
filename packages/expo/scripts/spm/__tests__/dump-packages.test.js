'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const helper = path.join(__dirname, '..', 'dump-packages.js');

// A `swift` on PATH that prints a manifest named after the package path, fails for a path
// ending in "broken", and answers late for a path ending in "slow".
function fakeSwiftDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-spm-fake-swift-'));
  fs.writeFileSync(
    path.join(dir, 'swift'),
    [
      '#!/bin/sh',
      'root="$3"',
      'case "$root" in',
      '  *broken) echo "error: Invalid manifest" >&2; exit 1 ;;',
      '  *slow) sleep 0.3 ;;',
      'esac',
      'printf \'{"name":"%s"}\' "$(basename "$root")"',
      '',
    ].join('\n'),
    { mode: 0o755 }
  );
  return dir;
}

function runHelper(roots) {
  const result = spawnSync(process.execPath, [helper], {
    input: JSON.stringify(roots),
    encoding: 'utf8',
    env: { ...process.env, PATH: `${fakeSwiftDir()}${path.delimiter}${process.env.PATH}` },
  });
  expect(result.status).toBe(0);
  return JSON.parse(result.stdout);
}

it('prints each root with its JSON or its error, in input order', () => {
  const roots = ['/modules/slow', '/modules/broken', '/modules/expo-haptics'];
  const results = runHelper(roots);
  expect(results.map((result) => result.root)).toEqual(roots);
  expect(results[0]).toEqual({ root: roots[0], json: '{"name":"slow"}' });
  expect(results[1]).toEqual({
    root: roots[1],
    error: expect.objectContaining({ code: 1, stderr: 'error: Invalid manifest\n' }),
  });
  expect(results[2]).toEqual({ root: roots[2], json: '{"name":"expo-haptics"}' });
});
