import spawnAsync from '@expo/spawn-async';
import chalk from 'chalk';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';

import { getAffectedPackagesAsync } from '../AffectedPackages';
import * as Directories from '../Directories';
import { IOS_IGNORED_UNCOMMITTED_PATHS, IOS_INFRA_PATH_PATTERNS } from '../IosUnitTestsAffected';
import * as Packages from '../Packages';

// Unit tests run against the bare-expo workspace — its Podfile links every package with
// `use_expo_modules!(includeTests: true)`, so CocoaPods autogenerates a shared
// `<PodName>-Unit-<TestSpecName>` scheme for each test spec. We invoke those schemes with
// `xcodebuild` directly: no Fastlane, no generated aggregate scheme, and the default
// derived data folder so local runs share build products with regular Xcode builds.
const BARE_EXPO_IOS_DIR = path.join(Directories.getAppsDir(), 'bare-expo', 'ios');
const WORKSPACE_PATH = path.join(BARE_EXPO_IOS_DIR, 'BareExpo.xcworkspace');
const RESULTS_DIR = '/tmp/ios-unit-tests-results';

// Benchmarks run natively on the Mac through the Mac Catalyst destination: no simulator boot, and
// run-to-run spreads of a few percent instead of the 10-25% a simulator shows. The prebuilt React
// Native xcframeworks ship Catalyst slices, so the regular iOS pods build for it unchanged.
const CATALYST_DESTINATION = 'platform=macOS,variant=Mac Catalyst';

// A package's benchmarks live in a test spec named `Benchmarks`, separate from its unit tests, so
// unit test runs neither build nor run them and `--benchmarks` runs nothing else.
const BENCHMARK_TEST_SPEC_NAME = 'Benchmarks';

// Computes the Xcode unit-test target names for a package by scanning every podspec it
// declares — a package like expo-modules-core ships several (ExpoModulesCore,
// ExpoModulesWorklets, …), each potentially with its own test specs. Each test spec becomes
// `<PodName>-Unit-<TestSpecName>`, named after the podspec that owns it (not the package's
// primary podspec), which is how CocoaPods generates the targets. The `Benchmarks` spec is
// included only when running benchmarks, and is the only one included then.
function getUnitTestTargets(
  pkg: Packages.Package,
  { benchmarks }: { benchmarks: boolean }
): string[] {
  const targets: string[] = [];
  for (const podspecRelPath of pkg.podspecPaths) {
    const podspecAbsPath = path.join(pkg.path, podspecRelPath);
    if (!fs.existsSync(podspecAbsPath)) {
      continue;
    }
    const podName = path.basename(podspecRelPath, '.podspec');
    const contents = fs.readFileSync(podspecAbsPath, 'utf8');
    for (const match of contents.matchAll(/test_spec\s'([^']*)'/g)) {
      if ((match[1] === BENCHMARK_TEST_SPEC_NAME) === benchmarks) {
        targets.push(`${podName}-Unit-${match[1]}`);
      }
    }
  }
  return targets;
}

const PODS_PROJECT_DIR = path.join(BARE_EXPO_IOS_DIR, 'Pods', 'Pods.xcodeproj');
const MERGED_SCHEME_NAME = 'ExpoUnitTests-generated';

