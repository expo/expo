/**
 * Tests for xcframework composition:
 *  - copyResourceBundlesIntoXCFrameworkAsync (resource bundle placement)
 *  - rewriteInternalTargetModuleReferences (.swiftinterface module rewriting)
 *  - Frameworks.findFrameworkAtAnyVersion (locating a built product on disk)
 *  - createProductTarballAsync (the product tarball the SwiftPM plugin extracts)
 */
import fs from 'fs-extra';
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import os from 'os';
import path from 'path';

import type { SPMPackageSource } from './ExternalPackage';
import {
  copyResourceBundlesIntoXCFrameworkAsync,
  copySPMDependencyVariantsAsync,
  createProductTarballAsync,
  Frameworks,
  rewriteInternalTargetModuleReferences,
} from './Frameworks';
import { SPMBuild } from './SPMBuild';
import type { SPMConfig, SPMPackageDependencyConfig, SPMProduct } from './SPMConfig.types';
import { setForceNonInteractive } from './Utils';

setForceNonInteractive(true);

const PACKAGE_NAME = 'expo-media-library';
const PRODUCT_NAME = 'ExpoMediaLibrary';
const TARGET_NAME = 'ExpoMediaLibrary';
const BUNDLE_NAME = `${PACKAGE_NAME}_${TARGET_NAME}.bundle`;
const MARKER = 'Photos.strings';

const SLICE_SDKS: Record<string, string> = {
  'ios-arm64': 'iphoneos',
  'ios-arm64_x86_64-simulator': 'iphonesimulator',
};

const productWithResources: SPMProduct = {
  name: PRODUCT_NAME,
  podName: PRODUCT_NAME,
  platforms: ['iOS(.v15)'],
  targets: [
    {
      type: 'swift',
      name: TARGET_NAME,
      path: 'ios',
      resources: [{ path: 'Resources', rule: 'process' }],
    },
  ],
};

const productWithoutResources: SPMProduct = {
  ...productWithResources,
  targets: [{ type: 'swift', name: TARGET_NAME, path: 'ios' }],
};

const tempRoots: string[] = [];

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((root) => fs.remove(root)));
});

/**
 * Lays out an xcframework whose slices contain only the product framework, plus the SPM build
 * output the copier reads the resource bundle from.
 */
async function createFixtureAsync(options: {
  slices: string[];
  builtBundleSlices?: string[];
  product?: typeof productWithResources;
}): Promise<{ pkg: SPMPackageSource; xcframeworkPath: string }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'prebuild-resource-bundles-'));
  tempRoots.push(root);

  const pkg: SPMPackageSource = {
    path: path.join(root, 'packages', PACKAGE_NAME),
    buildPath: path.join(root, 'build'),
    packageName: PACKAGE_NAME,
    packageVersion: '1.0.0',
    getSwiftPMConfiguration: (): SPMConfig => ({
      products: [options.product ?? productWithResources],
    }),
  };

  const xcframeworkPath = path.join(root, `${PRODUCT_NAME}.xcframework`);
  for (const slice of options.slices) {
    await fs.mkdirp(path.join(xcframeworkPath, slice, `${PRODUCT_NAME}.framework`));
  }

  const buildProductsPath = path.join(
    SPMBuild.getPackageBuildPath(pkg, productWithResources, 'Debug'),
    'Build',
    'Products'
  );
  for (const slice of options.builtBundleSlices ?? options.slices) {
    const sdk = SLICE_SDKS[slice];
    if (!sdk) {
      continue;
    }
    await fs.outputFile(
      path.join(buildProductsPath, `Debug-${sdk}`, BUNDLE_NAME, MARKER),
      `${slice}\n`
    );
  }

  return { pkg, xcframeworkPath };
}

