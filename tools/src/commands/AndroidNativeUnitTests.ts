import spawnAsync from '@expo/spawn-async';
import chalk from 'chalk';
import fs from 'fs-extra';
import path from 'path';

import { getAffectedPackagesAsync } from '../AffectedPackages';
import * as Directories from '../Directories';
import * as Packages from '../Packages';

const BARE_EXPO_APP_DIR = path.join(Directories.getAppsDir(), 'bare-expo');
const BARE_EXPO_DIR = path.join(BARE_EXPO_APP_DIR, 'android');

const excludedInTests = [
  'expo-module-template',
  'expo-splash-screen',
  'expo-modules-test-core',
  'expo-dev-client',
  'expo-dev-launcher',
];

const testTypes = ['local', 'instrumented', 'spotless'] as const;
const testTypeSet = new Set(testTypes);
export type TestType = (typeof testTypes)[number];

const VALID_ANDROID_ABIS = new Set(['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64']);

// Changes here affect how Android tests build, lint, or run, so `--affected` must fall back to all packages.
export const ANDROID_INFRA_PATH_PATTERNS = [
  /^tools\/bin\/expotools\.js$/,
  /^tools\/src\/commands\/(AndroidNativeUnitTests|NativeUnitTests)\.ts$/,
  /^tools\/src\/(AffectedPackages|Packages|Directories|Utils)\.ts$/,
  /^apps\/bare-expo\/(android|modules|macrobenchmark)\//,
  /^\.github\/workflows\/android-(unit|instrumentation)-tests\.yml$/,
  /^packages\/expo-modules-autolinking\//,
  /^packages\/expo-modules-core\/expo-module-gradle-plugin\//,
  /^packages\/expo-modules-core\/android\/ExpoModulesCorePlugin\.gradle$/,
  /^packages\/expo-modules-test-core\//,
  /^packages\/expo-ktlint-rules\//,
  /^pnpm-lock\.yaml$/,
];

export type AndroidPackageSelection = {
  packages: Packages.Package[];
  gradleProjects: string[];
  runRootTask: boolean;
};

function consoleErrorOutput(
  output: string | undefined,
  label: string,
  colorifyLine: (line: string) => string
): void {
  if (!output) {
    return;
  }
  const lines = output.trim().split(/\r\n?|\n/g);
  console.error(lines.map((line) => `${chalk.gray(label)} ${colorifyLine(line)}`).join('\n'));
}

