import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import * as Directories from './Directories';
import { checkAffectedIosUnitTests } from './IosUnitTestsAffected';

describe('checkAffectedIosUnitTests', () => {
  const repoRoot = Directories.getExpoRepositoryRootDir();

  it('returns shouldRun=false for packages with no iOS test_spec and no tested dependents', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'expotools-ios-no-tests-'));
    try {
      await fs.mkdir(path.join(tmp, 'packages/pkg-untested/ios'), { recursive: true });
      await fs.writeFile(
        path.join(tmp, 'packages/pkg-untested/package.json'),
        JSON.stringify({ name: 'pkg-untested' })
      );
      await fs.writeFile(
        path.join(tmp, 'packages/pkg-untested/ios/PkgUntested.podspec'),
        `Pod::Spec.new do |s|\n  s.name = 'PkgUntested'\nend\n`
      );

      await fs.mkdir(path.join(tmp, 'packages/pkg-other-tested/ios'), { recursive: true });
      await fs.writeFile(
        path.join(tmp, 'packages/pkg-other-tested/package.json'),
        JSON.stringify({ name: 'pkg-other-tested' })
      );
      await fs.writeFile(
        path.join(tmp, 'packages/pkg-other-tested/ios/PkgOtherTested.podspec'),
        `Pod::Spec.new do |s|\n  s.test_spec 'Tests' do |t|\n  end\nend\n`
      );

      const result = checkAffectedIosUnitTests({
        repoRoot: tmp,
        changedFiles: ['packages/pkg-untested/ios/View.swift'],
      });
      assert.equal(result.shouldRun, false);
      assert.equal(result.reason, 'no-ios-tests');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('returns shouldRun=true for packages with iOS test_specs and their dependents', () => {
    const contactsResult = checkAffectedIosUnitTests({
      repoRoot,
      changedFiles: ['packages/expo-contacts/ios/ContactsModule.swift'],
    });
    assert.equal(contactsResult.shouldRun, true);
    assert.equal(contactsResult.reason, 'affected-packages');
    assert.equal(contactsResult.packages.includes('expo-contacts'), true);

    const coreResult = checkAffectedIosUnitTests({
      repoRoot,
      changedFiles: ['packages/expo-modules-core/ios/Module.swift'],
    });
    assert.equal(coreResult.shouldRun, true);
    assert.equal(coreResult.reason, 'affected-packages');
    assert.equal(coreResult.packages.includes('expo-modules-core'), true);
    assert.equal(coreResult.packages.includes('expo-updates'), true);
  });

  it('returns infra-changed for test infrastructure paths', () => {
    const result = checkAffectedIosUnitTests({
      repoRoot,
      changedFiles: ['apps/bare-expo/ios/Podfile.lock'],
    });
    assert.equal(result.shouldRun, true);
    assert.equal(result.reason, 'infra-changed');
  });

  it('propagates reverse dependencies and ignores Benchmarks-only test_specs', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'expotools-ios-precheck-'));
    try {
      await fs.mkdir(path.join(tmp, 'packages/pkg-base/ios'), { recursive: true });
      await fs.writeFile(
        path.join(tmp, 'packages/pkg-base/package.json'),
        JSON.stringify({ name: 'pkg-base' })
      );
      await fs.writeFile(
        path.join(tmp, 'packages/pkg-base/ios/PkgBase.podspec'),
        `Pod::Spec.new do |s|\n  s.test_spec 'Benchmarks' do |t|\n  end\nend\n`
      );

      await fs.mkdir(path.join(tmp, 'packages/pkg-consumer/ios'), { recursive: true });
      await fs.writeFile(
        path.join(tmp, 'packages/pkg-consumer/package.json'),
        JSON.stringify({ name: 'pkg-consumer', dependencies: { 'pkg-base': 'workspace:*' } })
      );
      await fs.writeFile(
        path.join(tmp, 'packages/pkg-consumer/ios/PkgConsumer.podspec'),
        `Pod::Spec.new do |s|\n  s.test_spec 'Tests' do |t|\n  end\nend\n`
      );

      const transitive = checkAffectedIosUnitTests({
        repoRoot: tmp,
        changedFiles: ['packages/pkg-base/ios/Base.swift'],
      });
      assert.equal(transitive.shouldRun, true);
      assert.deepEqual(transitive.packages, ['pkg-consumer']);

      await fs.rm(path.join(tmp, 'packages/pkg-consumer'), { recursive: true, force: true });
      const benchOnly = checkAffectedIosUnitTests({
        repoRoot: tmp,
        changedFiles: ['packages/pkg-base/ios/Base.swift'],
      });
      assert.equal(benchOnly.shouldRun, false);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});
