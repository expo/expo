import fs from 'fs-extra';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import path from 'path';
import { glob } from 'tinyglobby';

import { getExpoRepositoryRootDir } from '../Directories';

// Each fragment is #include'd inside the @implementation blocks of the .mm files that share its
// methods. As a public header, explicit-module PCM generation parses it standalone and fails
// (missing @implementation context, unresolved `react::` names).
const FRAGMENTS = [
  {
    name: 'SwiftUIVirtualViewSharedImpl+Private.h',
    dir: 'ios/ExpoModulesCoreObjC/Core/Views/SwiftUI',
    includers: ['SwiftUIVirtualViewObjC.mm', 'SwiftUIVirtualViewObjCDev.mm'],
  },
  {
    name: 'ExpoSwiftUIViewSharedImpl+Private.h',
    dir: 'ios/ExpoModulesCoreObjC/Fabric/v2',
    includers: ['ExpoSwiftUIViewObjC.mm'],
  },
];

describe('expo-modules-core header layout', () => {
  const packageRoot = path.join(getExpoRepositoryRootDir(), 'packages/expo-modules-core');

  for (const fragment of FRAGMENTS) {
    it(`keeps ${fragment.name} beside the files that include it`, async () => {
      const fragmentDir = path.join(packageRoot, fragment.dir);
      assert.ok(await fs.pathExists(path.join(fragmentDir, fragment.name)));
      for (const includer of fragment.includers) {
        const source = await fs.readFile(path.join(fragmentDir, includer), 'utf8');
        assert.match(source, new RegExp(`#include "${fragment.name.replace('+', '\\+')}"`));
      }
    });
  }

  it('keeps the @implementation fragment headers out of every public include folder', async () => {
    const publicHeaders = await glob('**/include/**/*.h', {
      cwd: packageRoot,
      ignore: ['**/node_modules/**', '**/.build/**'],
    });
    assert.ok(publicHeaders.length > 0);
    const fragmentNames = FRAGMENTS.map((fragment) => fragment.name);
    assert.deepEqual(
      publicHeaders.filter((header) => fragmentNames.includes(path.basename(header))),
      []
    );
  });
});
