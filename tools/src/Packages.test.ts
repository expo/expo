import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import Module from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { getPackageByName, Package } from './Packages';

type ModuleWithResolveFilename = typeof Module & {
  _resolveFilename: (
    request: string,
    parent: NodeJS.Module | undefined,
    isMain: boolean,
    options: unknown
  ) => string;
};

describe('getPackageByName', () => {
  it('resolves packages whose directory matches their name', () => {
    const pkg = getPackageByName('expo-router');
    assert.ok(pkg);
    assert.equal(pkg.packageName, 'expo-router');
  });

  it('resolves scoped packages whose directory matches their name', () => {
    const pkg = getPackageByName('@expo/cli');
    assert.ok(pkg);
    assert.equal(pkg.packageName, '@expo/cli');
  });

  it('resolves scoped packages whose directory differs from their name', () => {
    for (const name of ['@expo/ui', '@expo/app-integrity']) {
      const pkg = getPackageByName(name);
      assert.ok(pkg, `${name} should resolve`);
      assert.equal(pkg.packageName, name);
    }
  });

  it('falls back to the workspace package list for scoped packages without a direct package path', () => {
    const moduleWithResolveFilename = Module as ModuleWithResolveFilename;
    const originalResolveFilename = moduleWithResolveFilename._resolveFilename;
    moduleWithResolveFilename._resolveFilename = function (request, parent, isMain, options) {
      if (request === '@expo/ui/package.json') {
        throw new Error('Simulated missing direct package path');
      }
      return originalResolveFilename.call(this, request, parent, isMain, options);
    };

    try {
      const pkg = getPackageByName('@expo/ui');
      assert.ok(pkg);
      assert.equal(pkg.packageName, '@expo/ui');
    } finally {
      moduleWithResolveFilename._resolveFilename = originalResolveFilename;
    }
  });

  it('returns null for an unknown package name', () => {
    assert.equal(getPackageByName('definitely-not-a-real-package'), null);
  });

  it('returns null for third-party scoped packages installed only under node_modules', () => {
    // @babel/core is reachable via the node_modules walk-up but is not a workspace package.
    assert.equal(getPackageByName('@babel/core'), null);
  });
});

it('prefers an iOS podspec over an Apple podspec when neither is configured', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'expotools-podspec-'));
  try {
    for (const directory of ['ios', 'apple']) {
      await fs.mkdir(path.join(root, directory));
      await fs.writeFile(path.join(root, directory, 'Fixture.podspec'), '');
    }
    const pkg = new Package(root, { name: 'fixture', version: '1.0.0', scripts: {} });
    assert.equal(pkg.podspecPath, 'ios/Fixture.podspec');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

describe('hasNativeTestsAsync (android)', () => {
  it('excludes androidTest-only packages from local unit tests', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'expotools-android-tests-'));
    try {
      await fs.mkdir(path.join(root, 'android/src/androidTest'), { recursive: true });
      const pkg = new Package(root, { name: 'fixture-inst', version: '1.0.0', scripts: {} });
      assert.equal(await pkg.hasNativeTestsAsync('android'), false);
      assert.equal(await pkg.hasNativeInstrumentationTestsAsync('android'), true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it('detects src/test and src/testDebug as local unit tests', async () => {
    for (const dir of ['android/src/test', 'android/src/testDebug']) {
      const root = await fs.mkdtemp(path.join(os.tmpdir(), 'expotools-android-tests-'));
      try {
        await fs.mkdir(path.join(root, dir), { recursive: true });
        const pkg = new Package(root, { name: 'fixture-local', version: '1.0.0', scripts: {} });
        assert.equal(await pkg.hasNativeTestsAsync('android'), true);
        assert.equal(await pkg.hasNativeInstrumentationTestsAsync('android'), false);
      } finally {
        await fs.rm(root, { recursive: true, force: true });
      }
    }
  });
});