// CocoaPods writes a scheme for every test spec target during `pod install` — into the
// current user's `xcuserdata` by default, or `xcshareddata` when scheme sharing is enabled.
// `xcodebuild` sees both. Resolving them on disk up front (instead of letting `xcodebuild`
// fail one by one) catches missing/outdated `pod install` and pods whose test specs were
// dropped by autolinking (e.g. precompiled pods — see `should_include_test_specs?` in
// precompiled_modules.rb).
function resolveSchemeFiles(schemes: string[]): Map<string, string> {
  // Only the current user's schemes are visible to xcodebuild, so don't scan other users'.
  const schemesDirs = [
    path.join(PODS_PROJECT_DIR, 'xcshareddata', 'xcschemes'),
    path.join(PODS_PROJECT_DIR, 'xcuserdata', `${os.userInfo().username}.xcuserdatad`, 'xcschemes'),
  ];
  const schemeFiles = new Map<string, string>();
  for (const scheme of schemes) {
    const schemeFile = schemesDirs
      .map((schemesDir) => path.join(schemesDir, `${scheme}.xcscheme`))
      .find((filePath) => fs.existsSync(filePath));
    if (schemeFile) {
      schemeFiles.set(scheme, schemeFile);
    }
  }
  const missing = schemes.filter((scheme) => !schemeFiles.has(scheme));
  if (missing.length > 0) {
    throw new Error(
      `Couldn't find test schemes in ${PODS_PROJECT_DIR}:\n- ${missing.join('\n- ')}\n` +
        `CocoaPods generates these schemes during \`pod install\`, so the pods in ` +
        `${BARE_EXPO_IOS_DIR} are probably missing or outdated — run \`pod install\` there ` +
        `and try again. If a scheme is still missing, its pod's test specs may have been ` +
        `dropped by autolinking because the pod is precompiled — see ` +
        `\`should_include_test_specs?\` in expo-modules-autolinking.`
    );
  }
  return schemeFiles;
}

// Longest-running targets first so xcodebuild overlaps them with fast targets instead of leaving a tail.
const HEAVY_TEST_TARGETS = [
  'ExpoModulesCore-Unit-Tests',
  'ExpoModulesJSI-Unit-Tests',
  'ExpoMediaSession-Unit-Tests',
  'ExpoCamera-Unit-Tests',
  'ExpoNetwork-Unit-Tests',
  'ExpoObserve-Unit-Tests',
  'EXUpdates-Unit-Tests',
];

const HEAVY_TEST_TARGET_RANK = new Map(HEAVY_TEST_TARGETS.map((target, index) => [target, index]));

