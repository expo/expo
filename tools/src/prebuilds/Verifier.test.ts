/**
 * Tests for the xcframework verifier's swiftinterface checks:
 *  - findInternalTargetModuleReferences (internal SPM target names left in a .swiftinterface)
 *  - verifySwiftInterfaceImports (the check that turns those references into a failure)
 */
import fs from 'fs-extra';
import assert from 'node:assert/strict';
import os from 'node:os';
import { afterEach, describe, it } from 'node:test';
import path from 'path';

import type { SPMConfig, SPMProduct } from './SPMConfig.types';
import {
  findInternalTargetModuleReferences,
  getInternalTargetNames,
  verifySwiftInterfaceImports,
} from './Verifier';

const FRAMEWORK_NAME = 'ExpoModulesCore';

const CORE_PACKAGE_CONFIG: SPMConfig = {
  products: [
    {
      name: 'ExpoModulesCore',
      podName: 'ExpoModulesCore',
      platforms: ['iOS(.v15)'],
      targets: [
        { type: 'cpp', name: 'ExpoModulesCore_common_cpp' },
        { type: 'cpp', name: 'ExpoModulesCoreObjC' },
        { type: 'swift', name: 'ExpoModulesCore' },
      ],
    },
    {
      name: 'ExpoModulesWorklets',
      podName: 'ExpoModulesWorklets',
      platforms: ['iOS(.v15)'],
      targets: [
        { type: 'cpp', name: 'ExpoModulesWorkletsObjC' },
        { type: 'swift', name: 'ExpoModulesWorklets' },
      ],
    },
  ],
};

describe('getInternalTargetNames', () => {
  it('names the C, C++ and ObjC targets, but not Swift targets or binary frameworks', () => {
    const product: SPMProduct = {
      name: 'ExpoModulesCore',
      podName: 'ExpoModulesCore',
      platforms: ['iOS(.v15)'],
      targets: [
        { type: 'cpp', name: 'ExpoModulesCore_common_cpp' },
        { type: 'cpp', name: 'ExpoModulesCoreObjC' },
        { type: 'objc', name: 'ExpoModulesCoreLegacy' },
        { type: 'swift', name: 'ExpoModulesCore' },
        { type: 'framework', name: 'Lottie', path: 'Lottie.xcframework' },
      ],
    };

    assert.deepEqual(
      getInternalTargetNames({ products: [product] }),
      new Set(['ExpoModulesCore_common_cpp', 'ExpoModulesCoreObjC', 'ExpoModulesCoreLegacy'])
    );
  });

  it('does not name a target that has the product name, because that target is the product module', () => {
    const product: SPMProduct = {
      name: 'RNScreens',
      podName: 'RNScreens',
      platforms: ['iOS(.v15)'],
      targets: [
        { type: 'cpp', name: 'RNScreens_common_cpp' },
        { type: 'objc', name: 'RNScreens' },
      ],
    };

    assert.deepEqual(
      getInternalTargetNames({ products: [product] }),
      new Set(['RNScreens_common_cpp'])
    );
  });

  it('names the internal targets of every product in the package', () => {
    assert.deepEqual(
      getInternalTargetNames(CORE_PACKAGE_CONFIG),
      new Set(['ExpoModulesCore_common_cpp', 'ExpoModulesCoreObjC', 'ExpoModulesWorkletsObjC'])
    );
  });

  it('does not name a target that has the name of another product in the package', () => {
    const config: SPMConfig = {
      products: [
        {
          name: 'ExpoFoo',
          podName: 'ExpoFoo',
          platforms: ['iOS(.v15)'],
          targets: [
            { type: 'objc', name: 'ExpoFooObjC' },
            { type: 'swift', name: 'ExpoFoo' },
          ],
        },
        {
          name: 'ExpoFooObjC',
          podName: 'ExpoFooObjC',
          platforms: ['iOS(.v15)'],
          targets: [{ type: 'objc', name: 'ExpoFooObjC' }],
        },
      ],
    };

    assert.deepEqual(getInternalTargetNames(config), new Set());
  });
});

