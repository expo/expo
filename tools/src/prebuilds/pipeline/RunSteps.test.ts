/**
 * Tests for RunSteps helper functions:
 *  - resolveFlavorTemplatedPath
 *  - sortPackagesByDependencies
 *  - collectSharedSPMDependencies
 *  - expandWithUnbuiltDependencies
 */
import fs from 'fs';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import os from 'os';
import path from 'path';
import stripAnsi from 'strip-ansi';

import type { SPMPackageSource } from '../ExternalPackage';
import type {
  SPMProduct,
  SPMPackageDependencyConfig,
  SPMPackageVariantConfig,
} from '../SPMConfig.types';
import {
  resolveFlavorTemplatedPath,
  sortPackagesByDependencies,
  collectSharedSPMDependencies,
  CACHE_DEPS,
  expandWithUnbuiltDependencies,
  rebindExternalPackagesToBundledVersions,
} from './RunSteps';

// ---------------------------------------------------------------------------
// Stub helpers
// ---------------------------------------------------------------------------

function makePkg(
  name: string,
  products: SPMProduct[] = [],
  overrides: Partial<SPMPackageSource> = {}
): SPMPackageSource {
  return {
    path: `/repo/packages/${name}`,
    buildPath: `/repo/packages/precompile/.build/${name}`,
    packageName: name,
    packageVersion: '1.0.0',
    getSwiftPMConfiguration: () => ({ products }),
    ...overrides,
  };
}

function makeProduct(name: string, externalDeps: string[] = []): SPMProduct {
  return {
    name,
    podName: name,
    platforms: ['iOS(.v15)'],
    targets: [],
    externalDependencies: externalDeps.length > 0 ? externalDeps : undefined,
  };
}

function makeSourceOnlyProduct(name: string, externalDeps: string[] = []): SPMProduct {
  return { ...makeProduct(name, externalDeps), sourceOnly: true };
}

function makeSwiftProduct(
  name: string,
  externalDeps: string[] = [],
  targetPath: string = 'ios'
): SPMProduct {
  return {
    ...makeProduct(name, externalDeps),
    targets: [
      {
        type: 'swift',
        name,
        path: targetPath,
        pattern: '**/*.swift',
      },
    ],
  };
}

/** A non-framework target that names no directory, so its layout has to come from elsewhere. */
function makePathlessTargetProduct(name: string, externalDeps: string[] = []): SPMProduct {
  return {
    ...makeProduct(name, externalDeps),
    targets: [{ type: 'swift', name, pattern: '**/*.swift' }],
  };
}

/** Mode B: the checked-in manifest names the sources, so the config target needs neither a path
 * nor a pattern — and the resolver rejects a pattern outright. */
function makeCheckedInManifestProduct(
  name: string,
  externalDeps: string[] = [],
  targetPath?: string
): SPMProduct {
  return {
    ...makeProduct(name, externalDeps),
    targets: [{ type: 'swift', name, path: targetPath }],
  };
}

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'runsteps-'));
  try {
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Runs `fn` against the `packages/` directory of a temporary repository root. Only a package
 * directly under the repository packages directory can carry a checked-in `Package.swift`, so a
 * Mode B fixture has to live under one.
 */
async function withTempPackagesDir<T>(fn: (packagesDir: string) => Promise<T>): Promise<T> {
  const originalRoot = process.env.EXPO_ROOT_DIR;
  return withTempDir(async (repoRoot) => {
    process.env.EXPO_ROOT_DIR = repoRoot;
    try {
      return await fn(path.join(repoRoot, 'packages'));
    } finally {
      if (originalRoot === undefined) delete process.env.EXPO_ROOT_DIR;
      else process.env.EXPO_ROOT_DIR = originalRoot;
    }
  });
}

/** Converts `pkg` to Mode B: the manifest that takes over naming `productName`'s sources. */
function writeCheckedInManifest(
  pkg: SPMPackageSource,
  productName: string,
  sourcePath: string,
  mtime: Date,
  { exclude = [], resources = [] }: { exclude?: string[]; resources?: string[] } = {}
) {
  const copies = resources.map((resource) => `.copy(${JSON.stringify(resource)})`).join(', ');
  writeFileWithMtime(
    path.join(pkg.path, 'Package.swift'),
    `// swift-tools-version: 5.9
import PackageDescription

let package = Package(
  name: "${pkg.packageName}",
  products: [.library(name: "${productName}", targets: ["${productName}"])],
  targets: [.target(name: "${productName}", path: "${sourcePath}", exclude: ${JSON.stringify(exclude)}, resources: [${copies}])]
)
`,
    mtime
  );
}

/** The lines `logger.info` wrote while `fn` executed, without their colour codes. */
async function captureInfo(fn: () => Promise<void>): Promise<string[]> {
  const lines: string[] = [];
  const original = console.info;
  console.info = (...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  };
  try {
    await fn();
  } finally {
    console.info = original;
  }
  return lines.map(stripAnsi);
}

function writeFileWithMtime(filePath: string, content: string, mtime: Date) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
  fs.utimesSync(filePath, mtime, mtime);
}

function writeFrameworkWithMtime(
  buildPath: string,
  productName: string,
  flavor: 'debug' | 'release',
  mtime: Date
) {
  const frameworkPath = path.join(
    buildPath,
    'output',
    flavor,
    'xcframeworks',
    `${productName}.xcframework`
  );
  writeFileWithMtime(path.join(frameworkPath, 'Info.plist'), '<plist />', mtime);
}

function makeTempPackage(
  root: string,
  name: string,
  products: SPMProduct[],
  sourceMtime: Date
): SPMPackageSource {
  const packagePath = path.join(root, name.replace('/', '__'));
  const buildPath = path.join(root, '.build', name);
  writeFileWithMtime(path.join(packagePath, 'package.json'), JSON.stringify({ name }), sourceMtime);
  writeFileWithMtime(path.join(packagePath, 'spm.config.json'), '{}', sourceMtime);

  for (const product of products) {
    for (const target of product.targets) {
      if (target.type === 'framework') continue;
      // A target whose layout lives in a checked-in Package.swift names no directory to seed.
      if (!target.path) continue;
      writeFileWithMtime(
        path.join(packagePath, target.path, `${target.name}.swift`),
        'public struct Example {}',
        sourceMtime
      );
    }
  }

  return makePkg(name, products, { path: packagePath, buildPath });
}

