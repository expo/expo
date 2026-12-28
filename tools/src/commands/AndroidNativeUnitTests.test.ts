import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { Package } from '../Packages';
import {
  ANDROID_INFRA_PATH_PATTERNS,
  androidNativeUnitTests,
  buildGradleArgs,
  resolveLocalReactNativeArchitectureAsync,
  selectAndroidTestPackagesAsync,
} from './AndroidNativeUnitTests';

async function createFixturePackage(
  baseDir: string,
  name: string,
  opts: {
    slug?: string;
    dirs?: string[];
    platforms?: ('android' | 'ios')[];
  } = {}
): Promise<Package> {
  const pkgDir = path.join(baseDir, name.replace(/^@/, '').replace('/', '-'));
  await fs.mkdir(pkgDir, { recursive: true });
  const config: Record<string, unknown> = {
    platforms: opts.platforms ?? ['android'],
  };
  if (opts.slug) {
    config.name = opts.slug;
  }
  await fs.writeFile(path.join(pkgDir, 'expo-module.config.json'), JSON.stringify(config));
  for (const dir of opts.dirs ?? []) {
    await fs.mkdir(path.join(pkgDir, dir), { recursive: true });
  }
  return new Package(pkgDir, { name, version: '1.0.0', scripts: {} });
}

describe('selectAndroidTestPackagesAsync', () => {
  it('filters local, instrumented, and spotless packages accurately', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'expotools-android-select-'));
    try {
      const localPkg = await createFixturePackage(tmp, 'expo-haptics', {
        dirs: ['android/src/test'],
      });
      const instOnlyPkg = await createFixturePackage(tmp, 'expo-eas-client', {
        dirs: ['android/src/androidTest'],
      });
      const noTestsPkg = await createFixturePackage(tmp, '@expo/app-integrity', {
        dirs: ['android/src/main'],
      });
      const unlinkedPkg = await createFixturePackage(tmp, 'expo-widgets', {
        dirs: ['android/src/main'],
      });
      const allPackages = [localPkg, instOnlyPkg, noTestsPkg, unlinkedPkg];
      const autolinked = new Map<string, string[]>([
        ['expo-haptics', ['expo-haptics']],
        ['expo-eas-client', ['expo-eas-client']],
        ['@expo/app-integrity', ['expo-app-integrity']],
      ]);

      const localAll = await selectAndroidTestPackagesAsync({
        allPackages,
        type: 'local',
        packageNamesFilter: [],
        affectedFilter: null,
        autolinkedProjects: autolinked,
      });
      assert.deepEqual(localAll.gradleProjects, ['expo-haptics']);

      const instAll = await selectAndroidTestPackagesAsync({
        allPackages,
        type: 'instrumented',
        packageNamesFilter: [],
        affectedFilter: null,
        autolinkedProjects: autolinked,
      });
      assert.deepEqual(instAll.gradleProjects, ['expo-eas-client']);

      const instAffectedNone = await selectAndroidTestPackagesAsync({
        allPackages,
        type: 'instrumented',
        packageNamesFilter: [],
        affectedFilter: new Set(['expo-haptics']),
        autolinkedProjects: autolinked,
      });
      assert.deepEqual(instAffectedNone.gradleProjects, []);

      const spotlessRoot = await selectAndroidTestPackagesAsync({
        allPackages,
        type: 'spotless',
        packageNamesFilter: [],
        affectedFilter: null,
        autolinkedProjects: autolinked,
      });
      assert.equal(spotlessRoot.runRootTask, true);

      const spotlessAffected = await selectAndroidTestPackagesAsync({
        allPackages,
        type: 'spotless',
        packageNamesFilter: [],
        affectedFilter: new Set(['@expo/app-integrity', 'expo-widgets']),
        autolinkedProjects: autolinked,
      });
      assert.equal(spotlessAffected.runRootTask, false);
      assert.deepEqual(spotlessAffected.gradleProjects, ['expo-app-integrity']);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('throws on unknown or non-test explicit package names', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'expotools-android-err-'));
    try {
      const instOnlyPkg = await createFixturePackage(tmp, 'expo-eas-client', {
        dirs: ['android/src/androidTest'],
      });
      await assert.rejects(
        () =>
          selectAndroidTestPackagesAsync({
            allPackages: [instOnlyPkg],
            type: 'local',
            packageNamesFilter: ['expo-eas-client'],
            affectedFilter: null,
          }),
        /does not include Android local unit tests/
      );
      await assert.rejects(
        () =>
          selectAndroidTestPackagesAsync({
            allPackages: [instOnlyPkg],
            type: 'local',
            packageNamesFilter: ['non-existent-pkg'],
            affectedFilter: null,
          }),
        /No packages were found/
      );
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});

