#!/usr/bin/env node

// Fails when a checked-in packages/**/Package.swift does not load in SwiftPM, uses unsafeFlags,
// which SwiftPM refuses in a version-pinned dependency, or has a target outside ios/<target name>
// that LAYOUT_EXCEPTIONS does not list.
// Run: node tools/scripts/check-spm-manifests.cjs
// Another checkout: --repo <dir> (default: the checkout holding this script).
const { execFile, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promisify, parseArgs } = require('node:util');

const EXCLUDED = new Set(['packages/expo-modules-jsi/apple/Package.swift']);
const LAYOUT_EXCEPTIONS = 'tools/scripts/spm-manifest-layout-exceptions.json';

function manifestPaths(repo) {
  return execFileSync(
    'git',
    ['-c', 'core.fsmonitor=false', 'ls-files', '-z', 'packages/**/Package.swift'],
    { cwd: repo, encoding: 'utf8' }
  )
    .split('\0')
    .filter((file) => file && !EXCLUDED.has(file));
}

/** The compiler diagnostic (`<line>:<column>: error: ...`) if any; SwiftPM's own first line is the whole swiftc command. */
function firstErrorLine(stderr) {
  const lines = stderr
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const diagnostic = lines.map((line) => line.match(/:(\d+:\d+: error: .*)$/)?.[1]).find(Boolean);
  return diagnostic ?? lines.find((line) => line.includes('error:')) ?? lines[0] ?? 'no output';
}

/** Names of the targets in a `swift package dump-package` result that use `unsafeFlags`. */
function targetsWithUnsafeFlags(dump) {
  return dump.targets
    .filter((target) => (target.settings ?? []).some((setting) => setting.kind?.unsafeFlags))
    .map((target) => target.name);
}

/** A binary target has no source folder. */
function targetsOutsideOwnFolder(dump) {
  return dump.targets.filter(
    (target) => target.type !== 'binary' && target.path !== `ios/${target.name}`
  );
}

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** `{ [manifest]: { [target]: reason } }`; a missing file lists nothing. */
function readLayoutExceptions(repo) {
  let exceptions;
  try {
    exceptions = JSON.parse(fs.readFileSync(path.join(repo, LAYOUT_EXCEPTIONS), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    exitWithInvalidExceptions(error.message);
  }
  if (!isPlainObject(exceptions)) exitWithInvalidExceptions('the top level is not an object');
  for (const [manifest, targets] of Object.entries(exceptions)) {
    if (!isPlainObject(targets)) {
      exitWithInvalidExceptions(`the value of "${manifest}" is not an object of target reasons`);
    }
  }
  return exceptions;
}

function exitWithInvalidExceptions(detail) {
  console.error(
    `Unable to read ${LAYOUT_EXCEPTIONS}: ${detail}. ` +
      'Fix the file so it is JSON shaped as { "<manifest path>": { "<target>": "<reason>" } }.'
  );
  process.exit(1);
}

/**
 * An SDKROOT that names an iOS SDK breaks manifest compilation. SwiftPM writes a lock file per
 * scratch path into TMPDIR, so TMPDIR points into the scratch folder that the run deletes.
 */
function swiftEnv(tmpdir) {
  const { SDKROOT: _sdkroot, ...env } = process.env;
  return tmpdir ? { ...env, TMPDIR: tmpdir } : env;
}

/** Returns the failure lines for a manifest; empty when it passes. */
async function checkManifest(repo, manifest, scratch, index, layoutExceptions) {
  let dump;
  try {
    const { stdout } = await promisify(execFile)(
      'swift',
      [
        'package',
        '--package-path',
        path.join(repo, path.dirname(manifest)),
        '--scratch-path',
        path.join(scratch, String(index)),
        'dump-package',
      ],
      { env: swiftEnv(scratch), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
    );
    dump = JSON.parse(stdout);
  } catch (error) {
    return [
      `${manifest}: does not load: ${firstErrorLine(error.stderr ?? error.message)}. ` +
        `Fix the manifest; run \`swift package dump-package\` in ${path.dirname(manifest)} to see the full error`,
    ];
  }
  const failures = [];
  const unsafe = targetsWithUnsafeFlags(dump);
  if (unsafe.length) {
    failures.push(
      `${manifest}: uses unsafeFlags in target ${unsafe.join(', ')}; SwiftPM refuses them in a version-pinned dependency. ` +
        'Replace them with a typed setting such as define(), headerSearchPath() or linkedFramework()'
    );
  }
  const outside = targetsOutsideOwnFolder(dump);
  for (const { name, path: targetPath } of outside) {
    if (Object.hasOwn(layoutExceptions, name)) continue;
    failures.push(
      `${manifest}: target ${name} is in ${targetPath ?? '(default path)'}; ` +
        `move its files to ios/${name} and set path: "ios/${name}", or record an exception in ${LAYOUT_EXCEPTIONS}`
    );
  }
  for (const name of Object.keys(layoutExceptions)) {
    if (outside.some((target) => target.name === name)) continue;
    const state = dump.targets.some((target) => target.name === name)
      ? `is in ios/${name}`
      : 'does not exist';
    failures.push(
      `${manifest}: target ${name} ${state} but has an exception in ${LAYOUT_EXCEPTIONS}; delete its entry`
    );
  }
  return failures;
}

function ensureSwift() {
  try {
    execFileSync('swift', ['--version'], { env: swiftEnv(), stdio: 'ignore' });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    console.error(
      'Unable to check the SwiftPM manifests: the swift command is not on PATH.\n' +
        'Install a Swift 6.2 or later toolchain (Xcode on macOS, swift.org/install on Linux), then run this script again.'
    );
    process.exit(1);
  }
}

async function main() {
  const { values } = parseArgs({ options: { repo: { type: 'string' } } });
  const repo = path.resolve(values.repo ?? path.join(__dirname, '../..'));
  ensureSwift();

  const manifests = manifestPaths(repo);
  const layoutExceptions = readLayoutExceptions(repo);
  const failures = Object.keys(layoutExceptions)
    .filter((manifest) => !manifests.includes(manifest))
    .map(
      (manifest) =>
        `${manifest}: is not a checked SwiftPM manifest but has exceptions in ${LAYOUT_EXCEPTIONS}; delete its entry`
    );
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'check-spm-manifests-'));
  let next = 0;
  async function worker() {
    while (next < manifests.length) {
      const index = next++;
      const manifest = manifests[index];
      failures.push(
        ...(await checkManifest(repo, manifest, scratch, index, layoutExceptions[manifest] ?? {}))
      );
    }
  }
  try {
    await Promise.all(Array.from({ length: os.availableParallelism() }, worker));
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }

  for (const failure of failures.sort()) console.error(failure);
  console.log(`Checked ${manifests.length} SwiftPM manifests: ${failures.length} problems.`);
  if (failures.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
