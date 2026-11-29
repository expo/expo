#!/usr/bin/env node

// Fails when a checked-in packages/**/Package.swift does not load in SwiftPM or uses unsafeFlags,
// which SwiftPM refuses in a version-pinned dependency.
// Run: node tools/scripts/check-spm-manifests.cjs
// Another checkout: --repo <dir> (default: the checkout holding this script).
const { execFile, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promisify, parseArgs } = require('node:util');

const EXCLUDED = new Set(['packages/expo-modules-jsi/apple/Package.swift']);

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

/**
 * An SDKROOT that names an iOS SDK breaks manifest compilation. SwiftPM writes a lock file per
 * scratch path into TMPDIR, so TMPDIR points into the scratch folder that the run deletes.
 */
function swiftEnv(tmpdir) {
  const { SDKROOT: _sdkroot, ...env } = process.env;
  return tmpdir ? { ...env, TMPDIR: tmpdir } : env;
}

/** Returns the failure message for a manifest, or undefined when it passes. */
async function checkManifest(repo, manifest, scratch, index) {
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
    return (
      `does not load: ${firstErrorLine(error.stderr ?? error.message)}. ` +
      `Fix the manifest; run \`swift package dump-package\` in ${path.dirname(manifest)} to see the full error`
    );
  }
  const unsafe = targetsWithUnsafeFlags(dump);
  if (unsafe.length) {
    return (
      `uses unsafeFlags in target ${unsafe.join(', ')}; SwiftPM refuses them in a version-pinned dependency. ` +
      'Replace them with a typed setting such as define(), headerSearchPath() or linkedFramework()'
    );
  }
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
  const failures = [];
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'check-spm-manifests-'));
  let next = 0;
  async function worker() {
    while (next < manifests.length) {
      const index = next++;
      const manifest = manifests[index];
      const failure = await checkManifest(repo, manifest, scratch, index);
      if (failure) failures.push(`${manifest}: ${failure}`);
    }
  }
  try {
    await Promise.all(Array.from({ length: os.availableParallelism() }, worker));
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }

  for (const failure of failures.sort()) console.error(failure);
  console.log(`Checked ${manifests.length} SwiftPM manifests: ${failures.length} failed.`);
  if (failures.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
