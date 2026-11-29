import assert from 'node:assert/strict';
import { execFileSync, spawnSync, type SpawnSyncReturns } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

/** Compiled to `build/prebuilds/`, so `tools/` is two levels up. */
const toolsDir = path.resolve(__dirname, '../..');
const check = path.join(toolsDir, 'scripts', 'check-spm-manifests.cjs');

const fixtureRoots: string[] = [];
after(() => {
  for (const root of fixtureRoots) fs.rmSync(root, { recursive: true, force: true });
});

function manifest(name: string, targetArguments = ''): string {
  return `// swift-tools-version: 6.2
import PackageDescription

let package = Package(
  name: "${name}",
  targets: [
    .target(name: "${name}"${targetArguments})
  ]
)
`;
}

/** A git repository holding `packages/<directory>/Package.swift` for each entry. */
function fixtureRepo(manifests: Record<string, string>): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'spm-manifests-fixture-')));
  fixtureRoots.push(root);
  for (const [directory, content] of Object.entries(manifests)) {
    const packageRoot = path.join(root, 'packages', directory);
    fs.mkdirSync(path.join(packageRoot, 'Sources', path.basename(directory)), { recursive: true });
    fs.writeFileSync(path.join(packageRoot, 'Package.swift'), content);
  }
  execFileSync('git', ['-c', 'core.fsmonitor=false', 'init', '--quiet'], { cwd: root });
  execFileSync('git', ['-c', 'core.fsmonitor=false', 'add', '--all'], { cwd: root });
  return root;
}

function runCheck(root: string): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [check, '--repo', root], { cwd: root, encoding: 'utf8' });
}

const valid = { alpha: manifest('Alpha'), beta: manifest('Beta') };

describe('check-spm-manifests', () => {
  it('passes when every manifest loads', () => {
    const result = runCheck(fixtureRepo(valid));
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });

  it('fails and names a manifest that does not compile', () => {
    const result = runCheck(fixtureRepo({ ...valid, broken: manifest('Broken') + 'let = \n' }));
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout + result.stderr, /packages\/broken\/Package\.swift/);
    assert.doesNotMatch(result.stdout + result.stderr, /packages\/alpha\/Package\.swift/);
  });

  it('fails and names a manifest with unsafe flags', () => {
    const result = runCheck(
      fixtureRepo({
        ...valid,
        unsafe: manifest('Unsafe', ', swiftSettings: [.unsafeFlags(["-Onone"])]'),
      })
    );
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout + result.stderr, /packages\/unsafe\/Package\.swift.*unsafe/i);
  });

  it('ignores the expo-modules-jsi apple manifest', () => {
    const result = runCheck(
      fixtureRepo({ ...valid, 'expo-modules-jsi/apple': 'not a manifest\n' })
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
});
