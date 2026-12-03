import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Keep this file zero-dependency and erasable-types-only so CI can run it directly with
// `node tools/src/IosUnitTestsAffected.ts` before `pnpm install`.

// Changes to any of these paths affect how the tests themselves build and run, so
// affected-packages detection must fall back to testing everything — the infrastructure
// must not be able to skip its own validation. For `tools/`, only the modules this command
// is built from are listed (not the whole directory, which changes far too often).
export const IOS_INFRA_PATH_PATTERNS = [
  /^tools\/src\/commands\/(IosNativeUnitTests|NativeUnitTests)\.ts$/,
  /^tools\/src\/(AffectedPackages|IosUnitTestsAffected|Packages|Directories|CocoaPods)\.ts$/,
  /^apps\/bare-expo\/ios\//,
  /^\.github\/workflows\/ios-unit-tests\.yml$/,
  /^packages\/expo-modules-autolinking\//,
  /^packages\/@expo\/internal-scripts\//,
  /^packages\/expo-modules-test-core\//,
  /^pnpm-lock\.yaml$/,
  // CocoaPods and xcodeproj come from the bundle, so gem bumps change how pods install.
  /^Gemfile(\.lock)?$/,
];

// `pod install` routinely dirties Podfile.lock locally; ignore it when uncommitted so local
// `pod install && et native-unit-tests -p ios --affected` doesn't fail open to all suites.
export const IOS_IGNORED_UNCOMMITTED_PATHS = ['apps/bare-expo/ios/Podfile.lock'];

type ExpoModuleConfig = {
  platforms?: string[];
  ios?: { subdirectory?: string; podspecPath?: string };
  apple?: { subdirectory?: string; podspecPath?: string | string[] };
};

type PackageJson = {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};

export type IosUnitTestsPrecheckResult =
  | { shouldRun: true; reason: 'infra-changed'; changedFile: string; packages: string[] }
  | { shouldRun: true; reason: 'affected-packages'; packages: string[] }
  | { shouldRun: false; reason: 'no-ios-tests'; packages: string[] };

function readJsonIfExists<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

function listWorkspacePackageDirs(repoRoot: string): string[] {
  const packagesRoot = path.join(repoRoot, 'packages');
  if (!fs.existsSync(packagesRoot)) {
    return [];
  }
  const dirs: string[] = [];
  for (const entry of fs.readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const fullPath = path.join(packagesRoot, entry.name);
    if (entry.name.startsWith('@')) {
      for (const scoped of fs.readdirSync(fullPath, { withFileTypes: true })) {
        if (!scoped.isDirectory()) {
          continue;
        }
        const scopedPath = path.join(fullPath, scoped.name);
        if (fs.existsSync(path.join(scopedPath, 'package.json'))) {
          dirs.push(scopedPath);
        }
      }
    } else if (fs.existsSync(path.join(fullPath, 'package.json'))) {
      dirs.push(fullPath);
    }
  }
  return dirs;
}

function findPodspecFiles(pkgDir: string, config: ExpoModuleConfig | null): string[] {
  if (config?.ios?.podspecPath) {
    return [path.join(pkgDir, config.ios.podspecPath)];
  }
  if (config?.apple?.podspecPath) {
    const paths = Array.isArray(config.apple.podspecPath)
      ? config.apple.podspecPath
      : [config.apple.podspecPath];
    return paths.map((rel) => path.join(pkgDir, rel));
  }
  const searchDirs = [
    '.',
    config?.ios?.subdirectory ?? 'ios',
    config?.apple?.subdirectory ?? 'apple',
  ];
  for (const sub of searchDirs) {
    const dir = path.join(pkgDir, sub);
    if (!fs.existsSync(dir)) {
      continue;
    }
    const podspecs = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.podspec'))
      .sort()
      .reverse();
    if (podspecs.length > 0) {
      return podspecs.map((name) => path.join(dir, name));
    }
  }
  return [];
}

function packageHasIosUnitTests(pkgDir: string): boolean {
  const config = readJsonIfExists<ExpoModuleConfig>(path.join(pkgDir, 'expo-module.config.json'));
  if (
    config?.platforms &&
    !config.platforms.includes('ios') &&
    !config.platforms.includes('apple')
  ) {
    return false;
  }
  const podspecPaths = findPodspecFiles(pkgDir, config);
  for (const podspecPath of podspecPaths) {
    if (!fs.existsSync(podspecPath)) {
      continue;
    }
    const contents = fs.readFileSync(podspecPath, 'utf8');
    for (const match of contents.matchAll(/test_spec\s+['"]([^'"]*)['"]/g)) {
      if (match[1] !== 'Benchmarks') {
        return true;
      }
    }
  }
  return false;
}

