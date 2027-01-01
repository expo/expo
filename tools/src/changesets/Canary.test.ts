import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { TurboRunOptions } from '../Turbo';
import type { SpawnOptions } from '../Utils';
import { getCanaryBumpType, publishCanaryAsync } from './Canary';

describe('getCanaryBumpType', () => {
  it('advances SDK-versioned packages to the next major from main', () => {
    assert.equal(getCanaryBumpType('58.0.1', 58, 'main'), 'major');
    assert.equal(getCanaryBumpType('58.0.0-preview.1', 58, 'main'), 'major');
  });

  it('patches independent packages and every package on an SDK release branch', () => {
    assert.equal(getCanaryBumpType('12.4.0', 58, 'main'), 'patch');
    assert.equal(getCanaryBumpType('58.0.1', 58, 'sdk-58'), 'patch');
  });
});

describe('publishCanaryAsync', () => {
  const IOS_PREBUILD_ROOTS = [
    'expo-modules-core',
    'expo-dev-launcher',
    'expo-dev-menu',
    'expo-dev-menu-interface',
  ];

  function dependencies() {
    const calls = {
      turbo: [] as [string[], TurboRunOptions | undefined][],
      dryRuns: [] as [string, readonly string[]][],
      packEnvs: [] as (NodeJS.ProcessEnv | undefined)[],
      changesets: [] as [string[], NodeJS.ProcessEnv | undefined][],
    };
    return {
      calls,
      runTurboTasksAsync: async (tasks: string[], options?: TurboRunOptions) => {
        calls.turbo.push([tasks, options]);
      },
      spawnJSONCommandAsync: async <T>(
        command: string,
        args: readonly string[] = [],
        _options?: SpawnOptions
      ) => {
        calls.dryRuns.push([command, args]);
        return {
          tasks: [
            { task: 'precompile-ios', package: 'expo-modules-jsi', command: 'et prebuild' },
            { task: 'precompile-ios', package: 'expo-modules-core', command: 'et prebuild' },
            { task: 'precompile-ios', package: 'expo-dev-menu', command: 'et prebuild' },
            { task: 'precompile-ios', package: 'expo-no-script', command: '<NONEXISTENT>' },
            { task: 'build', package: 'expo-dev-menu', command: 'expo-module build' },
          ],
        } as T;
      },
      packChangesetsAsync: async (_prefix: string, env?: NodeJS.ProcessEnv) => {
        calls.packEnvs.push(env);
      },
      getReleaseTagAsync: async () => 'canary',
      runChangesetsAsync: async (args: string[], _spawn?: unknown, env?: NodeJS.ProcessEnv) => {
        calls.changesets.push([args, env]);
      },
    };
  }

  function assertIosPrebuildsPrepared(calls: ReturnType<typeof dependencies>['calls']) {
    assert.deepEqual(calls.dryRuns, [
      [
        'pnpm',
        [
          'turbo',
          'run',
          'precompile-ios',
          ...IOS_PREBUILD_ROOTS.map((name) => `--filter=${name}`),
          '--dry=json',
        ],
      ],
    ]);
    assert.deepEqual(calls.turbo, [
      [['build'], undefined],
      [['precompile-ios'], { filters: IOS_PREBUILD_ROOTS }],
    ]);
  }

  function assertPrebuildEnv(env: NodeJS.ProcessEnv | undefined) {
    assert.equal(env?.EXPO_PUBLISH_SKIP_PREBUILDS, '1');
    assert.equal(
      env?.EXPO_PUBLISH_IOS_PREBUILD_PACKAGES,
      'expo-modules-jsi,expo-modules-core,expo-dev-menu'
    );
  }

  it('packs a dry run with the iOS prebuilds of the precompiled packages', async () => {
    const deps = dependencies();
    await publishCanaryAsync({ branchName: 'main', dryRun: true }, deps);
    assertIosPrebuildsPrepared(deps.calls);
    assert.equal(deps.calls.packEnvs.length, 1);
    assertPrebuildEnv(deps.calls.packEnvs[0]);
    assert.deepEqual(deps.calls.changesets, []);
  });

  it('publishes with the iOS prebuilds of the precompiled packages', async () => {
    const deps = dependencies();
    await publishCanaryAsync({ branchName: 'main', dryRun: false }, deps);
    assertIosPrebuildsPrepared(deps.calls);
    assert.deepEqual(deps.calls.packEnvs, []);
    assert.equal(deps.calls.changesets.length, 1);
    assert.deepEqual(deps.calls.changesets[0][0], ['publish', '--tag', 'canary', '--no-git-tag']);
    assertPrebuildEnv(deps.calls.changesets[0][1]);
  });
});
