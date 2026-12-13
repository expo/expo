import { transform } from '@swc/core';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  decodeVlqSegment,
  encodeVlqSegment,
  moveStatementsOffCommentLines,
} from './commentStatementLines.js';

// Shaped like expo-notifications' NotificationPermissions.types.ts: every export has a doc comment.
// https://github.com/expo/expo/issues/55083
const SOURCE = `import type { PermissionResponse } from 'expo';

/**
 * @platform ios
 * */
export enum IosAuthorizationStatus {
  NOT_DETERMINED = 0,
  AUTHORIZED = 2,
}

/** Single-line doc. */
export const DEFAULT_STATUS = IosAuthorizationStatus.NOT_DETERMINED;

export interface Status extends PermissionResponse {
  status: IosAuthorizationStatus;
}
`;

async function swc(source) {
  return transform(source, {
    filename: 'NotificationPermissions.types.ts',
    isModule: 'unknown',
    sourceMaps: true,
    module: { type: 'es6' },
    jsc: { target: 'esnext', parser: { syntax: 'typescript' } },
  });
}

// Absolute [generatedLine, generatedColumn, source, originalLine, originalColumn] per mapping.
function decodeMappings(map) {
  const result = [];
  const state = [0, 0, 0, 0];
  JSON.parse(map)
    .mappings.split(';')
    .forEach((line, generatedLine) => {
      let generatedColumn = 0;
      for (const segment of line ? line.split(',') : []) {
        const values = decodeVlqSegment(segment);
        generatedColumn += values[0];
        if (values.length >= 4) {
          state[0] += values[1];
          state[1] += values[2];
          state[2] += values[3];
          result.push([generatedLine, generatedColumn, state[0], state[1], state[2]]);
        }
      }
    });
  return result;
}

test('SWC output puts doc-commented exports on the comment line, so ESM detection fails', async () => {
  const { code } = await swc(SOURCE);
  assert.match(code, /\*\/ export var IosAuthorizationStatus/);
  // The ES module check from eslint-module-utils, used by eslint-plugin-import.
  assert.equal(/(^|[;})])\s*(export|import)((\s+\w)|(\s*[{*=]))|import\(/m.test(code), false);
});

test('moves exports after a block comment onto their own line', async () => {
  const result = await swc(SOURCE);
  const { code } = moveStatementsOffCommentLines(result.code, result.map);

  assert.match(code, /^ \* \*\/\nexport var IosAuthorizationStatus = /m);
  assert.match(code, /^\/\*\* Single-line doc\. \*\/\nexport const DEFAULT_STATUS = /m);
  assert.equal(/(^|[;})])\s*(export|import)((\s+\w)|(\s*[{*=]))|import\(/m.test(code), true);
  assert.equal(code.replace(/\*\/\n(export|import)/g, '*/ $1'), result.code);
});

test('keeps every source map entry pointing at the same original position', async () => {
  const result = await swc(SOURCE);
  const { code, map } = moveStatementsOffCommentLines(result.code, result.map);

  // Where each original generated position ends up after the line breaks are inserted.
  const before = result.code.split('\n');
  const breaks = [];
  before.forEach((line, index) => {
    const match = /^([ \t]*(?:\/\*|\*)[^\n]*\*\/) (?=(?:export|import)\b)/.exec(line);
    if (match) breaks.push([index, match[1].length]);
  });
  assert.equal(breaks.length, 2);
  const relocate = ([line, column, ...original]) => {
    const linesAdded = breaks.filter(([breakLine]) => breakLine < line).length;
    const split = breaks.find(([breakLine]) => breakLine === line);
    if (split && column > split[1]) {
      return [line + linesAdded + 1, column - split[1] - 1, ...original];
    }
    return [line + linesAdded, column, ...original];
  };

  assert.deepEqual(decodeMappings(map), decodeMappings(result.map).map(relocate));

  // The moved `export` maps back to the `export enum` line in the source.
  const exportLine = code
    .split('\n')
    .findIndex((line) => line.startsWith('export var IosAuthorizationStatus'));
  const sourceLine = SOURCE.split('\n').findIndex((line) =>
    line.startsWith('export enum IosAuthorizationStatus')
  );
  const mapping = decodeMappings(map).find(([line, column]) => line === exportLine && column === 0);
  assert.deepEqual(mapping.slice(3), [sourceLine, 0]);
});

test('leaves other code unchanged', () => {
  const code = 'const text = "/* x */ export";\n/* note */ const y = 1;\nexport { y };\n';
  const map = JSON.stringify({
    version: 3,
    sources: ['a.ts'],
    names: [],
    mappings: 'AAAA;AACA;AACA',
  });
  assert.deepEqual(moveStatementsOffCommentLines(code, map), { code, map });
});

test('VLQ segments round-trip', () => {
  for (const values of [[0], [0, 0, 0, 0], [16, -1, 1234, -98765], [1, 0, 2, 3, 4]]) {
    assert.deepEqual(decodeVlqSegment(encodeVlqSegment(values)), values);
  }
  assert.deepEqual(decodeVlqSegment('AAgBC'), [0, 0, 16, 1]);
});
