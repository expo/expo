import fs from 'fs-extra';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import path from 'path';
import { glob } from 'tinyglobby';

import { getExpoRepositoryRootDir } from '../Directories';

const FRAGMENT = 'SwiftUIVirtualViewSharedImpl+Private.h';

// The fragment is #include'd inside the @implementation blocks of the SwiftUIVirtualView .mm
// files. As a public header, explicit-module PCM generation parses it standalone and fails
// (missing @implementation context, unresolved `react::` names). See PR #44118.
describe('expo-modules-core header layout', () => {
  const packageRoot = path.join(getExpoRepositoryRootDir(), 'packages/expo-modules-core');

  it('keeps the @implementation fragment header beside the files that include it', async () => {
    const fragmentDir = path.join(packageRoot, 'ios/ExpoModulesCoreObjC/Core/Views/SwiftUI');
    assert.ok(await fs.pathExists(path.join(fragmentDir, FRAGMENT)));
    for (const includer of ['SwiftUIVirtualViewObjC.mm', 'SwiftUIVirtualViewObjCDev.mm']) {
      const source = await fs.readFile(path.join(fragmentDir, includer), 'utf8');
      assert.match(source, new RegExp(`#include "${FRAGMENT.replace('+', '\\+')}"`));
    }
  });

  it('keeps the @implementation fragment header out of every public include folder', async () => {
    const publicHeaders = await glob('**/include/**/*.h', {
      cwd: packageRoot,
      ignore: ['**/node_modules/**', '**/.build/**'],
    });
    assert.ok(publicHeaders.length > 0);
    assert.deepEqual(
      publicHeaders.filter((header) => path.basename(header) === FRAGMENT),
      []
    );
  });
});
