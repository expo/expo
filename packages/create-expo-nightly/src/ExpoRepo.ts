import fs from 'node:fs';
import path from 'node:path';

import { REACT_NATIVE_TRANSITIVE_DEPENDENCIES } from './Packages.js';
import { runAsync } from './Processes.js';

/**
 * Clone the expo/expo repository and install dependencies.
 */
export async function setupExpoRepoAsync(
  projectRoot: string,
  useExpoRepoPath: string | undefined,
  nightlyVersion: string
): Promise<string> {
  let expoRepoPath: string;
  const useExistingRepo = useExpoRepoPath && fs.existsSync(useExpoRepoPath);
  if (!useExistingRepo) {
    expoRepoPath = path.join(projectRoot, 'expo');
    console.log(`Cloning expo repository to ${expoRepoPath}`);
    console.time('Cloned expo repository');
    await runAsync(
      'git',
      ['clone', '--depth=1', 'https://github.com/expo/expo.git', path.basename(expoRepoPath)],
      {
        cwd: path.dirname(expoRepoPath),
      }
    );
    console.timeEnd('Cloned expo repository');
  } else {
    expoRepoPath = useExpoRepoPath;
  }

  console.log(`Running \`pnpm install\` in ${expoRepoPath}`);
  console.time('Installed dependencies in expo repository');
  await setupDependenciesAsync(expoRepoPath, nightlyVersion);

  // log-box on-demand bundle doesn't work well in out-of-tree setups
  await fs.promises.rm(
    path.join(expoRepoPath, 'packages', '@expo', 'log-box', '.bundle-on-demand'),
    {
      force: true,
    }
  );

  try {
    await runAsync('pnpm', ['install'], { cwd: expoRepoPath });
  } catch (e) {
    if (e instanceof Error) {
      console.warn(`Failed to install dependencies in ${expoRepoPath}`, e.toString());
    }
  }
  console.timeEnd('Installed dependencies in expo repository');

  return expoRepoPath;
}

/**
 * Pack the expo-template-bare-minimum template into a tarball.
 */
export async function packExpoBareTemplateTarballAsync(
  expoRepoPath: string,
  outputRoot: string
): Promise<string> {
  await fs.promises.mkdir(outputRoot, { recursive: true });
  const { stdout } = await runAsync('npm', ['pack', '--json', '--pack-destination', outputRoot], {
    cwd: path.join(expoRepoPath, 'templates', 'expo-template-bare-minimum'),
  });
  const outputJson = JSON.parse(stdout);
  const tarballName = outputJson[0].filename;
  return path.join(outputRoot, tarballName);
}

/**
 * Precompile the Debug and Release xcframeworks of the modules the Expo Swift Package Manager plugin links.
 */
export async function precompileExpoModulesAsync(expoRepoPath: string, nightlyVersion: string) {
  await runAsync(
    'node',
    [
      'tools/bin/expotools.js',
      'prebuild',
      '--react-native-version',
      nightlyVersion,
      'expo-modules-core',
      'expo-modules-jsi',
    ],
    { cwd: expoRepoPath }
  );
}

async function setupDependenciesAsync(expoRepoPath: string, nightlyVersion: string) {
  const { stdout } = await runAsync('pnpm', ['config', 'get', 'overrides', '--json'], {
    cwd: expoRepoPath,
  });
  const overrides = JSON.parse(stdout);
  for (const name of REACT_NATIVE_TRANSITIVE_DEPENDENCIES) {
    overrides[name] = nightlyVersion;
  }
  await runAsync(
    'pnpm',
    ['config', 'set', '--location=project', '--json', 'overrides', JSON.stringify(overrides)],
    { cwd: expoRepoPath }
  );
}