describe('copyResourceBundlesIntoXCFrameworkAsync', () => {
  it('copies the resource bundle into the product framework of every slice', async () => {
    const slices = Object.keys(SLICE_SDKS);
    const { pkg, xcframeworkPath } = await createFixtureAsync({ slices });

    await copyResourceBundlesIntoXCFrameworkAsync(
      pkg,
      productWithResources,
      'Debug',
      slices,
      xcframeworkPath
    );

    for (const slice of slices) {
      const markerPath = path.join(
        xcframeworkPath,
        slice,
        `${PRODUCT_NAME}.framework`,
        BUNDLE_NAME,
        MARKER
      );
      assert.equal(
        await fs.readFile(markerPath, 'utf8'),
        `${slice}\n`,
        `Expected the slice's own resource bundle inside ${slice}/${PRODUCT_NAME}.framework`
      );
    }
  });

  it('leaves no resource bundle beside the framework, where embedding cannot reach it', async () => {
    const slices = Object.keys(SLICE_SDKS);
    const { pkg, xcframeworkPath } = await createFixtureAsync({ slices });

    await copyResourceBundlesIntoXCFrameworkAsync(
      pkg,
      productWithResources,
      'Debug',
      slices,
      xcframeworkPath
    );

    for (const slice of slices) {
      const sliceEntries = await fs.readdir(path.join(xcframeworkPath, slice));
      assert.deepEqual(
        sliceEntries.filter((entry) => entry.endsWith('.bundle')),
        [],
        `Slice ${slice} must not carry a resource bundle beside the framework`
      );
    }
  });

  it('skips slices with an unrecognized identifier', async () => {
    const slices = ['ios-arm64', 'watchos-arm64_32'];
    const { pkg, xcframeworkPath } = await createFixtureAsync({ slices });

    await copyResourceBundlesIntoXCFrameworkAsync(
      pkg,
      productWithResources,
      'Debug',
      slices,
      xcframeworkPath
    );

    assert.deepEqual(
      await fs.readdir(path.join(xcframeworkPath, 'watchos-arm64_32', `${PRODUCT_NAME}.framework`)),
      []
    );
  });

  it('does nothing when no target declares resources', async () => {
    const slices = ['ios-arm64'];
    const { pkg, xcframeworkPath } = await createFixtureAsync({
      slices,
      product: productWithoutResources,
    });

    await copyResourceBundlesIntoXCFrameworkAsync(
      pkg,
      productWithoutResources,
      'Debug',
      slices,
      xcframeworkPath
    );

    assert.deepEqual(
      await fs.readdir(path.join(xcframeworkPath, 'ios-arm64', `${PRODUCT_NAME}.framework`)),
      []
    );
  });
});

const VERSION_PREFIX = path.join('2.2.0', '0.87.1', '250829098.0.17');

interface BuiltArtifact {
  flavor: 'debug' | 'release';
  versionPrefix?: string;
  productName?: string;
}

function artifactPath(
  buildPath: string,
  { flavor, versionPrefix, productName = PRODUCT_NAME }: BuiltArtifact
): string {
  return path.join(
    buildPath,
    'output',
    ...(versionPrefix ? [versionPrefix] : []),
    flavor,
    'xcframeworks',
    `${productName}.xcframework`
  );
}

async function createBuildPathAsync(artifacts: BuiltArtifact[]): Promise<string> {
  const buildPath = await fs.mkdtemp(path.join(os.tmpdir(), 'prebuild-find-framework-'));
  tempRoots.push(buildPath);
  for (const artifact of artifacts) {
    await fs.mkdirp(artifactPath(buildPath, artifact));
  }
  return buildPath;
}

describe('findFrameworkAtAnyVersion', () => {
  it('returns the non-versioned xcframework when the package has one', async () => {
    const buildPath = await createBuildPathAsync([{ flavor: 'debug' }]);

    assert.equal(
      Frameworks.findFrameworkAtAnyVersion(buildPath, PRODUCT_NAME, 'Debug'),
      artifactPath(buildPath, { flavor: 'debug' })
    );
  });

  it('falls back to a versioned xcframework when only that one was built', async () => {
    const artifact: BuiltArtifact = { flavor: 'release', versionPrefix: VERSION_PREFIX };
    const buildPath = await createBuildPathAsync([artifact]);

    assert.equal(
      Frameworks.findFrameworkAtAnyVersion(buildPath, PRODUCT_NAME, 'Release'),
      artifactPath(buildPath, artifact)
    );
  });

  it('prefers the non-versioned xcframework when a versioned one also exists', async () => {
    const versioned: BuiltArtifact = { flavor: 'debug', versionPrefix: VERSION_PREFIX };
    const buildPath = await createBuildPathAsync([versioned, { flavor: 'debug' }]);

    assert.equal(
      Frameworks.findFrameworkAtAnyVersion(buildPath, PRODUCT_NAME, 'Debug'),
      artifactPath(buildPath, { flavor: 'debug' })
    );
  });

  it('returns null when the product has not been built', async () => {
    const buildPath = await createBuildPathAsync([]);

    assert.equal(Frameworks.findFrameworkAtAnyVersion(buildPath, PRODUCT_NAME, 'Debug'), null);
  });

  it('chooses the lexicographically first version when several are built', async () => {
    const earlier: BuiltArtifact = { flavor: 'debug', versionPrefix: VERSION_PREFIX };
    const later: BuiltArtifact = {
      flavor: 'debug',
      versionPrefix: path.join('2.3.0', '0.87.1', '250829098.0.17'),
    };
    // Created newest-first so the expected answer is not simply the one created first. Glob does
    // not promise enumeration order either way, so the real guard is the sort itself.
    const buildPath = await createBuildPathAsync([later, earlier]);

    assert.equal(
      Frameworks.findFrameworkAtAnyVersion(buildPath, PRODUCT_NAME, 'Debug'),
      artifactPath(buildPath, earlier)
    );
  });

  it('ignores an xcframework whose version prefix has the wrong number of segments', async () => {
    const buildPath = await createBuildPathAsync([{ flavor: 'debug', versionPrefix: '1.0.0' }]);

    assert.equal(Frameworks.findFrameworkAtAnyVersion(buildPath, PRODUCT_NAME, 'Debug'), null);
  });

  it('returns the requested product, not another one built beside it', async () => {
    const requested: BuiltArtifact = { flavor: 'debug', versionPrefix: VERSION_PREFIX };
    const buildPath = await createBuildPathAsync([
      { ...requested, productName: 'ExpoImage' },
      requested,
    ]);

    assert.equal(
      Frameworks.findFrameworkAtAnyVersion(buildPath, PRODUCT_NAME, 'Debug'),
      artifactPath(buildPath, requested)
    );
  });

  it('never returns an artifact built for the other flavor', async () => {
    const buildPath = await createBuildPathAsync([
      { flavor: 'debug' },
      { flavor: 'debug', versionPrefix: VERSION_PREFIX },
    ]);

    assert.equal(Frameworks.findFrameworkAtAnyVersion(buildPath, PRODUCT_NAME, 'Release'), null);
  });
});