describe('findInternalTargetModuleReferences', () => {
  it('reports a module selector reference to an internal target', () => {
    assert.deepEqual(
      findInternalTargetModuleReferences(
        'public func register(_ registry: ExpoModulesCore_ios_objc::EXModuleRegistry)',
        FRAMEWORK_NAME
      ),
      [{ module: 'ExpoModulesCore_ios_objc', count: 1, separators: ['::'] }]
    );
  });

  it('reports a dot-qualified reference to an internal target', () => {
    assert.deepEqual(
      findInternalTargetModuleReferences(
        'public func register(_ registry: ExpoModulesCore_ios_objc.EXModuleRegistry)',
        FRAMEWORK_NAME
      ),
      [{ module: 'ExpoModulesCore_ios_objc', count: 1, separators: ['.'] }]
    );
  });

  it('reports each module once, with every occurrence and separator it found', () => {
    const contents = [
      'public var registry: ExpoModulesCore_ios_objc::EXModuleRegistry',
      'public var legacy: ExpoModulesCore_ios_objc.EXLegacyModuleRegistry',
      'public var appContext: ExpoModulesCore_ios_objc::EXAppContext',
      'public var events: ExpoModulesCore_common_cpp::EventEmitter',
    ].join('\n');

    assert.deepEqual(findInternalTargetModuleReferences(contents, FRAMEWORK_NAME), [
      { module: 'ExpoModulesCore_ios_objc', count: 3, separators: ['::', '.'] },
      { module: 'ExpoModulesCore_common_cpp', count: 1, separators: ['::'] },
    ]);
  });

  it('reports an internal target of another package, which this build cannot rewrite', () => {
    assert.deepEqual(
      findInternalTargetModuleReferences(
        'public var object: ExpoModulesJSI_ios_objc.JavaScriptObject',
        FRAMEWORK_NAME
      ),
      [{ module: 'ExpoModulesJSI_ios_objc', count: 1, separators: ['.'] }]
    );
  });

  it('reports internal targets named after their product rather than their kind', () => {
    assert.deepEqual(
      findInternalTargetModuleReferences('public var db: ExpoSQLite_c::sqlite3', 'ExpoSQLite'),
      [{ module: 'ExpoSQLite_c', count: 1, separators: ['::'] }]
    );
    assert.deepEqual(
      findInternalTargetModuleReferences(
        'public var view: RNReanimated_view::REAView',
        'RNReanimated'
      ),
      [{ module: 'RNReanimated_view', count: 1, separators: ['::'] }]
    );
  });

  it('reports an internal target that spm.config.json names without a kind suffix', () => {
    assert.deepEqual(
      findInternalTargetModuleReferences(
        'public var registry: ExpoModulesCoreObjC::EXModuleRegistry',
        FRAMEWORK_NAME,
        new Set(['ExpoModulesCoreObjC'])
      ),
      [{ module: 'ExpoModulesCoreObjC', count: 1, separators: ['::'] }]
    );
  });

  it("reports another product's internal target that the interface names", () => {
    assert.deepEqual(
      findInternalTargetModuleReferences(
        'public var registry: ExpoModulesCoreObjC::EXModuleRegistry',
        'ExpoModulesWorklets',
        getInternalTargetNames(CORE_PACKAGE_CONFIG)
      ),
      [{ module: 'ExpoModulesCoreObjC', count: 1, separators: ['::'] }]
    );
  });

  it('reports a lowercase internal target name', () => {
    assert.deepEqual(
      findInternalTargetModuleReferences(
        'public var spec: rnskia_codegen_modules::NativeSkiaSpec',
        'RNSkia'
      ),
      [{ module: 'rnskia_codegen_modules', count: 1, separators: ['::'] }]
    );
  });

  it('reports nothing for an interface that only names product modules', () => {
    const contents = [
      '// swift-interface-format-version: 1.0',
      '@_exported import ExpoModulesCore',
      'import Swift',
      'public var name: Swift::String',
      'public var view: ExpoModulesCore::ExpoView',
      'public var legacy: ExpoModulesCore.ExpoView',
      'public var object: ExpoModulesJSI::JavaScriptObject',
    ].join('\n');

    assert.deepEqual(findInternalTargetModuleReferences(contents, FRAMEWORK_NAME), []);
  });

  it('ignores an internal target name that is not in a qualified position', () => {
    const contents = [
      '/// Bridges to expo::createReactSchedulerHandle in ExpoModulesCore_common_cpp.',
      'import ExpoModulesCore_ios_objc',
      'public var suffixOnly: my_cpp_helpers::Thing',
    ].join('\n');

    assert.deepEqual(findInternalTargetModuleReferences(contents, FRAMEWORK_NAME), []);
  });

  it('does not treat every leading-underscore module as internal when the framework is unnamed', () => {
    const contents = [
      'public var task: _Concurrency.Task<Swift.Void, Swift.Never>',
      'public var regex: _StringProcessing.Regex<Swift.Substring>',
    ].join('\n');

    assert.deepEqual(findInternalTargetModuleReferences(contents, ''), []);
  });
});