async function detectConnectedAndroidAbiAsync(): Promise<string | null> {
  try {
    const { stdout } = await spawnAsync('adb', ['shell', 'getprop', 'ro.product.cpu.abi'], {
      timeout: 5000,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export async function resolveLocalReactNativeArchitectureAsync(
  type: TestType,
  env: NodeJS.ProcessEnv = process.env,
  detectDeviceAbiAsync: () => Promise<string | null> = detectConnectedAndroidAbiAsync,
  hostArch: string = process.arch,
  buildOnly: boolean = false
): Promise<string | null> {
  if (env.CI || env.ORG_GRADLE_PROJECT_reactNativeArchitectures || type === 'spotless') {
    return null;
  }
  const hostAbi = hostArch === 'arm64' ? 'arm64-v8a' : 'x86_64';
  if (type === 'instrumented') {
    const abi = await detectDeviceAbiAsync();
    if (abi && VALID_ANDROID_ABIS.has(abi)) {
      return abi;
    }
    return buildOnly ? hostAbi : null;
  }
  return hostAbi;
}

async function resolveBareExpoAndroidProjectsAsync(): Promise<Map<string, string[]>> {
  const autolinkingBin = path.join(
    Directories.getPackagesDir(),
    'expo-modules-autolinking',
    'bin',
    'expo-modules-autolinking.js'
  );
  const { stdout } = await spawnAsync(
    process.execPath,
    [autolinkingBin, 'resolve', '--platform', 'android', '--json'],
    { cwd: BARE_EXPO_APP_DIR }
  );
  const parsed = JSON.parse(stdout) as {
    modules?: { packageName: string; projects?: { name: string }[] }[];
  };
  const projectsByPackage = new Map<string, string[]>();
  for (const mod of parsed.modules ?? []) {
    const projectNames = (mod.projects ?? []).map((p) => p.name).filter(Boolean);
    if (projectNames.length > 0) {
      projectsByPackage.set(mod.packageName, projectNames);
    }
  }
  // Explicitly included in apps/bare-expo/android/settings.gradle outside autolinking.
  projectsByPackage.set('expo-modules-test-core', ['expo-modules-test-core']);
  return projectsByPackage;
}

export async function selectAndroidTestPackagesAsync({
  allPackages,
  type,
  packageNamesFilter,
  affectedFilter,
  autolinkedProjects,
}: {
  allPackages: Packages.Package[];
  type: TestType;
  packageNamesFilter: string[];
  affectedFilter: Set<string> | null;
  autolinkedProjects?: Map<string, string[]> | null;
}): Promise<AndroidPackageSelection> {
  if (type === 'spotless') {
    if (packageNamesFilter.length === 0 && !affectedFilter) {
      return { packages: [], gradleProjects: [], runRootTask: true };
    }
    if (!autolinkedProjects) {
      if (packageNamesFilter.length > 0) {
        throw new Error('Could not resolve Android Gradle projects in bare-expo for spotless.');
      }
      return { packages: [], gradleProjects: [], runRootTask: true };
    }

    const packagesByName = new Map(allPackages.map((pkg) => [pkg.packageName, pkg]));
    const selected: Packages.Package[] = [];

    if (packageNamesFilter.length > 0) {
      for (const name of packageNamesFilter) {
        const pkg = packagesByName.get(name);
        if (!pkg || !autolinkedProjects.has(name)) {
          throw new Error(`The package ${name} is not an Android Gradle project in bare-expo.`);
        }
        selected.push(pkg);
      }
    } else if (affectedFilter) {
      for (const pkg of allPackages) {
        if (affectedFilter.has(pkg.packageName) && autolinkedProjects.has(pkg.packageName)) {
          selected.push(pkg);
        }
      }
    }

    const gradleProjects = [
      ...new Set(selected.flatMap((pkg) => autolinkedProjects.get(pkg.packageName) ?? [])),
    ];
    return { packages: selected, gradleProjects, runRootTask: false };
  }

  const matchedFilterNames = new Set<string>();
  const selected: Packages.Package[] = [];

  for (const pkg of allPackages) {
    if (packageNamesFilter.length > 0 && !packageNamesFilter.includes(pkg.packageName)) {
      continue;
    }

    let includesTests = false;
    if (pkg.isSupportedOnPlatform('android') && !excludedInTests.includes(pkg.packageSlug)) {
      if (type === 'instrumented') {
        includesTests = await pkg.hasNativeInstrumentationTestsAsync('android');
      } else {
        includesTests = await pkg.hasNativeTestsAsync('android');
      }
    }

    if (!includesTests) {
      if (packageNamesFilter.includes(pkg.packageName)) {
        throw new Error(
          `The package ${pkg.packageName} does not include Android ${type} unit tests.`
        );
      }
      continue;
    }

    if (packageNamesFilter.includes(pkg.packageName)) {
      matchedFilterNames.add(pkg.packageName);
    }
    if (affectedFilter && !affectedFilter.has(pkg.packageName)) {
      continue;
    }

    selected.push(pkg);
  }

  if (packageNamesFilter.length > 0) {
    const unknownNames = packageNamesFilter.filter((name) => !matchedFilterNames.has(name));
    if (unknownNames.length > 0) {
      throw new Error(
        `No packages were found with the specified names: ${unknownNames.join(', ')}`
      );
    }
  }

  const gradleProjects = [
    ...new Set(
      selected.flatMap((pkg) => autolinkedProjects?.get(pkg.packageName) ?? [pkg.packageSlug])
    ),
  ];

  return { packages: selected, gradleProjects, runRootTask: false };
}

async function writeGitHubOutputAsync(outputs: Record<string, string>): Promise<void> {
  const outputPath = process.env.GITHUB_OUTPUT;
  if (!outputPath) {
    return;
  }
  const lines = Object.entries(outputs).map(([key, value]) => `${key}=${value}`);
  await fs.appendFile(outputPath, `${lines.join('\n')}\n`);
}

export async function androidNativeUnitTests({
  type,
  packages,
  affected = false,
  since = 'main',
  dryRun = false,
  githubOutput = false,
  buildOnly = false,
}: {
  type: TestType;
  packages?: string;
  affected?: boolean;
  since?: string;
  dryRun?: boolean;
  githubOutput?: boolean;
  buildOnly?: boolean;
}) {
  if (!type) {
    throw new Error(
      `Must specify which type of unit test to run. type must be one of ${testTypes.join(',')}`
    );
  }
  if (!testTypeSet.has(type)) {
    throw new Error(`Invalid type specified. type must be one of ${testTypes.join(',')}`);
  }
  if (buildOnly && type !== 'instrumented') {
    throw new Error('--build-only is only supported with --type instrumented.');
  }

  const allPackages = await Packages.getListOfPackagesAsync();
  const packageNamesFilter =
    packages !== undefined
      ? packages
          .split(',')
          .map((name) => name.trim())
          .filter(Boolean)
      : [];
  if (packages !== undefined && packageNamesFilter.length === 0) {
    throw new Error('`--packages` must contain at least one package name.');
  }

  let affectedFilter: Set<string> | null = null;
  if (affected && packageNamesFilter.length === 0) {
    try {
      const result = await getAffectedPackagesAsync({
        scmBase: since,
        infraPathPatterns: ANDROID_INFRA_PATH_PATTERNS,
      });
      if (result.type === 'infra-changed') {
        console.log(
          `Test infrastructure changed (${chalk.bold(result.changedFile)}) — running all Android ${type} tests.\n`
        );
      } else {
        affectedFilter = result.packageNames;
        console.log(`Testing only packages affected since ${chalk.bold(since)}.\n`);
      }
    } catch (error: any) {
      console.log(
        chalk.yellow(
          `Couldn't determine affected packages (${error.message?.trim()}) — running all Android ${type} tests.\n`
        )
      );
    }
  }

  let autolinkedProjects: Map<string, string[]> | null = null;
  const needsAutolinking =
    (type === 'spotless' && (packageNamesFilter.length > 0 || affectedFilter !== null)) ||
    (type !== 'spotless' &&
      allPackages.some(
        (pkg) =>
          pkg.isSupportedOnPlatform('android') &&
          pkg.packageName.startsWith('@') &&
          !pkg.expoModuleConfig?.name
      ));
  if (needsAutolinking) {
    try {
      autolinkedProjects = await resolveBareExpoAndroidProjectsAsync();
    } catch (error: any) {
      if (type === 'spotless' && packageNamesFilter.length > 0) {
        throw error;
      }
      console.log(
        chalk.yellow(
          `Couldn't resolve autolinked Android projects (${error.message?.trim()}) — falling back to defaults.`
        )
      );
    }
  }

  const selection = await selectAndroidTestPackagesAsync({
    allPackages,
    type,
    packageNamesFilter,
    affectedFilter,
    autolinkedProjects,
  });

  if (!selection.runRootTask && selection.gradleProjects.length === 0) {
    if (affectedFilter) {
      if (githubOutput) {
        await writeGitHubOutputAsync({ 'has-packages': 'false', packages: '' });
      }
      console.log(`✅ No affected packages provide Android ${type} tests — nothing to run.`);
      return;
    }
    throw new Error(`No Android ${type} test packages were found.`);
  }

  if (selection.runRootTask) {
    console.log(chalk.green(`Running root Gradle task for ${type}.`));
  } else {
    console.log(chalk.green('Packages to test: '));
    selection.gradleProjects.forEach((projectName) => {
      console.log(chalk.yellow(projectName));
    });
  }

  if (githubOutput) {
    await writeGitHubOutputAsync(
      selection.runRootTask
        ? { 'has-packages': 'true', 'run-root-task': 'true' }
        : {
            'has-packages': 'true',
            packages: selection.packages.map((pkg) => pkg.packageName).join(','),
          }
    );
  }

  if (dryRun) {
    return;
  }

  const gradleEnv: NodeJS.ProcessEnv = { ...process.env };
  const localAbi = await resolveLocalReactNativeArchitectureAsync(
    type,
    process.env,
    detectConnectedAndroidAbiAsync,
    process.arch,
    buildOnly
  );
  if (localAbi) {
    gradleEnv.ORG_GRADLE_PROJECT_reactNativeArchitectures = localAbi;
    console.log(chalk.gray(`Using ORG_GRADLE_PROJECT_reactNativeArchitectures=${localAbi}`));
  }

  if (type === 'instrumented') {
    const coreProjects = selection.gradleProjects.filter((name) => name === 'expo-modules-core');
    const otherProjects = selection.gradleProjects.filter((name) => name !== 'expo-modules-core');

    if (buildOnly) {
      // Pre-build expo-modules-core first, then other modules so downstream APKs stay warm on
      // disk for the emulator run (flipping only expo-modules-core at the end).
      await runGradlew(coreProjects, 'assembleDebugAndroidTest', BARE_EXPO_DIR, gradleEnv, {
        nativeUnitTests: true,
      });
      await runGradlew(otherProjects, 'assembleDebugAndroidTest', BARE_EXPO_DIR, gradleEnv, {
        nativeUnitTests: true,
      });
    } else {
      const testCommand = 'connectedAndroidTest';
      const uninstallTestCommand = 'uninstallDebugAndroidTest';
      // A local emulator can still have test apps from an earlier run, so uninstall them before
      // and after the tests. CI always starts a fresh emulator, where each uninstall is only an
      // extra Gradle run.
      const shouldUninstallTestApps = !process.env.CI;

      if (shouldUninstallTestApps) {
        await runGradlew(selection.gradleProjects, uninstallTestCommand, BARE_EXPO_DIR, gradleEnv, {
          nativeUnitTests: true,
        });
      }

      // Run other modules while their pre-built outputs are warm on disk, then expo-modules-core
      // in a separate invocation so `isExpoModulesCoreTests` does not duplicate fbjni.so.
      await runGradlew(otherProjects, testCommand, BARE_EXPO_DIR, gradleEnv, {
        nativeUnitTests: true,
      });
      await runGradlew(coreProjects, testCommand, BARE_EXPO_DIR, gradleEnv, {
        nativeUnitTests: true,
      });

      if (shouldUninstallTestApps) {
        await runGradlew(selection.gradleProjects, uninstallTestCommand, BARE_EXPO_DIR, gradleEnv, {
          nativeUnitTests: true,
        });
      }
    }
  } else if (type === 'spotless') {
    const spotlessApplyCommand = 'spotlessApply';
    const spotlessCheckCommand = 'spotlessCheck';
    try {
      console.log(chalk.green('Running spotlessCheck...'));
      if (selection.runRootTask) {
        await runRootGradlew(spotlessCheckCommand, BARE_EXPO_DIR, gradleEnv);
      } else {
        await runGradlew(selection.gradleProjects, spotlessCheckCommand, BARE_EXPO_DIR, gradleEnv);
      }
      console.log(chalk.green('spotlessCheck succeeded'));
    } catch (e: any) {
      if (process.env.CI) {
        console.log(
          '::error::Spotless lint failed. Run `./gradlew spotlessApply` from `apps/bare-expo/android` to automatically fix formatting.'
        );
        throw e;
      }
      console.log(
        chalk.yellow(`spotlessCheck failed: ${e}. Attempting to fix with spotlessApply...`)
      );
      if (selection.runRootTask) {
        await runRootGradlew(spotlessApplyCommand, BARE_EXPO_DIR, gradleEnv);
      } else {
        await runGradlew(selection.gradleProjects, spotlessApplyCommand, BARE_EXPO_DIR, gradleEnv);
      }
      console.log(chalk.green('spotlessApply succeeded'));
    }
  } else {
    const testCommand = 'testDebugUnitTest';
    await runGradlew(selection.gradleProjects, testCommand, BARE_EXPO_DIR, gradleEnv, {
      nativeUnitTests: true,
    });
  }

  console.log(chalk.green('Finished android unit tests successfully.'));
}

export function buildGradleArgs(
  gradleProjects: string[],
  testCommand: string,
  options: { nativeUnitTests?: boolean } = {}
): string[] {
  return [
    '--build-cache',
    ...(options.nativeUnitTests ? ['-Pexpo.nativeUnitTests=true'] : []),
    ...gradleProjects.map((project) => `:${project}:${testCommand}`),
  ];
}

async function runRootGradlew(task: string, cwd: string, env: NodeJS.ProcessEnv) {
  await execGradlew(['--build-cache', task], cwd, env);
}

async function runGradlew(
  gradleProjects: string[],
  testCommand: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  options: { nativeUnitTests?: boolean } = {}
) {
  if (!gradleProjects.length) {
    return;
  }
  await execGradlew(buildGradleArgs(gradleProjects, testCommand, options), cwd, env);
}

async function execGradlew(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  try {
    await spawnAsync('./gradlew', args, {
      cwd,
      stdio: 'inherit',
      env,
    });
  } catch (error: any) {
    console.error('Failed while executing android unit tests');
    consoleErrorOutput(error.stdout, 'stdout >', chalk.reset);
    consoleErrorOutput(error.stderr, 'stderr >', chalk.red);
    throw error;
  }
}

export default (program: any) => {
  program
    .command('android-native-unit-tests')
    .option('-t, --type <string>', 'Type of unit test to run: local, instrumented, or spotless')
    .option(
      '--packages <string>',
      '[optional] Comma-separated list of package names to run unit tests for. Defaults to all packages with unit tests.'
    )
    .option(
      '--affected',
      '[optional] Only test packages affected by changes since `--since`, including their dependents. Ignored when `--packages` is passed.',
      false
    )
    .option(
      '-s, --since <ref>',
      '[optional] Git ref to diff against for `--affected`. Defaults to `main`.',
      'main'
    )
    .option('--dry-run', '[optional] Print matching packages without running Gradle.', false)
    .option(
      '--build-only',
      '[optional] Assemble instrumented test APKs without running them on an emulator (`--type instrumented` only).',
      false
    )
    .option(
      '--github-output',
      '[optional] Write resolved `has-packages` and `packages` values to `$GITHUB_OUTPUT`.',
      false
    )
    .description('Runs Android native unit tests for each package that provides them.')
    .asyncAction(androidNativeUnitTests);
};
