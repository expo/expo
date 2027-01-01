import fs from 'fs-extra';
import { glob } from 'node:fs/promises';
import path from 'node:path';
import semver from 'semver';

import { EXPO_DIR } from '../Constants';
import { runTurboTasksAsync } from '../Turbo';
import { spawnAsync, spawnJSONCommandAsync } from '../Utils';
import {
  getReleasePublishEnv,
  getReleaseTagAsync,
  packChangesetsAsync,
  runChangesetsAsync,
} from './Changesets';
import {
  refreshPnpmLockfileAsync,
  updateVersionDerivedFilesAsync,
  type VersionDerivedPackage,
} from './Versioning';

type CanaryOptions = { branchName: string; dryRun: boolean };
type Manifest = { name: string; version: string; private?: boolean; path: string };
type TurboDryRun = { tasks: { task: string; package: string; command: string }[] };

// SwiftPM apps link ExpoModulesCore only precompiled, and the debug-only dev packages only as a
// prebuilt Debug and Release pair, so canaries must ship their iOS prebuilds.
const IOS_PREBUILD_ROOT_PACKAGES = [
  'expo-modules-core',
  'expo-dev-launcher',
  'expo-dev-menu',
  'expo-dev-menu-interface',
];

export async function runCanaryAsync(options: CanaryOptions): Promise<void> {
  const manifests = await readPublicManifestsAsync(EXPO_DIR);
  const expoVersion = manifests.find((manifest) => manifest.name === 'expo')?.version;
  if (!expoVersion) throw new Error('Unable to determine the Expo SDK version for canaries.');
  const sdkMajor = semver.major(expoVersion);
  await normalizeCanaryVersionsAsync(manifests, sdkMajor, options.branchName);

  // Snapshot versioning only includes packages represented in its release plan. Add every public
  // package because Expo canaries intentionally publish a complete, internally consistent set.
  const releaseIntent = manifests
    .map((manifest) => {
      const bump = getCanaryBumpType(manifest.version, sdkMajor, options.branchName);
      return `"${manifest.name}": ${bump}`;
    })
    .join('\n');
  await fs.writeFile(
    path.join(EXPO_DIR, '.changeset/expo-canary.md'),
    `---\n${releaseIntent}\n---\n\n[Internal] Publish an Expo canary snapshot.\n`
  );

  await runChangesetsAsync(['version', '--snapshot', 'canary']);
  const versionedPackages: VersionDerivedPackage[] = (await readPublicManifestsAsync(EXPO_DIR)).map(
    (manifest) => ({
      name: manifest.name,
      path: manifest.path,
      after: manifest.version,
    })
  );
  await updateVersionDerivedFilesAsync(versionedPackages, true);
  await refreshPnpmLockfileAsync();
  await publishCanaryAsync(options);
}

const defaultPublishDependencies = {
  runTurboTasksAsync,
  spawnJSONCommandAsync,
  packChangesetsAsync,
  getReleaseTagAsync,
  runChangesetsAsync,
};

export async function publishCanaryAsync(
  options: CanaryOptions,
  dependencies = defaultPublishDependencies
): Promise<void> {
  await dependencies.runTurboTasksAsync(['build']);
  const iosPrebuildPackages = await getIosPrebuildPackagesAsync(
    IOS_PREBUILD_ROOT_PACKAGES,
    dependencies.spawnJSONCommandAsync
  );
  await dependencies.runTurboTasksAsync(['precompile-ios'], {
    filters: IOS_PREBUILD_ROOT_PACKAGES,
  });

  // Precompiling every native package does not fit in the canary job timeout. Other packages and
  // all Android prebuilds are skipped, so apps build that native code from source.
  const env = {
    ...getReleasePublishEnv(),
    EXPO_PUBLISH_SKIP_PREBUILDS: '1',
    EXPO_PUBLISH_IOS_PREBUILD_PACKAGES: iosPrebuildPackages.join(','),
  };
  if (options.dryRun) {
    await dependencies.packChangesetsAsync('expo-canary-pack-', env);
  } else {
    const tag = await dependencies.getReleaseTagAsync(options.branchName, 'canary');
    await dependencies.runChangesetsAsync(
      ['publish', '--tag', tag, '--no-git-tag'],
      spawnAsync,
      env
    );
  }
}

async function getIosPrebuildPackagesAsync(
  roots: string[],
  spawnJSON: typeof spawnJSONCommandAsync
): Promise<string[]> {
  const { tasks } = await spawnJSON<TurboDryRun>('pnpm', [
    'turbo',
    'run',
    'precompile-ios',
    ...roots.map((name) => `--filter=${name}`),
    '--dry=json',
  ]);
  return tasks
    .filter(({ task, command }) => task === 'precompile-ios' && command !== '<NONEXISTENT>')
    .map(({ package: name }) => name);
}

export function getCanaryBumpType(
  packageVersion: string,
  sdkMajor: number,
  branchName: string
): 'major' | 'patch' {
  return branchName === 'main' && semver.major(packageVersion) === sdkMajor ? 'major' : 'patch';
}

export async function normalizeCanaryVersionsAsync(
  manifests: Manifest[],
  sdkMajor: number,
  branchName: string
): Promise<void> {
  if (branchName !== 'main') return;
  for (const manifest of manifests) {
    if (semver.major(manifest.version) !== sdkMajor || !semver.prerelease(manifest.version)) {
      continue;
    }
    const parsed = semver.parse(manifest.version)!;
    const packageJsonPath = path.join(manifest.path, 'package.json');
    const packageJson = await fs.readJson(packageJsonPath);
    packageJson.version = `${parsed.major}.${parsed.minor}.${parsed.patch}`;
    await fs.writeJson(packageJsonPath, packageJson, { spaces: 2 });
    manifest.version = packageJson.version;
  }
}

async function readPublicManifestsAsync(root: string): Promise<Manifest[]> {
  const manifestPaths = (
    await Array.fromAsync(
      glob(
        ['packages/*/package.json', 'packages/@expo/*/package.json', 'templates/*/package.json'],
        { cwd: root }
      )
    )
  ).map((file) => path.resolve(root, file));
  const manifests = await Promise.all(
    manifestPaths.map(async (file) => ({ ...(await fs.readJson(file)), path: path.dirname(file) }))
  );
  return manifests.filter(
    (manifest): manifest is Manifest =>
      !manifest.private && typeof manifest.name === 'string' && typeof manifest.version === 'string'
  );
}