describe('verifySwiftInterfaceImports', () => {
  const tempRoots: string[] = [];

  afterEach(async () => {
    await Promise.all(tempRoots.splice(0).map((root) => fs.remove(root)));
  });

  /** Lays out the part of a built framework the import check reads: a modulemap and one interface. */
  async function createFrameworkFixtureAsync(interfaceContents: string): Promise<{
    frameworkPath: string;
    swiftInterfacePath: string;
  }> {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'verifier-swiftinterface-'));
    tempRoots.push(root);

    const frameworkPath = path.join(root, `${FRAMEWORK_NAME}.framework`);
    await fs.outputFile(
      path.join(frameworkPath, 'Modules', 'module.modulemap'),
      `framework module ${FRAMEWORK_NAME} {\n}\n`
    );

    const swiftInterfacePath = path.join(
      frameworkPath,
      'Modules',
      `${FRAMEWORK_NAME}.swiftmodule`,
      'arm64-apple-ios.swiftinterface'
    );
    await fs.outputFile(swiftInterfacePath, interfaceContents);

    return { frameworkPath, swiftInterfacePath };
  }

  const CLEAN_INTERFACE = [
    '// swift-interface-format-version: 1.0',
    '@_exported import ExpoModulesCore',
    'import Swift',
    'public var registry: ExpoModulesCore::EXModuleRegistry',
  ].join('\n');

  it('reports an issue for a qualified reference to an internal target', async () => {
    const { frameworkPath, swiftInterfacePath } = await createFrameworkFixtureAsync(
      [
        '// swift-interface-format-version: 1.0',
        '@_exported import ExpoModulesCore',
        'public var registry: ExpoModulesCore_ios_objc::EXModuleRegistry',
        'public var appContext: ExpoModulesCore_ios_objc::EXAppContext',
      ].join('\n')
    );

    const issues = await verifySwiftInterfaceImports(swiftInterfacePath, frameworkPath);

    assert.equal(issues.length, 1);
    assert.match(
      issues[0],
      /arm64-apple-ios\.swiftinterface: 2 references to 'ExpoModulesCore_ios_objc'/
    );
    assert.match(issues[0], /is not imported through module/);
  });

  it('reports an import of an internal target that spm.config.json names without a kind suffix', async () => {
    const { frameworkPath, swiftInterfacePath } = await createFrameworkFixtureAsync(
      [
        '// swift-interface-format-version: 1.0',
        '@_exported import ExpoModulesCore',
        'import ExpoModulesCoreObjC',
      ].join('\n')
    );

    const issues = await verifySwiftInterfaceImports(
      swiftInterfacePath,
      frameworkPath,
      new Set(),
      null,
      new Set(['ExpoModulesCoreObjC'])
    );

    assert.equal(issues.length, 1);
    assert.match(issues[0], /import of internal SPM target 'ExpoModulesCoreObjC'/);
  });

  it('reports no issue for an interface that only names product modules', async () => {
    const { frameworkPath, swiftInterfacePath } =
      await createFrameworkFixtureAsync(CLEAN_INTERFACE);

    assert.deepEqual(await verifySwiftInterfaceImports(swiftInterfacePath, frameworkPath), []);
  });

  describe('with an SDK', () => {
    /** Creates an empty SDK directory; each entry is a path under `System/Library/Frameworks`. */
    async function createSdkFixtureAsync(frameworkEntries: string[]): Promise<string> {
      const sdkPath = await fs.mkdtemp(path.join(os.tmpdir(), 'verifier-sdk-'));
      tempRoots.push(sdkPath);
      for (const entry of frameworkEntries) {
        await fs.outputFile(path.join(sdkPath, 'System', 'Library', 'Frameworks', entry), '');
      }
      return sdkPath;
    }

    const interfaceExporting = (moduleName: string) =>
      ['// swift-interface-format-version: 1.0', `@_exported import ${moduleName}`].join('\n');

    it('accepts an exported cross-import overlay that the SDK ships', async () => {
      const { frameworkPath, swiftInterfacePath } = await createFrameworkFixtureAsync(
        interfaceExporting('_AppIntents_SwiftUI')
      );
      const sdkPath = await createSdkFixtureAsync(['_AppIntents_SwiftUI.framework/Info.plist']);

      assert.deepEqual(
        await verifySwiftInterfaceImports(swiftInterfacePath, frameworkPath, new Set(), sdkPath),
        []
      );
    });

    it('accepts an exported framework that the SDK ships', async () => {
      const { frameworkPath, swiftInterfacePath } = await createFrameworkFixtureAsync(
        interfaceExporting('AppIntents')
      );
      const sdkPath = await createSdkFixtureAsync(['AppIntents.framework/Info.plist']);

      assert.deepEqual(
        await verifySwiftInterfaceImports(swiftInterfacePath, frameworkPath, new Set(), sdkPath),
        []
      );
    });
  });
});