// ---------------------------------------------------------------------------
// resolveFlavorTemplatedPath
// ---------------------------------------------------------------------------

describe('resolveFlavorTemplatedPath', () => {
  it('returns undefined for undefined input', () => {
    assert.equal(resolveFlavorTemplatedPath(undefined, 'Debug'), undefined);
  });

  it('returns path unchanged when no placeholder', () => {
    assert.equal(
      resolveFlavorTemplatedPath('/path/to/file.tar.gz', 'Debug'),
      '/path/to/file.tar.gz'
    );
  });

  it('substitutes {flavor} with Debug', () => {
    assert.equal(
      resolveFlavorTemplatedPath('/path/{flavor}/react.tar.gz', 'Debug'),
      '/path/Debug/react.tar.gz'
    );
  });

  it('substitutes {flavor} with Release', () => {
    assert.equal(
      resolveFlavorTemplatedPath('/path/{flavor}/react.tar.gz', 'Release'),
      '/path/Release/react.tar.gz'
    );
  });

  it('substitutes {Flavor} case-insensitively', () => {
    assert.equal(
      resolveFlavorTemplatedPath('/path/{Flavor}/react.tar.gz', 'Debug'),
      '/path/Debug/react.tar.gz'
    );
  });

  it('substitutes multiple occurrences', () => {
    assert.equal(
      resolveFlavorTemplatedPath('{flavor}/path/{flavor}.tar.gz', 'Release'),
      'Release/path/Release.tar.gz'
    );
  });
});

// ---------------------------------------------------------------------------
// rebindExternalPackagesToBundledVersions
// ---------------------------------------------------------------------------

describe('rebindExternalPackagesToBundledVersions', () => {
  it('rewrites path and packageVersion for packages listed in bundledNativeModules', () => {
    const pkg = makePkg('rn-safe-area', [], { path: '/before', packageVersion: '5.6.2' });
    rebindExternalPackagesToBundledVersions([pkg], { 'rn-safe-area': '~5.7.0' }, () => ({
      path: '/after',
      version: '5.7.0',
    }));
    assert.equal(pkg.packageVersion, '5.7.0');
    assert.equal(pkg.path, '/after');
  });

  it('throws with an actionable error when no installed version satisfies the bundled range', () => {
    const pkg = makePkg('rn-safe-area', [], { path: '/before', packageVersion: '5.6.2' });
    assert.throws(
      () =>
        rebindExternalPackagesToBundledVersions([pkg], { 'rn-safe-area': '~5.7.0' }, () => null),
      (err: Error) =>
        err.message.includes('rn-safe-area') &&
        err.message.includes('~5.7.0') &&
        err.message.includes('bundledNativeModules.json') &&
        err.message.includes('pnpm install')
    );
  });

  it('leaves packages absent from the bundled map untouched', () => {
    const pkg = makePkg('private-pkg', [], { path: '/before', packageVersion: '0.0.1' });
    let resolverCalled = false;
    rebindExternalPackagesToBundledVersions([pkg], { 'something-else': '1.0.0' }, () => {
      resolverCalled = true;
      return null;
    });
    assert.equal(resolverCalled, false);
    assert.equal(pkg.packageVersion, '0.0.1');
    assert.equal(pkg.path, '/before');
  });
});

// ---------------------------------------------------------------------------
// sortPackagesByDependencies
// ---------------------------------------------------------------------------

