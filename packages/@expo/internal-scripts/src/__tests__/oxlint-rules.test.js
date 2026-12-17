import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

/**
 * @param {string} rule
 * @param {string} source
 * @returns {{ code: string, message: string }[]}
 */
function lint(rule, source) {
  const dir = mkdtempSync(join(tmpdir(), 'expo-oxlint-'));
  try {
    const config = join(dir, '.oxlintrc.json');
    const file = join(dir, 'fixture.ts');
    writeFileSync(
      config,
      JSON.stringify({
        categories: { correctness: 'off' },
        jsPlugins: [join(import.meta.dirname, '../../oxlint-rules/index.js')],
        rules: { [rule]: 'warn' },
      })
    );
    writeFileSync(file, source);
    const output = execFileSync('oxlint', ['-c', config, '-f', 'json', file], { encoding: 'utf8' });
    return JSON.parse(output).diagnostics;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('expo/no-restricted-require reports restricted packages and subpaths', () => {
  const diagnostics = lint(
    'expo/no-restricted-require',
    `
    require('lodash');
    require('metro-config/src/defaults');
  `
  );
  assert.equal(diagnostics.length, 2);
  for (const { code } of diagnostics) {
    assert.equal(code, 'expo(no-restricted-require)');
  }
  assert.ok(diagnostics.some(({ message }) => message.includes('lodash/isMatch')));
  assert.ok(diagnostics.some(({ message }) => message.includes('@expo/metro-config')));
});

test('expo/no-restricted-require allows alternatives and ignores dynamic or locally bound calls', () => {
  const diagnostics = lint(
    'expo/no-restricted-require',
    `
    require('lodash/isMatch');
    require('@expo/metro-config');
    require('./glob');
    require(name);
    loader.require('lodash');
    function load(require: Loader) { return require('lodash'); }
  `
  );
  assert.deepEqual(diagnostics, []);
});
