import assert from 'node:assert/strict';
import path from 'node:path';
import { it } from 'node:test';
import { isDeepStrictEqual } from 'node:util';

import { getExpoRepositoryRootDir } from '../Directories';
import { DIRECT_BUILD_STAND_INS } from './CheckedInManifest';

type PluginStandIns = Record<string, { packageName: string; productName: string }>;

const { HEADERS_STAND_INS, RN_LIBRARY_PLACEHOLDERS } = require(
  path.join(getExpoRepositoryRootDir(), 'packages/expo/scripts/spm/direct.js')
) as { HEADERS_STAND_INS: PluginStandIns; RN_LIBRARY_PLACEHOLDERS: PluginStandIns };

it('lists the same headers stand-ins as the SwiftPM plugin', () => {
  const pluginRows: Record<string, Record<string, string>> = Object.fromEntries([
    ...Object.entries(HEADERS_STAND_INS).map(([name, { packageName, productName }]) => [
      name.toLowerCase(),
      { [name]: `${packageName}/${productName}` },
    ]),
    ...Object.entries(RN_LIBRARY_PLACEHOLDERS).map(([name, { productName }]) => [
      name.toLowerCase(),
      { [name]: productName },
    ]),
  ]);
  // React Native's own xcframeworks package provides React's headers, so the plugin has no
  // stand-in for it.
  const { xcframeworks: _reactHeaders, ...toolsRows } = DIRECT_BUILD_STAND_INS;

  const problems = [
    ...Object.entries(pluginRows).flatMap(([identity, row]) => {
      if (!Object.hasOwn(toolsRows, identity)) {
        return `${Object.keys(row)} is in direct.js but not in DIRECT_BUILD_STAND_INS`;
      }
      return isDeepStrictEqual(toolsRows[identity], row)
        ? []
        : `${identity}: DIRECT_BUILD_STAND_INS has ${JSON.stringify(toolsRows[identity])}, direct.js has ${JSON.stringify(row)}`;
    }),
    ...Object.entries(toolsRows)
      .filter(([identity]) => !Object.hasOwn(pluginRows, identity))
      .map(([, row]) => `${Object.keys(row)} is in DIRECT_BUILD_STAND_INS but not in direct.js`),
  ];
  assert.deepEqual(problems, []);
});