describe('sortPackagesByDependencies', () => {
  it('returns same order when no packages have deps', () => {
    const a = makePkg('a', [makeProduct('A')]);
    const b = makePkg('b', [makeProduct('B')]);
    const { sorted } = sortPackagesByDependencies([a, b]);
    assert.deepEqual(
      sorted.map((p) => p.packageName),
      ['a', 'b']
    );
  });

  it('sorts linear chain: A depends on B → B first', () => {
    const productA = makeProduct('ProductA', ['b/ProductB']);
    const productB = makeProduct('ProductB');
    const a = makePkg('a', [productA]);
    const b = makePkg('b', [productB]);
    const { sorted } = sortPackagesByDependencies([a, b]);
    assert.deepEqual(
      sorted.map((p) => p.packageName),
      ['b', 'a']
    );
  });

  it('handles three-level chain: C→B→A', () => {
    const productC = makeProduct('ProductC', ['b/ProductB']);
    const productB = makeProduct('ProductB', ['a/ProductA']);
    const productA = makeProduct('ProductA');
    const c = makePkg('c', [productC]);
    const b = makePkg('b', [productB]);
    const a = makePkg('a', [productA]);
    const { sorted } = sortPackagesByDependencies([c, b, a]);
    assert.deepEqual(
      sorted.map((p) => p.packageName),
      ['a', 'b', 'c']
    );
  });

  it('handles circular dependency — warns and returns original order', () => {
    const productA = makeProduct('ProductA', ['b/ProductB']);
    const productB = makeProduct('ProductB', ['a/ProductA']);
    const a = makePkg('a', [productA]);
    const b = makePkg('b', [productB]);
    const { sorted } = sortPackagesByDependencies([a, b]);
    // On circular dep, returns original Map iteration order (insertion order)
    assert.equal(sorted.length, 2);
    // Both packages should be in the result
    const names = sorted.map((p) => p.packageName);
    assert.ok(names.includes('a'));
    assert.ok(names.includes('b'));
  });

  it('deduplicates by packageName', () => {
    const a = makePkg('a', [makeProduct('A')]);
    const { sorted } = sortPackagesByDependencies([a]);
    assert.equal(sorted.length, 1);
  });

  it('handles scoped package deps: @expo/ui/ExpoUI', () => {
    const productA = makeProduct('ProductA', ['@expo/ui/ExpoUI']);
    const productUI = makeProduct('ExpoUI');
    const a = makePkg('a', [productA]);
    const ui = makePkg('@expo/ui', [productUI]);
    const { sorted } = sortPackagesByDependencies([a, ui]);
    assert.deepEqual(
      sorted.map((p) => p.packageName),
      ['@expo/ui', 'a']
    );
  });

  it('ignores deps not in build set', () => {
    const productA = makeProduct('ProductA', ['not-in-set/Something']);
    const a = makePkg('a', [productA]);
    const { sorted } = sortPackagesByDependencies([a]);
    assert.deepEqual(
      sorted.map((p) => p.packageName),
      ['a']
    );
  });

  it('resolves bare product names via product-to-package map', () => {
    // "RNWorklets" is a product name, not a package name
    const productA = makeProduct('ProductA', ['RNWorklets']);
    const productWorklets = makeProduct('RNWorklets');
    const a = makePkg('a', [productA]);
    const worklets = makePkg('react-native-worklets', [productWorklets]);
    const { sorted } = sortPackagesByDependencies([a, worklets]);
    assert.deepEqual(
      sorted.map((p) => p.packageName),
      ['react-native-worklets', 'a']
    );
  });

  it('skips sourceOnly products when computing dependencies', () => {
    // A source-only companion product (e.g. ExpoModulesWorkletsAdapter) is not
    // built as an xcframework, so its externalDependencies must not influence
    // build order or pull packages into the build graph.
    const builtProduct = makeProduct('Built');
    const adapter = makeSourceOnlyProduct('Adapter', ['external/Worklets']);
    const owner = makePkg('owner', [builtProduct, adapter]);
    const externalPkg = makePkg('external', [makeProduct('Worklets')]);
    const { sorted, dependsOn } = sortPackagesByDependencies([owner, externalPkg]);
    // owner's dependsOn must be empty — the source-only product's deps are ignored
    assert.equal(dependsOn.get('owner')!.size, 0);
    // No cycle and no forced ordering: insertion order preserved
    assert.deepEqual(
      sorted.map((p) => p.packageName),
      ['owner', 'external']
    );
  });

  it('ignores intra-package product references (no self-cycle)', () => {
    // A package with multiple products where one product depends on another
    // product in the same package must NOT register as a self-dependency.
    const productMain = makeProduct('Main');
    const productExtra = makeProduct('Extra', ['Main']); // bare product name in same package
    const pkg = makePkg('multi-product', [productMain, productExtra]);
    const consumer = makePkg('consumer', [makeProduct('Consumer', ['multi-product/Main'])]);
    const { sorted, dependsOn } = sortPackagesByDependencies([consumer, pkg]);
    // multi-product depends on itself only via intra-package product → must be empty
    assert.equal(dependsOn.get('multi-product')!.size, 0);
    // consumer depends on multi-product
    assert.deepEqual([...dependsOn.get('consumer')!], ['multi-product']);
    // No cycle → multi-product sorted first, then consumer
    assert.deepEqual(
      sorted.map((p) => p.packageName),
      ['multi-product', 'consumer']
    );
  });

  it('returns dependsOn map with correct dependencies', () => {
    const productA = makeProduct('ProductA', ['b/ProductB']);
    const productB = makeProduct('ProductB');
    const a = makePkg('a', [productA]);
    const b = makePkg('b', [productB]);
    const { dependsOn } = sortPackagesByDependencies([a, b]);
    assert.deepEqual([...dependsOn.get('a')!], ['b']);
    assert.equal(dependsOn.get('b')!.size, 0);
  });

  it('returns empty dependsOn sets for independent packages', () => {
    const a = makePkg('a', [makeProduct('A')]);
    const b = makePkg('b', [makeProduct('B')]);
    const { dependsOn } = sortPackagesByDependencies([a, b]);
    assert.equal(dependsOn.get('a')!.size, 0);
    assert.equal(dependsOn.get('b')!.size, 0);
  });
});

// ---------------------------------------------------------------------------
// expandWithUnbuiltDependencies
// ---------------------------------------------------------------------------

