import fs from 'fs-extra';
import assert from 'node:assert/strict';
import os from 'node:os';
import { describe, it } from 'node:test';
import path from 'path';
import { glob } from 'tinyglobby';

import { getExpoRepositoryRootDir } from '../Directories';
import type { SPMConfig } from './SPMConfig.types';
import { getTargetExcludePatterns } from './SPMGenerator';

describe('getTargetExcludePatterns', () => {
  it('appends the default test exclusion to the target excludes', () => {
    assert.deepEqual(getTargetExcludePatterns({ exclude: ['barcode-scanning/**'] }), [
      'barcode-scanning/**',
      '**/Tests/**',
      '**/*Tests/**',
    ]);
  });

  it('excludes tests for a target without any excludes', () => {
    assert.deepEqual(getTargetExcludePatterns({}), ['**/Tests/**', '**/*Tests/**']);
  });

  it('keeps unit test sources out of a globbed source tree', async () => {
    const sourceDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spm-test-exclusion-'));
    try {
      await fs.outputFile(path.join(sourceDir, 'Foo.swift'), 'struct Foo {}');
      await fs.outputFile(path.join(sourceDir, 'Tests', 'FooTests.swift'), 'import Testing');
      await fs.outputFile(path.join(sourceDir, 'Nested', 'Bar.swift'), 'struct Bar {}');
      await fs.outputFile(
        path.join(sourceDir, 'Nested', 'Tests', 'BarTests.swift'),
        'import Testing'
      );

      const files = await glob('**/*.swift', {
        cwd: sourceDir,
        ignore: getTargetExcludePatterns({}),
      });

      assert.deepEqual(files.sort(), ['Foo.swift', 'Nested/Bar.swift']);
    } finally {
      await fs.remove(sourceDir);
    }
  });

  it('keeps sources in a <Target>Tests folder out of a globbed source tree', async () => {
    const sourceDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spm-test-exclusion-'));
    try {
      await fs.outputFile(path.join(sourceDir, 'Foo.swift'), 'struct Foo {}');
      await fs.outputFile(path.join(sourceDir, 'FooTests.swift'), 'struct FooTests {}');
      await fs.outputFile(path.join(sourceDir, 'FooTests', 'BarSpec.swift'), 'import Testing');

      const files = await glob('**/*.swift', {
        cwd: sourceDir,
        ignore: getTargetExcludePatterns({}),
      });

      assert.deepEqual(files.sort(), ['Foo.swift', 'FooTests.swift']);
    } finally {
      await fs.remove(sourceDir);
    }
  });
});

describe('expo-camera source selection', () => {
  it('excludes ios/Tests even though spm.config.json does not list it', async () => {
    const packagePath = path.join(getExpoRepositoryRootDir(), 'packages/expo-camera');
    const config: SPMConfig = await fs.readJson(path.join(packagePath, 'spm.config.json'));
    const product = config.products.find(({ name }) => name === 'ExpoCamera');
    assert.ok(product, 'expo-camera must declare an ExpoCamera product');
    const target = product.targets.find((candidate) => candidate.type === 'swift');
    assert.ok(target, 'expo-camera must declare a Swift target');
    assert.ok(
      !(target.exclude ?? []).includes('Tests/**'),
      'this regression test is pointless once the config excludes tests itself'
    );
    assert.ok(
      target.path,
      'expo-camera builds from spm.config.json, so its Swift target must declare a path'
    );

    const files = await glob(target.pattern ?? '**/*.swift', {
      expandDirectories: false,
      cwd: path.join(packagePath, target.path),
      ignore: getTargetExcludePatterns(target),
    });

    assert.deepEqual(
      files.filter((file) => file.startsWith('Tests/')),
      []
    );
    assert.ok(files.length > 0, 'expo-camera must still contribute Swift sources');
  });
});

describe('expo-sqlite source selection', () => {
  it('keeps the Benchmarks test spec out of the framework sources', async () => {
    const packagePath = path.join(getExpoRepositoryRootDir(), 'packages/expo-sqlite');
    const config: SPMConfig = await fs.readJson(path.join(packagePath, 'spm.config.json'));
    const product = config.products.find(({ name }) => name === 'ExpoSQLite');
    assert.ok(product, 'expo-sqlite must declare an ExpoSQLite product');
    const target = product.targets.find((candidate) => candidate.type === 'swift');
    assert.ok(target, 'expo-sqlite must declare a Swift target');
    assert.ok(target.path, 'expo-sqlite Swift target must declare a path');

    const files = await glob(target.pattern ?? '**/*.swift', {
      expandDirectories: false,
      cwd: path.join(packagePath, target.path),
      ignore: getTargetExcludePatterns(target),
    });

    assert.deepEqual(
      files.filter((file) => file.startsWith('Benchmarks/')),
      []
    );
    assert.ok(files.length > 0, 'expo-sqlite must still contribute Swift sources');
  });
});

describe('dev tools source selection', () => {
  for (const [packageName, targetName] of [
    ['expo-dev-menu', 'EXDevMenu'],
    ['expo-dev-launcher', 'EXDevLauncher'],
  ]) {
    it(`keeps ios/${targetName}Tests out of the ${packageName} framework sources`, async () => {
      const packagePath = path.join(getExpoRepositoryRootDir(), 'packages', packageName);
      const config: SPMConfig = await fs.readJson(path.join(packagePath, 'spm.config.json'));
      const target = config.products
        .flatMap(({ targets }) => targets)
        .filter((candidate) => candidate.type === 'swift')
        .find(({ name }) => name === targetName);
      assert.ok(target?.path, `${packageName} must declare a ${targetName} target with a path`);

      const files = await glob(target.pattern ?? '**/*.swift', {
        expandDirectories: false,
        cwd: path.join(packagePath, target.path),
        ignore: getTargetExcludePatterns(target),
      });

      assert.deepEqual(
        files.filter((file) => file.startsWith(`${targetName}Tests/`)),
        []
      );
      assert.ok(files.length > 0, `${packageName} must still contribute Swift sources`);
    });
  }
});