describe('rewriteInternalTargetModuleReferences', () => {
  const CORE_CONFIG: SPMConfig = {
    products: [
      {
        name: 'ExpoModulesCore',
        podName: 'ExpoModulesCore',
        platforms: ['iOS(.v15)'],
        targets: [
          { type: 'swift', name: 'ExpoModulesCore', path: 'ios' },
          { type: 'objc', name: 'ExpoModulesCore_ios_objc', path: 'ios/ObjC' },
        ],
      },
    ],
  };

  it('rewrites module selector references, keeping the `::` separator', () => {
    assert.equal(
      rewriteInternalTargetModuleReferences(
        'public func register(_ registry: ExpoModulesCore_ios_objc::EXModuleRegistry)',
        CORE_CONFIG
      ),
      'public func register(_ registry: ExpoModulesCore::EXModuleRegistry)'
    );
  });

  it('rewrites dot-qualified references, keeping the `.` separator', () => {
    assert.equal(
      rewriteInternalTargetModuleReferences(
        'public func register(_ registry: ExpoModulesCore_ios_objc.EXModuleRegistry)',
        CORE_CONFIG
      ),
      'public func register(_ registry: ExpoModulesCore.EXModuleRegistry)'
    );
  });

  it('rewrites both separators in the same interface, each keeping its own', () => {
    const contents = [
      'public var registry: ExpoModulesCore_ios_objc::EXModuleRegistry',
      'public var legacyRegistry: ExpoModulesCore_ios_objc.EXModuleRegistry',
    ].join('\n');

    assert.equal(
      rewriteInternalTargetModuleReferences(contents, CORE_CONFIG),
      [
        'public var registry: ExpoModulesCore::EXModuleRegistry',
        'public var legacyRegistry: ExpoModulesCore.EXModuleRegistry',
      ].join('\n')
    );
  });

  it('rewrites imports of the internal target to the product module', () => {
    const contents = [
      '@_exported import ExpoModulesCore_ios_objc',
      'import ExpoModulesCore_ios_objc',
    ].join('\n');

    assert.equal(
      rewriteInternalTargetModuleReferences(contents, CORE_CONFIG),
      ['@_exported import ExpoModulesCore', 'import ExpoModulesCore'].join('\n')
    );
  });

  it('leaves references to the target named after the product untouched', () => {
    const contents = [
      '@_exported import ExpoModulesCore',
      'public var view: ExpoModulesCore::ExpoView',
    ].join('\n');

    assert.equal(rewriteInternalTargetModuleReferences(contents, CORE_CONFIG), contents);
  });

  it('does not let a target corrupt the sibling target whose name it prefixes', () => {
    const siblingConfig: SPMConfig = {
      products: [
        {
          name: 'ExpoModulesCore',
          podName: 'ExpoModulesCore',
          platforms: ['iOS(.v15)'],
          targets: [
            { type: 'swift', name: 'ExpoModulesCore_ios', path: 'ios' },
            { type: 'objc', name: 'ExpoModulesCore_ios_objc', path: 'ios/ObjC' },
          ],
        },
      ],
    };
    const contents = [
      'public var registry: ExpoModulesCore_ios_objc::EXModuleRegistry',
      'public var view: ExpoModulesCore_ios::ExpoView',
    ].join('\n');

    assert.equal(
      rewriteInternalTargetModuleReferences(contents, siblingConfig),
      [
        'public var registry: ExpoModulesCore::EXModuleRegistry',
        'public var view: ExpoModulesCore::ExpoView',
      ].join('\n')
    );
  });

  it('leaves qualified references to other modules untouched', () => {
    const contents = [
      'public var name: Swift::String',
      '/// Wraps expo::createReactSchedulerHandle from the C++ runtime.',
      'public var jsi: ExpoModulesJSI::JavaScriptRuntime',
    ].join('\n');

    assert.equal(rewriteInternalTargetModuleReferences(contents, CORE_CONFIG), contents);
  });
});