describe('expandWithUnbuiltDependencies', () => {
  it('skips a dependency when requested flavor output is fresh', async () => {
    await withTempDir(async (dir) => {
      const old = new Date('2026-01-01T00:00:00Z');
      const newer = new Date('2026-01-02T00:00:00Z');
      const consumer = makeTempPackage(
        dir,
        'consumer',
        [makeSwiftProduct('Consumer', ['dep/DepProduct'])],
        old
      );
      const dep = makeTempPackage(dir, 'dep', [makeSwiftProduct('DepProduct')], old);
      writeFrameworkWithMtime(dep.buildPath, 'DepProduct', 'debug', newer);
      writeFrameworkWithMtime(dep.buildPath, 'DepProduct', 'release', newer);

      const result = await expandWithUnbuiltDependencies([consumer], {
        buildFlavors: ['Debug', 'Release'],
        resolvePackageByName: (name) => (name === 'dep' ? dep : null),
      });

      assert.deepEqual(
        result.map((pkg) => pkg.packageName),
        ['consumer']
      );
    });
  });

  describe('with a checked-in Package.swift', () => {
    const old = new Date('2026-01-01T00:00:00Z');
    const built = new Date('2026-01-02T00:00:00Z');
    const edited = new Date('2026-01-03T00:00:00Z');

    /** A consumer and a Mode B `dep` whose inputs and both xcframeworks predate `built`. */
    function makeFreshModeBDependency(
      dir: string,
      layout: { exclude?: string[]; resources?: string[] } = {},
      depProduct: SPMProduct = makeCheckedInManifestProduct('DepProduct')
    ) {
      const consumer = makeTempPackage(
        dir,
        'consumer',
        [makeSwiftProduct('Consumer', ['dep/DepProduct'])],
        old
      );
      const dep = makeTempPackage(dir, 'dep', [depProduct], old);
      writeCheckedInManifest(dep, 'DepProduct', 'ios', old, layout);
      writeFileWithMtime(path.join(dep.path, 'ios/DepProduct.swift'), 'public struct E {}', old);
      writeFrameworkWithMtime(dep.buildPath, 'DepProduct', 'debug', built);
      writeFrameworkWithMtime(dep.buildPath, 'DepProduct', 'release', built);
      return { consumer, dep };
    }

    async function expand(consumer: SPMPackageSource, dep: SPMPackageSource) {
      let result: SPMPackageSource[] = [];
      const lines = await captureInfo(async () => {
        result = await expandWithUnbuiltDependencies([consumer], {
          buildFlavors: ['Debug', 'Release'],
          resolvePackageByName: (name) => (name === 'dep' ? dep : null),
        });
      });
      return {
        packageNames: result.map((pkg) => pkg.packageName),
        reason: lines.find((line) => line.includes('Auto-adding dep')),
      };
    }

    it('skips a dependency whose xcframeworks are newer than every input', async () => {
      await withTempPackagesDir(async (dir) => {
        const { consumer, dep } = makeFreshModeBDependency(dir);

        const { packageNames, reason } = await expand(consumer, dep);

        assert.deepEqual(packageNames, ['consumer'], `Unexpected auto-add: ${reason}`);
      });
    });

    it('auto-adds a dependency whose target source is newer than its xcframeworks', async () => {
      await withTempPackagesDir(async (dir) => {
        const { consumer, dep } = makeFreshModeBDependency(dir);
        writeFileWithMtime(path.join(dep.path, 'ios/Nested/Helper.h'), '#pragma once', edited);

        const { packageNames, reason } = await expand(consumer, dep);

        assert.deepEqual(packageNames, ['consumer', 'dep']);
        assert.ok(reason, 'The auto-add must be reported');
        assert.match(reason, /Debug xcframework stale/);
      });
    });

    it('auto-adds a dependency whose Package.swift is newer than its xcframeworks', async () => {
      await withTempPackagesDir(async (dir) => {
        const { consumer, dep } = makeFreshModeBDependency(dir);
        writeCheckedInManifest(dep, 'DepProduct', 'ios', edited);

        const { packageNames, reason } = await expand(consumer, dep);

        assert.deepEqual(packageNames, ['consumer', 'dep']);
        assert.ok(reason, 'The auto-add must be reported');
        assert.match(reason, /stale/);
      });
    });

    it('ignores files the target excludes', async () => {
      await withTempPackagesDir(async (dir) => {
        const { consumer, dep } = makeFreshModeBDependency(dir, {
          exclude: ['Generated', 'DepProduct.podspec'],
        });
        writeFileWithMtime(path.join(dep.path, 'ios/Generated/Output.swift'), '', edited);
        writeFileWithMtime(path.join(dep.path, 'ios/DepProduct.podspec'), '', edited);

        const { packageNames, reason } = await expand(consumer, dep);

        assert.deepEqual(packageNames, ['consumer'], `Unexpected auto-add: ${reason}`);
      });
    });

    it('auto-adds a dependency whose Package.swift cannot be read', async () => {
      await withTempPackagesDir(async (dir) => {
        const { consumer, dep } = makeFreshModeBDependency(dir);
        writeFileWithMtime(path.join(dep.path, 'Package.swift'), 'let package = Package(', old);

        const { packageNames, reason } = await expand(consumer, dep);

        // A manifest that cannot be read names no inputs, and unknown inputs must never read as
        // fresh; building the package reports the manifest error in full.
        assert.deepEqual(packageNames, ['consumer', 'dep']);
        assert.ok(reason, 'The auto-add must be reported');
        assert.match(reason, /Package\.swift could not be resolved/);
        assert.doesNotMatch(reason, /stale/);
      });
    });

    it('auto-adds a dependency whose resource is newer, even when an exclude covers it', async () => {
      await withTempPackagesDir(async (dir) => {
        const { consumer, dep } = makeFreshModeBDependency(dir, {
          exclude: ['Assets'],
          resources: ['Assets'],
        });
        writeFileWithMtime(path.join(dep.path, 'ios/Assets/icon.png'), 'x', edited);

        const { packageNames, reason } = await expand(consumer, dep);

        assert.deepEqual(packageNames, ['consumer', 'dep']);
        assert.ok(reason, 'The auto-add must be reported');
        assert.match(reason, /Debug xcframework stale/);
      });
    });

    it('auto-adds a dependency whose vendored xcframework is newer', async () => {
      await withTempPackagesDir(async (dir) => {
        const { consumer, dep } = makeFreshModeBDependency(
          dir,
          {},
          {
            ...makeProduct('DepProduct'),
            targets: [
              { type: 'swift', name: 'DepProduct' },
              { type: 'framework', name: 'Vendor', path: 'Vendor.xcframework' },
            ],
          }
        );
        const vendor = path.join(dep.path, 'Vendor.xcframework');
        writeFileWithMtime(path.join(vendor, 'Info.plist'), '<plist />', old);
        fs.utimesSync(vendor, edited, edited);

        const { packageNames, reason } = await expand(consumer, dep);

        assert.deepEqual(packageNames, ['consumer', 'dep']);
        assert.ok(reason, 'The auto-add must be reported');
        assert.match(reason, /Debug xcframework stale/);
      });
    });

    it(
      'auto-adds a dependency whose target files cannot be listed',
      { skip: process.getuid?.() === 0 && 'root reads a directory whatever its permissions' },
      async () => {
        await withTempPackagesDir(async (dir) => {
          // The resolver never walks a resource directory, so only the input listing reads it.
          const { consumer, dep } = makeFreshModeBDependency(dir, { resources: ['Locked'] });
          const locked = path.join(dep.path, 'ios/Locked');
          fs.mkdirSync(locked);
          fs.chmodSync(locked, 0o000);
          try {
            const { packageNames, reason } = await expand(consumer, dep);

            assert.deepEqual(packageNames, ['consumer', 'dep']);
            assert.ok(reason, 'The auto-add must be reported');
            assert.match(reason, /could not be listed/);
            assert.doesNotMatch(reason, /stale/);
          } finally {
            fs.chmodSync(locked, 0o755);
          }
        });
      }
    );

    it('reads the sources the manifest names, not a path left in the config', async () => {
      await withTempPackagesDir(async (dir) => {
        const consumer = makeTempPackage(
          dir,
          'consumer',
          [makeSwiftProduct('Consumer', ['dep/DepProduct'])],
          old
        );
        // Converting the package left `path` behind in spm.config.json. The manifest overrides it,
        // so the artifact is built from ios/, and nothing has touched legacy-ios/ since the build.
        const dep = makeTempPackage(
          dir,
          'dep',
          [makeCheckedInManifestProduct('DepProduct', [], 'legacy-ios')],
          old
        );
        writeCheckedInManifest(dep, 'DepProduct', 'ios', old);
        writeFileWithMtime(
          path.join(dep.path, 'ios/DepProduct.swift'),
          'public struct E {}',
          edited
        );
        writeFrameworkWithMtime(dep.buildPath, 'DepProduct', 'debug', built);
        writeFrameworkWithMtime(dep.buildPath, 'DepProduct', 'release', built);

        const { packageNames, reason } = await expand(consumer, dep);

        assert.deepEqual(packageNames, ['consumer', 'dep']);
        assert.ok(reason, 'The auto-add must be reported');
        assert.match(reason, /Debug xcframework stale/);
      });
    });
  });

  it('rebuilds a Mode A dependency whose target declares no path', async () => {
    await withTempPackagesDir(async (dir) => {
      const old = new Date('2026-01-01T00:00:00Z');
      const newer = new Date('2026-01-02T00:00:00Z');
      const consumer = makeTempPackage(
        dir,
        'consumer',
        [makeSwiftProduct('Consumer', ['dep/DepProduct'])],
        old
      );
      // No Package.swift, so nothing overrides spm.config.json and the missing `path` is a
      // config error. SPMGenerator reports it in full, but only once the package is built.
      const dep = makeTempPackage(dir, 'dep', [makePathlessTargetProduct('DepProduct')], old);
      writeFileWithMtime(path.join(dep.path, 'ios/DepProduct.swift'), 'public struct E {}', old);
      writeFrameworkWithMtime(dep.buildPath, 'DepProduct', 'debug', newer);

      let result: SPMPackageSource[] = [];
      const lines = await captureInfo(async () => {
        result = await expandWithUnbuiltDependencies([consumer], {
          buildFlavors: ['Debug'],
          resolvePackageByName: (name) => (name === 'dep' ? dep : null),
        });
      });

      // Skipping the build here would link a stale xcframework and swallow the config error
      // with it, because the generator that reports it never runs.
      assert.deepEqual(
        result.map((pkg) => pkg.packageName),
        ['consumer', 'dep']
      );
      const reason = lines.find((line) => line.includes('Auto-adding dep'));
      assert.ok(reason, `The auto-add must be reported: ${lines.join('\n')}`);
      assert.match(reason, /declares no "path" in spm\.config\.json/);
      // Neither the artifact nor a checked-in manifest is the problem; naming either sends a
      // developer looking in the wrong place.
      assert.doesNotMatch(reason, /stale/);
      assert.doesNotMatch(reason, /Package\.swift/);
    });
  });

  it('auto-adds a dependency when requested flavor output is missing', async () => {
    await withTempDir(async (dir) => {
      const mtime = new Date('2026-01-01T00:00:00Z');
      const consumer = makeTempPackage(
        dir,
        'consumer',
        [makeSwiftProduct('Consumer', ['dep/DepProduct'])],
        mtime
      );
      const dep = makeTempPackage(dir, 'dep', [makeSwiftProduct('DepProduct')], mtime);

      const result = await expandWithUnbuiltDependencies([consumer], {
        buildFlavors: ['Debug'],
        resolvePackageByName: (name) => (name === 'dep' ? dep : null),
      });

      assert.deepEqual(
        result.map((pkg) => pkg.packageName),
        ['consumer', 'dep']
      );
    });
  });

  it('auto-adds a scoped dependency when requested flavor output is missing', async () => {
    await withTempDir(async (dir) => {
      const mtime = new Date('2026-01-01T00:00:00Z');
      const consumer = makeTempPackage(
        dir,
        'consumer',
        [makeSwiftProduct('Consumer', ['@expo/ui/ExpoUI'])],
        mtime
      );
      const ui = makeTempPackage(dir, '@expo/ui', [makeSwiftProduct('ExpoUI')], mtime);

      const result = await expandWithUnbuiltDependencies([consumer], {
        buildFlavors: ['Debug'],
        resolvePackageByName: (name) => (name === '@expo/ui' ? ui : null),
      });

      assert.deepEqual(
        result.map((pkg) => pkg.packageName),
        ['consumer', '@expo/ui']
      );
    });
  });

  it('auto-adds a dependency when requested flavor output is stale', async () => {
    await withTempDir(async (dir) => {
      const old = new Date('2026-01-01T00:00:00Z');
      const newer = new Date('2026-01-02T00:00:00Z');
      const consumer = makeTempPackage(
        dir,
        'consumer',
        [makeSwiftProduct('Consumer', ['dep/DepProduct'])],
        old
      );
      const dep = makeTempPackage(dir, 'dep', [makeSwiftProduct('DepProduct')], newer);
      writeFrameworkWithMtime(dep.buildPath, 'DepProduct', 'debug', old);

      const result = await expandWithUnbuiltDependencies([consumer], {
        buildFlavors: ['Debug'],
        resolvePackageByName: (name) => (name === 'dep' ? dep : null),
      });

      assert.deepEqual(
        result.map((pkg) => pkg.packageName),
        ['consumer', 'dep']
      );
    });
  });

  it('auto-adds a fresh dependency when clean is requested', async () => {
    await withTempDir(async (dir) => {
      const old = new Date('2026-01-01T00:00:00Z');
      const newer = new Date('2026-01-02T00:00:00Z');
      const consumer = makeTempPackage(
        dir,
        'consumer',
        [makeSwiftProduct('Consumer', ['dep/DepProduct'])],
        old
      );
      const dep = makeTempPackage(dir, 'dep', [makeSwiftProduct('DepProduct')], old);
      writeFrameworkWithMtime(dep.buildPath, 'DepProduct', 'debug', newer);

      const result = await expandWithUnbuiltDependencies([consumer], {
        buildFlavors: ['Debug'],
        clean: true,
        resolvePackageByName: (name) => (name === 'dep' ? dep : null),
      });

      assert.deepEqual(
        result.map((pkg) => pkg.packageName),
        ['consumer', 'dep']
      );
    });
  });

  it('only requires requested flavors', async () => {
    await withTempDir(async (dir) => {
      const old = new Date('2026-01-01T00:00:00Z');
      const newer = new Date('2026-01-02T00:00:00Z');
      const consumer = makeTempPackage(
        dir,
        'consumer',
        [makeSwiftProduct('Consumer', ['dep/DepProduct'])],
        old
      );
      const dep = makeTempPackage(dir, 'dep', [makeSwiftProduct('DepProduct')], old);
      writeFrameworkWithMtime(dep.buildPath, 'DepProduct', 'debug', newer);

      const result = await expandWithUnbuiltDependencies([consumer], {
        buildFlavors: ['Debug'],
        resolvePackageByName: (name) => (name === 'dep' ? dep : null),
      });

      assert.deepEqual(
        result.map((pkg) => pkg.packageName),
        ['consumer']
      );
    });
  });

  it('auto-adds a dependency when a bundled resource is newer than the framework', async () => {
    await withTempDir(async (dir) => {
      const old = new Date('2026-01-01T00:00:00Z');
      const newer = new Date('2026-01-02T00:00:00Z');
      const consumer = makeTempPackage(
        dir,
        'consumer',
        [makeSwiftProduct('Consumer', ['dep/DepProduct'])],
        old
      );
      const depProduct: SPMProduct = {
        ...makeProduct('DepProduct'),
        targets: [
          {
            type: 'swift',
            name: 'DepProduct',
            path: 'ios',
            pattern: '**/*.swift',
            resources: [{ path: 'ios/Resources/**/*', rule: 'process' }],
          },
        ],
      };
      const dep = makeTempPackage(dir, 'dep', [depProduct], old);
      writeFrameworkWithMtime(dep.buildPath, 'DepProduct', 'debug', old);
      // A bundled resource was modified after the framework was last built.
      writeFileWithMtime(path.join(dep.path, 'ios/Resources/icon.png'), 'x', newer);

      const result = await expandWithUnbuiltDependencies([consumer], {
        buildFlavors: ['Debug'],
        resolvePackageByName: (name) => (name === 'dep' ? dep : null),
      });

      assert.deepEqual(
        result.map((pkg) => pkg.packageName),
        ['consumer', 'dep']
      );
    });
  });

  it('treats a framework with no Info.plist as stale', async () => {
    await withTempDir(async (dir) => {
      const mtime = new Date('2026-01-02T00:00:00Z');
      const frameworkDirMtime = new Date('2026-01-03T00:00:00Z');
      const consumer = makeTempPackage(
        dir,
        'consumer',
        [makeSwiftProduct('Consumer', ['dep/DepProduct'])],
        mtime
      );
      const dep = makeTempPackage(dir, 'dep', [makeSwiftProduct('DepProduct')], mtime);
      // Create the xcframework directory but omit Info.plist — even though the
      // directory mtime is newer than sources, freshness must not be inferred
      // from the bundle dir mtime alone.
      const frameworkPath = path.join(
        dep.buildPath,
        'output',
        'debug',
        'xcframeworks',
        'DepProduct.xcframework'
      );
      fs.mkdirSync(frameworkPath, { recursive: true });
      fs.utimesSync(frameworkPath, frameworkDirMtime, frameworkDirMtime);

      const result = await expandWithUnbuiltDependencies([consumer], {
        buildFlavors: ['Debug'],
        resolvePackageByName: (name) => (name === 'dep' ? dep : null),
      });

      assert.deepEqual(
        result.map((pkg) => pkg.packageName),
        ['consumer', 'dep']
      );
    });
  });
});