// Merges the per-test-spec schemes into a single scheme so that all targets build and test
// in one `xcodebuild` invocation — one build graph and one test session instead of paying
// workspace loading and build-graph computation per target (~1 minute each on CI). The
// CocoaPods-generated schemes already contain the `<TestableReference>` blocks (with target
// UUIDs), so this just concatenates them — no Xcode project parsing needed.
// Testables are marked parallelizable so that Xcode distributes them across simulator
// clones instead of spawning a test runner per bundle sequentially (~15-20s each).
export function buildMergedScheme(schemeFiles: Map<string, string>): string {
  const orderedEntries = [...schemeFiles.entries()].sort(([a], [b]) => {
    const rankA = HEAVY_TEST_TARGET_RANK.get(a) ?? HEAVY_TEST_TARGETS.length;
    const rankB = HEAVY_TEST_TARGET_RANK.get(b) ?? HEAVY_TEST_TARGETS.length;
    return rankA - rankB;
  });

  const testables = orderedEntries
    .map(([scheme, schemeFile]) => {
      const contents = fs.readFileSync(schemeFile, 'utf8');
      const match = contents.match(/<TestableReference[\s\S]*?<\/TestableReference>/);
      if (!match) {
        throw new Error(`No testable reference found in the scheme ${scheme} (${schemeFile})`);
      }
      return match[0].replace(
        '<TestableReference',
        '<TestableReference\n            parallelizable = "YES"'
      );
    })
    .join('\n         ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="1500" version="1.3">
   <BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES">
   </BuildAction>
   <TestAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB" shouldUseLaunchSchemeArgsEnv="YES">
      <Testables>
         ${testables}
      </Testables>
   </TestAction>
</Scheme>
`;
}

function generateMergedScheme(schemeFiles: Map<string, string>): string {
  const mergedScheme = buildMergedScheme(schemeFiles);
  const mergedSchemePath = path.join(
    PODS_PROJECT_DIR,
    'xcshareddata',
    'xcschemes',
    `${MERGED_SCHEME_NAME}.xcscheme`
  );
  fs.outputFileSync(mergedSchemePath, mergedScheme);
  return MERGED_SCHEME_NAME;
}

type Simulator = {
  udid: string;
  name: string;
  state: string;
};

// Picks the simulator to test on: an already-booted iPhone if there is one, otherwise an
// iPhone from the newest available iOS runtime. Resolving to a concrete udid avoids
// device-name assumptions that break across Xcode versions and local machines.
async function findSimulatorDestinationAsync(): Promise<string> {
  const { stdout } = await spawnAsync('xcrun', [
    'simctl',
    'list',
    'devices',
    'available',
    '--json',
  ]);
  const { devices } = JSON.parse(stdout) as { devices: Record<string, Simulator[]> };

  const runtimeVersion = (runtime: string): number[] =>
    runtime
      .replace(/^.*SimRuntime\.iOS-/, '')
      .split('-')
      .map(Number);

  const iosRuntimes = Object.keys(devices)
    .filter((runtime) => runtime.includes('SimRuntime.iOS'))
    .sort((a, b) => {
      const [aMajor = 0, aMinor = 0] = runtimeVersion(a);
      const [bMajor = 0, bMinor = 0] = runtimeVersion(b);
      return bMajor - aMajor || bMinor - aMinor;
    });

  const iphones = iosRuntimes.flatMap(
    (runtime) => devices[runtime]?.filter((device) => device.name.includes('iPhone')) ?? []
  );
  const simulator = iphones.find((device) => device.state === 'Booted') ?? iphones[0];
  if (!simulator) {
    throw new Error(
      'No available iPhone simulator found — unit tests need one to run on. ' +
        'Install an iOS simulator runtime in Xcode (Settings → Components) and check ' +
        '`xcrun simctl list devices available`.'
    );
  }
  console.log(`Using simulator: ${simulator.name} (${simulator.udid})\n`);
  return `id=${simulator.udid}`;
}

async function isXcbeautifyAvailableAsync(): Promise<boolean> {
  try {
    await spawnAsync('which', ['xcbeautify']);
    return true;
  } catch {
    return false;
  }
}

const isGithubActions = process.env.GITHUB_ACTIONS === 'true';

async function runTestsAsync(
  scheme: string,
  destination: string,
  useXcbeautify: boolean,
  { benchmarks }: { benchmarks: boolean }
) {
  const args = [
    'test',
    '-workspace',
    WORKSPACE_PATH,
    '-scheme',
    scheme,
    '-configuration',
    // Benchmark numbers are meaningless without optimizations.
    benchmarks ? 'Release' : 'Debug',
    '-destination',
    destination,
    '-resultBundlePath',
    getResultBundlePath(scheme),
    'CODE_SIGN_IDENTITY=',
    'CODE_SIGNING_REQUIRED=NO',
    // After a full run, xcodebuild collects simulator diagnostics (a sysdiagnose and a log
    // archive). On Blacksmith runners that collection stalls until a 600s timeout, which
    // doubles the job time. The result bundle still keeps the test logs and failures.
    '-collect-test-diagnostics',
    'never',
  ];
  if (benchmarks) {
    args.push(
      // Benchmarks measure wall time, so their bundles must not share the Mac. The merged scheme
      // marks every testable parallelizable, which xcodebuild would otherwise honor.
      '-parallel-testing-enabled',
      'NO',
      // Coverage instrumentation puts profile counters inside the measured code.
      '-enableCodeCoverage',
      'NO',
      // The suites `@testable import` the pod under test, which a Release build allows only with
      // testability kept on.
      'ENABLE_TESTABILITY=YES',
      // The test bundles carry no macOS deployment target and would default to the SDK version,
      // which xcodebuild refuses to launch on a Mac running an older macOS.
      'MACOSX_DEPLOYMENT_TARGET=14.0',
      // Release builds every architecture by default; the benchmarks run only on this Mac.
      'ONLY_ACTIVE_ARCH=YES'
    );
  } else {
    // Spread parallelizable testables across multiple simulator clones. Without an explicit
    // worker count, xcodebuild tends to stick to a single clone for this kind of load.
    args.push('-parallel-testing-enabled', 'YES', '-parallel-testing-worker-count', '3');
  }
  const cwd = Directories.getExpoRepositoryRootDir();

  // Without NSUnbufferedIO, xcodebuild buffers its output when writing to a pipe, so test
  // results would show up in delayed bursts instead of streaming line by line.
  const env = { ...process.env, NSUnbufferedIO: 'YES' };

  if (benchmarks) {
    // Print only the `[benchmark]` result lines, errors and the verdict, and keep the full
    // xcodebuild output in a log file. xcbeautify would drop the result lines, which the test
    // process prints to stdout. The Catalyst test host logs a CoreData XPC error on every
    // launch that has nothing to do with the tests.
    const logPath = path.join(RESULTS_DIR, `${scheme}.log`);
    await fs.ensureDir(RESULTS_DIR);
    const command =
      ['xcodebuild', ...args].map((arg) => `'${arg.replace(/'/g, `'\\''`)}'`).join(' ') +
      ` 2>&1 | tee '${logPath}'` +
      ` | grep --line-buffered -E '\\[benchmark\\]|error:|\\*\\* TEST'` +
      ` | grep --line-buffered -v 'CoreData: error: Failed to create NSXPCConnection'`;
    console.log(`Full xcodebuild output: ${logPath}\n`);
    await spawnAsync('bash', ['-o', 'pipefail', '-c', command], { cwd, env, stdio: 'inherit' });
    return;
  }

  if (useXcbeautify) {
    // The github-actions renderer emits `::error`/`::warning` annotations with file and line
    // for compile errors and test failures.
    const xcbeautify = isGithubActions ? 'xcbeautify --renderer github-actions' : 'xcbeautify';
    // Pipe through xcbeautify while preserving xcodebuild's exit code. Single quotes within
    // an argument (e.g. a repo path like /Users/O'Brien/…) must be escaped for the shell.
    const command =
      ['xcodebuild', ...args].map((arg) => `'${arg.replace(/'/g, `'\\''`)}'`).join(' ') +
      ` 2>&1 | ${xcbeautify}`;
    await spawnAsync('bash', ['-o', 'pipefail', '-c', command], { cwd, env, stdio: 'inherit' });
  } else {
    await spawnAsync('xcodebuild', args, { cwd, env, stdio: 'inherit' });
  }
}

function getResultBundlePath(scheme: string): string {
  return path.join(RESULTS_DIR, `${scheme}.xcresult`);
}

type TestFailure = {
  target: string;
  test: string;
  message: string;
  /**
   * Relative to the repository root when the file is in the repository.
   */
  file: string | null;
  line: number | null;
};

type ResultBundleNode = {
  nodeType?: string;
  name?: string;
  result?: string;
  sourceLocation?: { filePath: string; lineNumber: number };
  children?: ResultBundleNode[];
};

/**
 * Reads the failed tests from the result bundle, with their failure messages and source
 * locations. Returns an empty list when the bundle can't be read or has no test results, for
 * example after a build failure.
 */
async function readTestFailuresAsync(resultBundlePath: string): Promise<TestFailure[]> {
  let testNodes: ResultBundleNode[];
  try {
    const { stdout } = await spawnAsync('xcrun', [
      'xcresulttool',
      'get',
      'test-results',
      'tests',
      '--path',
      resultBundlePath,
    ]);
    testNodes = JSON.parse(stdout).testNodes;
  } catch {
    return [];
  }
  const repoRoot = Directories.getExpoRepositoryRootDir();
  const failures: TestFailure[] = [];

  const collectMessages = (node: ResultBundleNode, messages: ResultBundleNode[]) => {
    for (const child of node.children ?? []) {
      if (child.nodeType === 'Failure Message') {
        messages.push(child);
      } else if (child.nodeType !== 'Test Value') {
        collectMessages(child, messages);
      }
    }
    return messages;
  };

  const visit = (node: ResultBundleNode, target: string) => {
    if (node.nodeType === 'Unit test bundle') {
      target = node.name ?? target;
    }
    if (node.nodeType === 'Test Case' && node.result === 'Failed') {
      const messages = collectMessages(node, []);
      if (!messages.length) {
        messages.push({ name: 'The test failed.' });
      }
      for (const message of messages) {
        const filePath = message.sourceLocation?.filePath;
        const relativePath = filePath ? path.relative(repoRoot, filePath) : null;
        failures.push({
          target,
          test: node.name ?? 'unknown test',
          message: message.name ?? '',
          file: relativePath && !relativePath.startsWith('..') ? relativePath : (filePath ?? null),
          line: message.sourceLocation?.lineNumber ?? null,
        });
      }
      return;
    }
    for (const child of node.children ?? []) {
      visit(child, target);
    }
  };
  for (const node of testNodes ?? []) {
    visit(node, 'unknown target');
  }
  return failures;
}

function formatLocation(failure: TestFailure): string | null {
  if (!failure.file) {
    return null;
  }
  return failure.line != null ? `${failure.file}:${failure.line}` : failure.file;
}

async function reportTestFailuresAsync(failures: TestFailure[]) {
  console.log(chalk.red.bold(`\nTest failures (${failures.length}):`));
  for (const failure of failures) {
    const location = formatLocation(failure);
    console.log(`- ${chalk.bold(`${failure.target}: ${failure.test}`)}`);
    if (location) {
      console.log(`  ${location}`);
    }
    console.log(`  ${failure.message.replace(/\n/g, '\n  ')}`);
  }
  console.log();

  if (!isGithubActions) {
    return;
  }
  // Workflow command values can't contain newlines, and properties can't contain `:` or `,`.
  const escapeData = (value: string) =>
    value.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  const escapeProperty = (value: string) =>
    escapeData(value).replace(/:/g, '%3A').replace(/,/g, '%2C');
  for (const failure of failures) {
    const properties = [
      failure.file && `file=${escapeProperty(failure.file)}`,
      failure.line != null && `line=${failure.line}`,
      `title=${escapeProperty(`${failure.target}: ${failure.test}`)}`,
    ].filter(Boolean);
    console.log(`::error ${properties.join(',')}::${escapeData(failure.message)}`);
  }

  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    const cell = (value: string) => value.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
    const rows = failures.map((failure) => {
      const location = formatLocation(failure);
      return `| ${cell(failure.target)} | ${cell(failure.test)} | ${location ? cell(location) : ''} | ${cell(failure.message)} |`;
    });
    await fs.appendFile(
      summaryPath,
      [
        '### iOS unit test failures',
        '',
        '| Target | Test | Location | Message |',
        '| --- | --- | --- | --- |',
        ...rows,
        '',
      ].join('\n')
    );
  }
}

export async function iosNativeUnitTests({
  packages,
  affected,
  since = 'main',
  benchmarks = false,
}: {
  packages?: string;
  affected?: boolean;
  since?: string;
  benchmarks?: boolean;
}) {
  const allPackages = await Packages.getListOfPackagesAsync();
  const packageNamesFilter = packages ? packages.split(',') : [];

  // An explicit `--packages` list takes precedence over affected-packages detection.
  let affectedFilter: Set<string> | null = null;
  if (affected && !packageNamesFilter.length) {
    try {
      const result = await getAffectedPackagesAsync({
        scmBase: since,
        infraPathPatterns: IOS_INFRA_PATH_PATTERNS,
        ignoredUncommittedPaths: IOS_IGNORED_UNCOMMITTED_PATHS,
      });
      if (result.type === 'infra-changed') {
        console.log(
          `Test infrastructure changed (${chalk.bold(result.changedFile)}) — running all iOS unit tests.\n`
        );
      } else {
        affectedFilter = result.packageNames;
        console.log(`Testing only packages affected since ${chalk.bold(since)}.\n`);
      }
    } catch (error: any) {
      // Fail open: when the detection itself breaks (e.g. the merge base is unreachable in
      // a shallow clone), running everything is always correct — just slower.
      console.log(
        chalk.yellow(
          `Couldn't determine affected packages (${error.message?.trim()}) — running all iOS unit tests.\n`
        )
      );
    }
  }

  const targetsToTest: string[] = [];
  const packagesToTest: string[] = [];
  for (const pkg of allPackages) {
    if (!pkg.podspecName || !pkg.podspecPath || !(await pkg.hasNativeTestsAsync('ios'))) {
      if (packageNamesFilter.includes(pkg.packageName)) {
        throw new Error(`The package ${pkg.packageName} does not include iOS unit tests.`);
      }
      continue;
    }

    if (packageNamesFilter.length > 0 && !packageNamesFilter.includes(pkg.packageName)) {
      continue;
    }
    if (affectedFilter && !affectedFilter.has(pkg.packageName)) {
      continue;
    }

    const pkgTargets = getUnitTestTargets(pkg, { benchmarks });
    if (!pkgTargets.length) {
      if (benchmarks) {
        // Most packages have unit tests and no benchmarks. Only an explicit request is an error.
        if (packageNamesFilter.includes(pkg.packageName)) {
          throw new Error(
            `The package ${pkg.packageName} does not include iOS benchmarks (a \`${BENCHMARK_TEST_SPEC_NAME}\` test spec in its podspec).`
          );
        }
        continue;
      }
      throw new Error(
        `Failed to test package ${pkg.packageName}: no test specs were found in its podspec file(s).`
      );
    }

    targetsToTest.push(...pkgTargets);
    packagesToTest.push(pkg.packageName);
  }

  if (!targetsToTest.length) {
    if (packageNamesFilter.length) {
      throw new Error(
        `No packages were found with the specified names: ${packageNamesFilter.join(', ')}`
      );
    }
    if (affectedFilter) {
      console.log('✅ No affected packages provide iOS unit tests — nothing to run.');
      return;
    }
    if (benchmarks) {
      console.log('✅ No packages provide iOS benchmarks — nothing to run.');
      return;
    }
    // Without this guard, an empty target list would generate a scheme with no testables and
    // `xcodebuild` would exit 0 — a vacuous success masking a broken package/test discovery.
    throw new Error(
      'No iOS unit test targets were found in any package. This likely means the package ' +
        'discovery or podspec scanning is broken, since this repository does contain packages ' +
        'with iOS test specs.'
    );
  }

  const schemeFiles = resolveSchemeFiles(targetsToTest);

  // xcodebuild fails if a result bundle already exists at the given path.
  await fs.remove(RESULTS_DIR);

  // A single target runs its CocoaPods-generated scheme directly. Multiple targets are
  // merged into one generated scheme so everything builds and tests in one `xcodebuild`
  // invocation.
  const scheme = targetsToTest.length === 1 ? targetsToTest[0] : generateMergedScheme(schemeFiles);

  const destination = benchmarks ? CATALYST_DESTINATION : await findSimulatorDestinationAsync();
  const useXcbeautify = !benchmarks && (await isXcbeautifyAvailableAsync());
  if (!benchmarks && !useXcbeautify) {
    console.log(chalk.yellow('xcbeautify not found, falling back to raw xcodebuild output.\n'));
  }

  const what = benchmarks ? 'benchmarks' : 'tests';
  console.log(`Running ${what} for targets:\n- ${targetsToTest.join('\n- ')}\n`);

  try {
    await runTestsAsync(scheme, destination, useXcbeautify, { benchmarks });
  } catch {
    const resultBundlePath = getResultBundlePath(scheme);
    const failures = await readTestFailuresAsync(resultBundlePath);
    if (failures.length) {
      await reportTestFailuresAsync(failures);
      const failedTargets = [...new Set(failures.map((failure) => failure.target))];
      throw new Error(
        `iOS unit ${what} failed in ${failedTargets.join(', ')}. The list above shows each ` +
          `failure. The result bundle is at ${resultBundlePath}.`
      );
    }
    if (isGithubActions) {
      console.log(`::error title=iOS unit tests::Unit ${what} failed, see the log for details`);
    }
    throw new Error(`iOS unit ${what} failed for packages: ${packagesToTest.join(', ')}`);
  }
  console.log(`✅ All unit ${what} passed for the following packages:`, packagesToTest.join(', '));
}

export default (program: any) => {
  program
    .command('ios-native-unit-tests')
    .option(
      '--packages <string>',
      '[optional] Comma-separated list of package names to run unit tests for. Defaults to all packages with unit tests.'
    )
    .option(
      '--affected',
      '[optional] Only test packages affected by changes since `--since` (including their dependents). Ignored when `--packages` is passed.',
      false
    )
    .option(
      '-s, --since <ref>',
      '[optional] Git ref to diff against for `--affected`. Defaults to `main`.',
      'main'
    )
    .option(
      '--benchmarks',
      "[optional] Run the packages' `Benchmarks` test specs instead of their unit tests: Release configuration, natively on the Mac through the Mac Catalyst destination.",
      false
    )
    .description('Runs iOS native unit tests for each package that provides them.')
    .asyncAction(iosNativeUnitTests);
};