describe('resolveLocalReactNativeArchitectureAsync', () => {
  it('returns null in CI, when already set, or for spotless', async () => {
    assert.equal(await resolveLocalReactNativeArchitectureAsync('local', { CI: 'true' }), null);
    assert.equal(
      await resolveLocalReactNativeArchitectureAsync('local', {
        ORG_GRADLE_PROJECT_reactNativeArchitectures: 'x86_64',
      }),
      null
    );
    assert.equal(await resolveLocalReactNativeArchitectureAsync('spotless', {}), null);
  });

  it('maps host arch for local tests and device ABI for instrumented tests', async () => {
    assert.equal(
      await resolveLocalReactNativeArchitectureAsync('local', {}, async () => null, 'arm64'),
      'arm64-v8a'
    );
    assert.equal(
      await resolveLocalReactNativeArchitectureAsync('local', {}, async () => null, 'x64'),
      'x86_64'
    );
    assert.equal(
      await resolveLocalReactNativeArchitectureAsync('instrumented', {}, async () => 'arm64-v8a'),
      'arm64-v8a'
    );
    assert.equal(
      await resolveLocalReactNativeArchitectureAsync('instrumented', {}, async () => 'invalid'),
      null
    );
    assert.equal(
      await resolveLocalReactNativeArchitectureAsync(
        'instrumented',
        {},
        async () => null,
        'arm64',
        true
      ),
      'arm64-v8a'
    );
  });
});

describe('ANDROID_INFRA_PATH_PATTERNS', () => {
  const matches = (file: string) => ANDROID_INFRA_PATH_PATTERNS.some((p) => p.test(file));

  it('matches build, plugin, workflow, and tool infra files', () => {
    for (const file of [
      'apps/bare-expo/android/build.gradle',
      'apps/bare-expo/modules/test-expo-ui/android/src/main/java/Test.kt',
      'apps/bare-expo/macrobenchmark/src/main/java/Bench.kt',
      'packages/expo-modules-core/expo-module-gradle-plugin/src/main/kotlin/Plugin.kt',
      'packages/expo-modules-core/android/ExpoModulesCorePlugin.gradle',
      'packages/expo-ktlint-rules/build.gradle.kts',
      'tools/src/commands/AndroidNativeUnitTests.ts',
      'tools/bin/expotools.js',
      '.github/workflows/android-unit-tests.yml',
      'pnpm-lock.yaml',
    ]) {
      assert.equal(matches(file), true, `Expected ${file} to match infra patterns`);
    }
  });

  it('does not match normal package Android sources', () => {
    for (const file of [
      'packages/expo-haptics/android/src/main/java/expo/modules/haptics/HapticsModule.kt',
      'packages/expo-updates/android/src/androidTest/java/FooTest.kt',
      'tools/src/commands/GenerateDocsAPIData.ts',
    ]) {
      assert.equal(matches(file), false, `Expected ${file} not to match infra patterns`);
    }
  });
});
describe('androidNativeUnitTests input validation', () => {
  it('rejects empty or comma-only --packages values', async () => {
    await assert.rejects(
      () => androidNativeUnitTests({ type: 'local', packages: ' , ', dryRun: true }),
      /`--packages` must contain at least one package name/
    );
  });

  it('rejects --build-only for non-instrumented test types', async () => {
    await assert.rejects(
      () => androidNativeUnitTests({ type: 'local', buildOnly: true }),
      /--build-only is only supported with --type instrumented/
    );
  });
});

describe('buildGradleArgs', () => {
  it('includes -Pexpo.nativeUnitTests=true only when requested', () => {
    assert.deepEqual(
      buildGradleArgs(['expo-haptics'], 'testDebugUnitTest', { nativeUnitTests: true }),
      ['--build-cache', '-Pexpo.nativeUnitTests=true', ':expo-haptics:testDebugUnitTest']
    );
    assert.deepEqual(buildGradleArgs(['expo-haptics'], 'spotlessCheck'), [
      '--build-cache',
      ':expo-haptics:spotlessCheck',
    ]);
  });
});