// ---------------------------------------------------------------------------
// CACHE_DEPS constant
// ---------------------------------------------------------------------------

describe('CACHE_DEPS', () => {
  it('contains expected cache dependency names', () => {
    assert.ok(CACHE_DEPS.has('ReactNativeDependencies'));
    assert.ok(CACHE_DEPS.has('React'));
    assert.ok(CACHE_DEPS.has('Hermes'));
  });

  it('does not contain non-cache names', () => {
    assert.ok(!CACHE_DEPS.has('expo-modules-core'));
  });
});

// ---------------------------------------------------------------------------
// collectSharedSPMDependencies
// ---------------------------------------------------------------------------

function makeSPMDep(
  productName: string,
  url: string = `https://github.com/example/${productName}.git`
): SPMPackageDependencyConfig {
  return { url, productName, version: { exact: '1.0.0' } };
}

function makeProductWithSPMDeps(
  name: string,
  spmPackages: SPMPackageDependencyConfig[]
): SPMProduct {
  return {
    name,
    podName: name,
    platforms: ['iOS(.v15)'],
    targets: [],
    spmPackages,
  };
}

describe('collectSharedSPMDependencies', () => {
  it('returns empty array when no packages have spmPackages', () => {
    const a = makePkg('a', [makeProduct('A')]);
    const result = collectSharedSPMDependencies([a]);
    assert.deepEqual(result, []);
  });

  it('collects SPM deps from a single package', () => {
    const sdwebimage = makeSPMDep('SDWebImage');
    const product = makeProductWithSPMDeps('ExpoImage', [sdwebimage]);
    const a = makePkg('expo-image', [product]);
    const result = collectSharedSPMDependencies([a]);
    assert.equal(result.length, 1);
    assert.equal(result[0].dep.productName, 'SDWebImage');
    assert.deepEqual(result[0].usedBy, ['expo-image']);
  });

  it('deduplicates overlapping SPM deps across packages', () => {
    const sdwebimage1 = makeSPMDep('SDWebImage');
    const sdwebimage2 = makeSPMDep('SDWebImage');
    const lottie = makeSPMDep('Lottie');

    const productA = makeProductWithSPMDeps('ExpoImage', [sdwebimage1, lottie]);
    const productB = makeProductWithSPMDeps('ExpoImageManipulator', [sdwebimage2]);

    const a = makePkg('expo-image', [productA]);
    const b = makePkg('expo-image-manipulator', [productB]);

    const result = collectSharedSPMDependencies([a, b]);
    const names = result.map((d) => d.dep.productName);
    assert.equal(names.length, 2);
    assert.ok(names.includes('SDWebImage'));
    assert.ok(names.includes('Lottie'));

    // SDWebImage should be used by both packages
    const sdwebimageEntry = result.find((d) => d.dep.productName === 'SDWebImage')!;
    assert.deepEqual(sdwebimageEntry.usedBy, ['expo-image', 'expo-image-manipulator']);
    // Lottie only by expo-image
    const lottieEntry = result.find((d) => d.dep.productName === 'Lottie')!;
    assert.deepEqual(lottieEntry.usedBy, ['expo-image']);
  });

  it('first encountered version wins for duplicate deps', () => {
    const v1 = makeSPMDep('SDWebImage', 'https://github.com/SDWebImage/SDWebImage.git');
    (v1.version as any).exact = '5.21.6';
    const v2 = makeSPMDep('SDWebImage', 'https://github.com/SDWebImage/SDWebImage.git');
    (v2.version as any).exact = '5.14.0';

    const productA = makeProductWithSPMDeps('ExpoImage', [v1]);
    const productB = makeProductWithSPMDeps('ExpoImageManipulator', [v2]);

    const a = makePkg('expo-image', [productA]);
    const b = makePkg('expo-image-manipulator', [productB]);

    const result = collectSharedSPMDependencies([a, b]);
    assert.equal(result.length, 1);
    assert.equal((result[0].dep.version as any).exact, '5.21.6');
    assert.deepEqual(result[0].usedBy, ['expo-image', 'expo-image-manipulator']);
  });

  it('handles packages with getSwiftPMConfiguration errors gracefully', () => {
    const sdwebimage = makeSPMDep('SDWebImage');
    const product = makeProductWithSPMDeps('ExpoImage', [sdwebimage]);
    const a = makePkg('expo-image', [product]);
    const broken = makePkg('broken', [], {
      getSwiftPMConfiguration: () => {
        throw new Error('no config');
      },
    });

    const result = collectSharedSPMDependencies([broken, a]);
    assert.equal(result.length, 1);
    assert.equal(result[0].dep.productName, 'SDWebImage');
    assert.deepEqual(result[0].usedBy, ['expo-image']);
  });

  describe('a dependency with variants that more than one package declares', () => {
    const plain = makeSPMDep('libavif');
    const withVariants: SPMPackageDependencyConfig = {
      ...plain,
      variants: [
        {
          name: 'core',
          when: { podfileProperty: 'expo-image.disable-libdav1d', equals: 'true' },
          manifestPatches: [{ find: 'libaom', replace: '' }],
        },
      ],
    };

    for (const [label, first, second] of [
      ['the first declaration has variants', withVariants, plain],
      ['a later declaration has variants', plain, withVariants],
    ] as const) {
      it(`fails when ${label}`, () => {
        const a = makePkg('expo-image', [makeProductWithSPMDeps('ExpoImage', [first])]);
        const b = makePkg('expo-other', [makeProductWithSPMDeps('ExpoOther', [second])]);

        assert.throws(
          () => collectSharedSPMDependencies([a, b]),
          (error: Error) =>
            ['libavif', 'expo-image', 'expo-other', 'not supported yet'].every((part) =>
              error.message.includes(part)
            )
        );
      });
    }
  });

  it('fails when a gate and a variant on one Podfile property of a product disagree', () => {
    const property = 'expo-image.disable-libdav1d';
    const avif: SPMPackageDependencyConfig = {
      ...makeSPMDep('libavif'),
      variants: [
        {
          name: 'core',
          when: { podfileProperty: property, equals: 'false' },
          manifestPatches: [{ find: 'libaom', replace: '' }],
        },
      ],
    };
    const dav1d: SPMPackageDependencyConfig = {
      ...makeSPMDep('libdav1d'),
      autolinkWhen: { podfileProperty: property, disabledValue: 'true' },
    };
    const pkg = makePkg('expo-image', [makeProductWithSPMDeps('ExpoImage', [avif, dav1d])]);

    assert.throws(
      () => collectSharedSPMDependencies([pkg]),
      (error: Error) =>
        ['ExpoImage', 'expo-image', property, '"core"'].every((part) =>
          error.message.includes(part)
        )
    );
  });

  describe('two dependencies that would build into one .spm-deps folder', () => {
    const coreVariant = (equals: string): SPMPackageVariantConfig => ({
      name: 'core',
      when: { podfileProperty: 'expo-image.disable-libdav1d', equals },
      manifestPatches: [{ find: 'libaom', replace: '' }],
    });

    it('fails for a package with two variants', () => {
      const avif: SPMPackageDependencyConfig = {
        ...makeSPMDep('libavif'),
        variants: [coreVariant('true'), { ...coreVariant('true'), name: 'lite' }],
      };
      const pkg = makePkg('expo-image', [makeProductWithSPMDeps('ExpoImage', [avif])]);

      assert.throws(
        () => collectSharedSPMDependencies([pkg]),
        (error: Error) =>
          ['libavif', 'ExpoImage', 'expo-image', 'at most one variant'].every((part) =>
            error.message.includes(part)
          )
      );
    });

    it('fails for a package whose product name is the folder of another package variant', () => {
      const avif: SPMPackageDependencyConfig = {
        ...makeSPMDep('libavif'),
        variants: [coreVariant('true')],
      };
      const image = makePkg('expo-image', [makeProductWithSPMDeps('ExpoImage', [avif])]);
      const other = makePkg('expo-other', [
        makeProductWithSPMDeps('ExpoOther', [makeSPMDep('libavif-core')]),
      ]);

      assert.throws(
        () => collectSharedSPMDependencies([image, other]),
        (error: Error) =>
          [
            'the "core" variant of libavif',
            'expo-image',
            'libavif-core, which expo-other declares',
            '"libavif-core"',
            'Rename the variant',
          ].every((part) => error.message.includes(part))
      );
    });

    it('fails for two folder names that differ only in case', () => {
      const avif: SPMPackageDependencyConfig = {
        ...makeSPMDep('libavif'),
        variants: [coreVariant('true')],
      };
      const image = makePkg('expo-image', [makeProductWithSPMDeps('ExpoImage', [avif])]);
      const other = makePkg('expo-other', [
        makeProductWithSPMDeps('ExpoOther', [makeSPMDep('libavif-Core')]),
      ]);

      assert.throws(
        () => collectSharedSPMDependencies([image, other]),
        (error: Error) =>
          ['the "core" variant of libavif', 'libavif-Core, which expo-other declares'].every(
            (part) => error.message.includes(part)
          )
      );
    });

    it('tells the authors to rename a package product when two products differ only in case', () => {
      const upper = makePkg('expo-image', [
        makeProductWithSPMDeps('ExpoImage', [makeSPMDep('Foo')]),
      ]);
      const lower = makePkg('expo-other', [
        makeProductWithSPMDeps('ExpoOther', [makeSPMDep('foo')]),
      ]);

      assert.throws(
        () => collectSharedSPMDependencies([upper, lower]),
        (error: Error) =>
          [
            'Foo, which expo-image declares',
            'foo, which expo-other declares',
            'case',
            'Rename one of the two package products',
          ].every((part) => error.message.includes(part)) && !error.message.includes('variant')
      );
    });
  });

  it('fails when two products of one package declare one SPM package differently', () => {
    const avif = makeSPMDep('libavif');
    const coreAvif: SPMPackageDependencyConfig = {
      ...avif,
      variants: [
        {
          name: 'core',
          when: { podfileProperty: 'expo-image.disable-libdav1d', equals: 'true' },
          manifestPatches: [{ find: 'libaom', replace: '' }],
        },
      ],
    };
    const pkg = makePkg('expo-image', [
      makeProductWithSPMDeps('ExpoImage', [avif]),
      makeProductWithSPMDeps('ExpoImageAVIF', [coreAvif]),
    ]);

    assert.throws(
      () => collectSharedSPMDependencies([pkg]),
      (error: Error) =>
        ['libavif', 'ExpoImage', 'ExpoImageAVIF', 'expo-image'].every((part) =>
          error.message.includes(part)
        )
    );
  });

  describe('two products of one package that declare one SPM package', () => {
    const avif = makeSPMDep('libavif');
    const coreVariant: SPMPackageVariantConfig = {
      name: 'core',
      when: { podfileProperty: 'expo-image.disable-libdav1d', equals: 'true' },
      manifestPatches: [{ find: 'libaom', replace: '' }],
    };
    const declaredBy = (
      first: SPMPackageDependencyConfig,
      second: SPMPackageDependencyConfig
    ): SPMPackageSource =>
      makePkg('expo-image', [
        makeProductWithSPMDeps('ExpoImage', [first]),
        makeProductWithSPMDeps('ExpoImageAVIF', [second]),
      ]);

    const sameBuild: [string, SPMPackageDependencyConfig][] = [
      [
        'with a gate in one product only',
        { ...avif, autolinkWhen: { podfileProperty: 'expo.p', disabledValue: 'true' } },
      ],
      ['with an empty manifestPatches in one product only', { ...avif, manifestPatches: [] }],
      ['with an empty variants in one product only', { ...avif, variants: [] }],
    ];
    for (const [label, second] of sameBuild) {
      it(`accepts it ${label}, which builds the same package`, () => {
        const result = collectSharedSPMDependencies([declaredBy(avif, second)]);

        assert.deepEqual(
          result.map(({ dep }) => dep.productName),
          ['libavif']
        );
      });
    }

    const otherBuild: [string, SPMPackageDependencyConfig][] = [
      ['url', { ...avif, url: 'https://github.com/example/libavif-fork.git' }],
      ['version', { ...avif, version: { exact: '2.0.0' } }],
      ['manifestPatches', { ...avif, manifestPatches: [{ find: 'a', replace: 'b' }] }],
      ['variants', { ...avif, variants: [coreVariant] }],
      ['packageName', { ...avif, packageName: 'libavif-fork' }],
    ];
    for (const [field, second] of otherBuild) {
      it(`fails, naming the ${field} the two declarations differ in`, () => {
        assert.throws(
          () => collectSharedSPMDependencies([declaredBy(avif, second)]),
          (error: Error) =>
            ['ExpoImage', 'ExpoImageAVIF', 'libavif', `differ in their ${field}`].every((part) =>
              error.message.includes(part)
            )
        );
      });
    }
  });

  describe('one product that declares one SPM package twice', () => {
    const dav1d = makeSPMDep('libdav1d', 'https://github.com/SDWebImage/libdav1d-Xcode.git');

    for (const [label, second] of [
      ['the same declaration', dav1d],
      [
        'the same package under a URL that differs only in letter case',
        { ...dav1d, url: 'https://github.com/sdwebimage/LIBDAV1D-xcode.git', productName: 'dav1d' },
      ],
      [
        'the same declaration with a gate',
        { ...dav1d, autolinkWhen: { podfileProperty: 'expo.p', disabledValue: 'true' } },
      ],
    ] as const) {
      it(`fails for ${label}`, () => {
        const pkg = makePkg('expo-image', [makeProductWithSPMDeps('ExpoImage', [dav1d, second])]);

        assert.throws(
          () => collectSharedSPMDependencies([pkg]),
          (error: Error) =>
            [
              'ExpoImage',
              'expo-image',
              'spmPackages[0] and spmPackages[1] both declare',
              'Declare it in one entry',
            ].every((part) => error.message.includes(part))
        );
      });
    }
  });

  describe('a malformed variant', () => {
    for (const [label, variant] of [
      ['has no "when"', { name: 'core', manifestPatches: [] }],
      [
        'has a "podfileProperty" that is not a string',
        { name: 'core', when: { podfileProperty: 1, equals: 'true' }, manifestPatches: [] },
      ],
      [
        'has an "equals" that is not a string',
        { name: 'core', when: { podfileProperty: 'p', equals: true }, manifestPatches: [] },
      ],
    ] as const) {
      it(`fails with a clear error when it ${label}`, () => {
        const avif = {
          ...makeSPMDep('libavif'),
          variants: [variant as unknown as SPMPackageVariantConfig],
        };
        const pkg = makePkg('expo-image', [makeProductWithSPMDeps('ExpoImage', [avif])]);

        assert.throws(
          () => collectSharedSPMDependencies([pkg]),
          (error: Error) =>
            !(error instanceof TypeError) &&
            ['libavif', 'ExpoImage', 'expo-image', '"variants[0].when"'].every((part) =>
              error.message.includes(part)
            )
        );
      });
    }
  });

  it('fails with a clear error for a gate without a Podfile property', () => {
    const dav1d = {
      ...makeSPMDep('libdav1d'),
      autolinkWhen: { disabledValue: 'true' },
    } as unknown as SPMPackageDependencyConfig;
    const pkg = makePkg('expo-image', [makeProductWithSPMDeps('ExpoImage', [dav1d])]);

    assert.throws(
      () => collectSharedSPMDependencies([pkg]),
      (error: Error) =>
        ['libdav1d', 'ExpoImage', 'expo-image', '"autolinkWhen"'].every((part) =>
          error.message.includes(part)
        )
    );
  });
});