describe('createProductTarballAsync', () => {
  /** The SwiftPM plugin's reader, which extracts the tarball when the app syncs its packages. */
  const swiftPMPlugin = require(
    path.resolve(__dirname, '../../../packages/expo/scripts/spm/flavored-frameworks.js')
  ) as {
    resolveFlavoredFramework(lookup: {
      packageName: string;
      moduleRoot: string;
      frameworkName: string;
      cacheDir: string;
    }): { flavors: Record<'debug' | 'release', string> } | null;
  };

  const libavifWithVariant: SPMPackageDependencyConfig = {
    url: 'https://github.com/SDWebImage/libavif-Xcode.git',
    productName: 'libavif',
    version: { exact: '1.0.0' },
    variants: [
      {
        name: 'core',
        when: { podfileProperty: 'expo-image.disable-libdav1d', equals: 'true' },
        manifestPatches: [{ find: 'libaom', replace: '' }],
      },
    ],
  };
  const productWithVariant: SPMProduct = {
    ...productWithoutResources,
    spmPackages: [libavifWithVariant],
  };

  it('packs a tarball the SwiftPM plugin reads when a bundled dependency has a variant', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'prebuild-product-tarball-'));
    tempRoots.push(root);
    const pkg: SPMPackageSource = {
      path: path.join(root, 'packages', PACKAGE_NAME),
      buildPath: path.join(root, 'build'),
      packageName: PACKAGE_NAME,
      packageVersion: '1.0.0',
      getSwiftPMConfiguration: (): SPMConfig => ({ products: [productWithVariant] }),
    };
    const downloaded = path.join(root, 'downloaded');
    const spmDepsRoot = path.join(root, 'spm-deps');
    for (const buildType of ['Debug', 'Release'] as const) {
      const outputDir = Frameworks.getFrameworksOutputPath(pkg.buildPath, buildType);
      for (const xcframework of [`${PRODUCT_NAME}.xcframework`, 'libavif.xcframework']) {
        await fs.outputFile(path.join(outputDir, xcframework, 'Info.plist'), '<plist/>');
      }
      await fs.outputFile(
        path.join(
          spmDepsRoot,
          'libavif-core',
          buildType.toLowerCase(),
          'libavif.xcframework',
          'Info.plist'
        ),
        '<plist/>'
      );
      await copySPMDependencyVariantsAsync(spmDepsRoot, libavifWithVariant, buildType, outputDir);
      await createProductTarballAsync(pkg, productWithVariant, buildType, true);
      const tarball = Frameworks.getTarballPath(pkg.buildPath, PRODUCT_NAME, buildType);
      await fs.copy(
        tarball,
        path.join(downloaded, PACKAGE_NAME, path.relative(pkg.buildPath, tarball))
      );
    }

    const savedOverride = process.env.EXPO_PRECOMPILED_MODULES_PATH;
    process.env.EXPO_PRECOMPILED_MODULES_PATH = downloaded;
    try {
      const framework = swiftPMPlugin.resolveFlavoredFramework({
        packageName: PACKAGE_NAME,
        moduleRoot: pkg.path,
        frameworkName: PRODUCT_NAME,
        cacheDir: path.join(root, 'cache'),
      });
      assert.ok(framework);
      for (const xcframework of Object.values(framework.flavors)) {
        assert.ok(await fs.pathExists(path.join(xcframework, 'Info.plist')));
      }
    } finally {
      if (savedOverride === undefined) {
        delete process.env.EXPO_PRECOMPILED_MODULES_PATH;
      } else {
        process.env.EXPO_PRECOMPILED_MODULES_PATH = savedOverride;
      }
    }
  });
});