function getCommittedChangedFiles(repoRoot: string, scmBase: string): string[] {
  const mergeBase = execFileSync('git', ['merge-base', scmBase, 'HEAD'], {
    cwd: repoRoot,
    encoding: 'utf8',
  }).trim();
  const stdout = execFileSync(
    'git',
    ['diff', '-z', '--no-renames', '--name-only', `${mergeBase}...HEAD`],
    {
      cwd: repoRoot,
      encoding: 'utf8',
    }
  );
  return stdout.split('\0').filter(Boolean);
}

export function checkAffectedIosUnitTests({
  repoRoot,
  scmBase = 'main',
  changedFiles,
}: {
  repoRoot: string;
  scmBase?: string;
  changedFiles?: string[];
}): IosUnitTestsPrecheckResult {
  const files = changedFiles ?? getCommittedChangedFiles(repoRoot, scmBase);
  const changedInfraFile = files.find((file) =>
    IOS_INFRA_PATH_PATTERNS.some((pattern) => pattern.test(file))
  );
  if (changedInfraFile) {
    return {
      shouldRun: true,
      reason: 'infra-changed',
      changedFile: changedInfraFile,
      packages: [],
    };
  }

  const packageEntries: { relDir: string; name: string }[] = [];
  const dependentsByPackage = new Map<string, Set<string>>();
  const packagesWithIosTests = new Set<string>();

  for (const pkgDir of listWorkspacePackageDirs(repoRoot)) {
    const pkgJson = readJsonIfExists<PackageJson>(path.join(pkgDir, 'package.json'));
    if (!pkgJson?.name) {
      continue;
    }
    const relDir = path.relative(repoRoot, pkgDir).split(path.sep).join('/');
    packageEntries.push({ relDir, name: pkgJson.name });

    const deps = new Set([
      ...Object.keys(pkgJson.dependencies ?? {}),
      ...Object.keys(pkgJson.devDependencies ?? {}),
      ...Object.keys(pkgJson.peerDependencies ?? {}),
      ...Object.keys(pkgJson.optionalDependencies ?? {}),
    ]);
    for (const dep of deps) {
      let dependents = dependentsByPackage.get(dep);
      if (!dependents) {
        dependents = new Set();
        dependentsByPackage.set(dep, dependents);
      }
      dependents.add(pkgJson.name);
    }

    if (packageHasIosUnitTests(pkgDir)) {
      packagesWithIosTests.add(pkgJson.name);
    }
  }

  // Sort longest directory prefix first so nested packages match before parent packages.
  packageEntries.sort((a, b) => b.relDir.length - a.relDir.length);

  const affected = new Set<string>();
  const queue: string[] = [];
  for (const file of files) {
    const owner = packageEntries.find(
      (entry) => file === entry.relDir || file.startsWith(`${entry.relDir}/`)
    );
    if (owner && !affected.has(owner.name)) {
      affected.add(owner.name);
      queue.push(owner.name);
    }
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const dependent of dependentsByPackage.get(current) ?? []) {
      if (!affected.has(dependent)) {
        affected.add(dependent);
        queue.push(dependent);
      }
    }
  }

  const matchingPackages = [...affected].filter((name) => packagesWithIosTests.has(name)).sort();
  if (matchingPackages.length > 0) {
    return { shouldRun: true, reason: 'affected-packages', packages: matchingPackages };
  }
  return { shouldRun: false, reason: 'no-ios-tests', packages: [] };
}

function writeGitHubOutput(shouldRun: boolean): void {
  const outputPath = process.env.GITHUB_OUTPUT;
  if (outputPath) {
    fs.appendFileSync(outputPath, `should-run=${shouldRun}\n`);
  }
}

function main(): void {
  const args = process.argv.slice(2);
  let scmBase = 'main';
  let githubOutput = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--since' && args[i + 1]) {
      scmBase = args[++i];
    } else if (args[i] === '--github-output') {
      githubOutput = true;
    }
  }

  try {
    const result = checkAffectedIosUnitTests({ repoRoot: process.cwd(), scmBase });
    if (githubOutput) {
      writeGitHubOutput(result.shouldRun);
    }
    if (result.reason === 'infra-changed') {
      console.log(`Test infrastructure changed (${result.changedFile}) — running iOS unit tests.`);
    } else if (result.reason === 'affected-packages') {
      console.log(
        `Affected iOS unit test packages (${result.packages.length}): ${result.packages.join(', ')}`
      );
    } else {
      console.log('✅ No affected packages provide iOS unit tests — skipping macOS setup.');
    }
  } catch (error: any) {
    console.warn(
      `Couldn't pre-check affected iOS unit tests (${error?.message?.trim() ?? error}) — falling back to full job.`
    );
    if (githubOutput) {
      writeGitHubOutput(true);
    }
  }
}

if (
  process.argv[1] &&
  path.basename(process.argv[1]).replace(/\.[cm]?[jt]s$/, '') === 'IosUnitTestsAffected'
) {
  main();
}
