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
function fixtureRepo(
  manifests: Record<string, string>,
  layoutExceptions?: Record<string, Record<string, string>>
): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'spm-manifests-fixture-')));
  fixtureRoots.push(root);
  for (const [directory, content] of Object.entries(manifests)) {
    const packageRoot = path.join(root, 'packages', directory);
    fs.mkdirSync(path.join(packageRoot, 'Sources', path.basename(directory)), { recursive: true });
    fs.writeFileSync(path.join(packageRoot, 'Package.swift'), content);
  }
  if (layoutExceptions) {
    fs.mkdirSync(path.join(root, 'tools', 'scripts'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'tools', 'scripts', 'spm-manifest-layout-exceptions.json'),
      JSON.stringify(layoutExceptions)
    );
  }
  execFileSync('git', ['-c', 'core.fsmonitor=false', 'init', '--quiet'], { cwd: root });
  execFileSync('git', ['-c', 'core.fsmonitor=false', 'add', '--all'], { cwd: root });
  return root;
}

function runCheck(root: string): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [check, '--repo', root], { cwd: root, encoding: 'utf8' });
}

const valid = {
  alpha: manifest('Alpha', ', path: "ios/Alpha"'),
  beta: manifest('Beta', ', path: "ios/Beta"'),
};
const sharedFolder = manifest('Shared', ', path: "ios", exclude: ["Tests"]');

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
        unsafe: manifest(
          'Unsafe',
          ', path: "ios/Unsafe", swiftSettings: [.unsafeFlags(["-Onone"])]'
        ),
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

  it('fails and names a target that is not in ios/<name>', () => {
    const result = runCheck(fixtureRepo({ ...valid, shared: sharedFolder }));
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(
      result.stdout + result.stderr,
      /packages\/shared\/Package\.swift: target Shared is in ios; move its files to ios\/Shared/
    );
  });

  it('fails on a target in ios with no exclude', () => {
    const result = runCheck(fixtureRepo({ ...valid, whole: manifest('Whole', ', path: "ios"') }));
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout + result.stderr, /target Whole is in ios;/);
  });

  it('skips the folder rule for a binary target', () => {
    const binary = `// swift-tools-version: 6.2
import PackageDescription

let package = Package(
  name: "Prebuilt",
  targets: [
    .binaryTarget(name: "Prebuilt", path: "Prebuilt.xcframework")
  ]
)
`;
    const result = runCheck(fixtureRepo({ ...valid, prebuilt: binary }));
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });

  it('fails with the file name when the exceptions file is not valid', () => {
    for (const contents of ['{bad', '{"packages/alpha/Package.swift": "oops"}']) {
      const root = fixtureRepo(valid);
      fs.mkdirSync(path.join(root, 'tools', 'scripts'), { recursive: true });
      fs.writeFileSync(
        path.join(root, 'tools', 'scripts', 'spm-manifest-layout-exceptions.json'),
        contents
      );
      const result = runCheck(root);
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stderr, /spm-manifest-layout-exceptions\.json/);
      assert.doesNotMatch(result.stderr, /\n\s+at /);
    }
  });

  it('fails on a target that uses the default path', () => {
    const result = runCheck(fixtureRepo({ ...valid, plain: manifest('Plain') }));
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout + result.stderr, /target Plain is in \(default path\)/);
  });

  it('skips the folder rule for a target in the exceptions file', () => {
    const result = runCheck(
      fixtureRepo(
        { ...valid, shared: sharedFolder },
        { 'packages/shared/Package.swift': { Shared: 'Not yet moved' } }
      )
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });

  it('fails on an exception for a target that follows the folder rule', () => {
    const result = runCheck(
      fixtureRepo(valid, { 'packages/alpha/Package.swift': { Alpha: 'Not yet moved' } })
    );
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(
      result.stdout + result.stderr,
      /packages\/alpha\/Package\.swift: target Alpha .*delete its entry/
    );
  });

  it('fails on an exception for a manifest or target that does not exist', () => {
    const result = runCheck(
      fixtureRepo(valid, {
        'packages/alpha/Package.swift': { Gone: 'Not yet moved' },
        'packages/removed/Package.swift': { Removed: 'Not yet moved' },
      })
    );
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout + result.stderr, /packages\/alpha\/Package\.swift: target Gone /);
    assert.match(result.stdout + result.stderr, /packages\/removed\/Package\.swift/);
  });
});
