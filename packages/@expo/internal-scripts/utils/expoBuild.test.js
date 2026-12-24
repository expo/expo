import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const packageRoot = path.resolve(import.meta.dirname, '..');
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');

test('a build in Turbo does not hide type errors from `tsc -b`', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-build-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'package.json'), '{ "name": "fixture", "version": "1.0.0" }');
  fs.writeFileSync(path.join(root, 'src/index.ts'), `export const value: number = 'text';\n`);
  fs.writeFileSync(
    path.join(root, 'tsconfig.json'),
    JSON.stringify({
      extends: path.join(packageRoot, 'tsconfig.base.json'),
      compilerOptions: { composite: true, noEmit: true, rootDir: './src', types: [] },
      include: ['./src'],
    })
  );

  const build = spawnSync(process.execPath, [path.join(packageRoot, 'bin/expo-build'), 'src'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, TURBO_HASH: 'hash' },
  });
  assert.equal(build.status, 0, build.stderr);
  assert.ok(fs.existsSync(path.join(root, 'build/index.d.ts')));

  const typecheck = spawnSync(process.execPath, [tsc, '-b'], { cwd: root, encoding: 'utf8' });
  assert.notEqual(typecheck.status, 0);
  assert.match(typecheck.stdout, /TS2322/);
});
