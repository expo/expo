import { vol } from 'memfs';

import {
  collectPackageRoots,
  groupScannedModules,
  groupScannedPackageClasses,
  hasModuleAnnotations,
  scanExpoModulesAsync,
  type ModulesScanner,
  type ScanPackagesOutput,
} from '../apple/moduleScanner';

afterEach(() => {
  vol.reset();
});

const ALL_PLATFORMS = ['iOS', 'macOS', 'tvOS'];

const packageRoots: Record<string, string> = {
  'expo-clipboard': '/app/node_modules/expo-clipboard',
  'expo-camera': '/app/node_modules/expo-camera',
};

function scannerOutput(partial: Partial<ScanPackagesOutput>): ScanPackagesOutput {
  return {
    schemaVersion: 2,
    modules: [],
    warnings: [],
    stats: { filesScanned: 0, filesParsed: 0, durationMs: 0 },
    ...partial,
  };
}

function mockScanner(result: ScanPackagesOutput | Error): ModulesScanner {
  return {
    scanPackages: jest.fn(() =>
      result instanceof Error ? Promise.reject(result) : Promise.resolve(result)
    ),
  };
}

describe(scanExpoModulesAsync, () => {
  it('scans every package root with a timeout', async () => {
    const scanner = mockScanner(scannerOutput({}));

    await scanExpoModulesAsync(scanner, packageRoots);

    expect(scanner.scanPackages).toHaveBeenCalledWith(
      ['/app/node_modules/expo-clipboard', '/app/node_modules/expo-camera'],
      { timeout: 5000 }
    );
  });

  it('never writes to stdout, which must stay parseable for resolve --json', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation();
    jest.spyOn(console, 'warn').mockImplementation();

    await scanExpoModulesAsync(mockScanner(new Error('scan failure')), packageRoots);
    await scanExpoModulesAsync(mockScanner(scannerOutput({})), packageRoots);

    expect(log).not.toHaveBeenCalled();
  });

  it('returns the scan result', async () => {
    const output = scannerOutput({
      modules: [
        {
          name: 'ClipboardModule',
          jsName: 'Clipboard',
          accessLevel: 'public',
          file: '/app/node_modules/expo-clipboard/ios/ClipboardModule.swift',
          platforms: ALL_PLATFORMS,
        },
      ],
    });

    expect(await scanExpoModulesAsync(mockScanner(output), packageRoots)).toBe(output);
  });

  it('returns null and warns when the scan fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation();

    expect(
      await scanExpoModulesAsync(
        mockScanner(new Error('`scan-packages` returned schema version 3')),
        packageRoots
      )
    ).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/^warning: .*only modules declared.*schema version 3/)
    );
  });

  it('returns null without scanning when there are no package roots', async () => {
    const scanner = mockScanner(scannerOutput({}));

    expect(await scanExpoModulesAsync(scanner, {})).toBeNull();
    expect(scanner.scanPackages).not.toHaveBeenCalled();
  });

  it('prints the scanner warnings with their locations', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation();
    const output = scannerOutput({
      warnings: [
        {
          message: "cannot evaluate 'canImport(SomeSDK)' in a static scan",
          file: '/app/node_modules/expo-camera/ios/CameraModule.swift',
          line: 3,
        },
      ],
    });

    await scanExpoModulesAsync(mockScanner(output), packageRoots);

    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/CameraModule\.swift:3: warning: .+canImport\(SomeSDK\)/)
    );
  });
});

describe(groupScannedModules, () => {
  it('assigns each module to the package whose root contains its file', () => {
    const output = scannerOutput({
      modules: [
        {
          name: 'ClipboardModule',
          jsName: 'Clipboard',
          accessLevel: 'public',
          file: '/app/node_modules/expo-clipboard/ios/ClipboardModule.swift',
          platforms: ALL_PLATFORMS,
        },
        {
          name: 'CameraModule',
          jsName: 'CameraModule',
          accessLevel: 'open',
          file: '/app/node_modules/expo-camera/ios/CameraModule.swift',
          platforms: ALL_PLATFORMS,
        },
      ],
    });

    const grouped = groupScannedModules(output, packageRoots, 'ios');

    expect(grouped).toEqual({
      'expo-clipboard': [
        {
          name: 'ClipboardModule',
          file: '/app/node_modules/expo-clipboard/ios/ClipboardModule.swift',
        },
      ],
      'expo-camera': [
        { name: 'CameraModule', file: '/app/node_modules/expo-camera/ios/CameraModule.swift' },
      ],
    });
  });

  it('excludes classes that are not public or open, with a warning', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation();
    const output = scannerOutput({
      modules: [
        {
          name: 'InternalModule',
          jsName: 'InternalModule',
          accessLevel: 'internal',
          file: '/app/node_modules/expo-clipboard/ios/InternalModule.swift',
          platforms: ALL_PLATFORMS,
        },
        {
          name: 'PrivateModule',
          jsName: 'PrivateModule',
          accessLevel: 'private',
          file: '/app/node_modules/expo-clipboard/ios/Tests/PrivateModule.swift',
          platforms: ALL_PLATFORMS,
        },
      ],
    });

    const grouped = groupScannedModules(output, packageRoots, 'ios');

    expect(grouped).toEqual({});
    // The internal (default) access level is likely unintentional, so it warns; the explicitly
    // spelled private one is a deliberate opt-out (e.g. a test fixture) and stays quiet.
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/InternalModule.+public/));
  });

  it('keeps a symlinked source file in the package that contains the link', () => {
    vol.fromJSON({ '/app/shared/SharedModule.swift': '' });
    vol.mkdirSync('/app/node_modules/expo-clipboard/ios', { recursive: true });
    const file = '/app/node_modules/expo-clipboard/ios/SharedModule.swift';
    vol.symlinkSync('/app/shared/SharedModule.swift', file);
    const output = scannerOutput({
      modules: [
        {
          name: 'SharedModule',
          jsName: 'Shared',
          accessLevel: 'public',
          file,
          platforms: ALL_PLATFORMS,
        },
      ],
    });

    const grouped = groupScannedModules(output, packageRoots, 'ios');

    expect(grouped).toEqual({ 'expo-clipboard': [{ name: 'SharedModule', file }] });
  });

  it('leaves out a module outside of every package root, with a warning', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation();
    const output = scannerOutput({
      modules: [
        {
          name: 'StrayModule',
          jsName: 'StrayModule',
          accessLevel: 'public',
          file: '/somewhere/else/StrayModule.swift',
          platforms: ALL_PLATFORMS,
        },
      ],
    });

    expect(groupScannedModules(output, packageRoots, 'ios')).toEqual({});
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/StrayModule.+\/somewhere\/else\/StrayModule\.swift.+won't be linked/)
    );
  });

  it('assigns a module whose reported path reaches its package through a symlink', () => {
    // On macOS `/tmp` and `/var` are symlinks into `/private`. The roots come from
    // `fs.realpathSync`, while the scanner reports the path without the `/private` prefix.
    vol.fromJSON({
      '/private/tmp/app/node_modules/expo-clipboard/ios/ClipboardModule.swift': '',
    });
    vol.symlinkSync('/private/tmp', '/tmp');
    const output = scannerOutput({
      modules: [
        {
          name: 'ClipboardModule',
          jsName: 'ExpoClipboard',
          accessLevel: 'public',
          file: '/tmp/app/node_modules/expo-clipboard/ios/ClipboardModule.swift',
          platforms: ALL_PLATFORMS,
        },
      ],
    });

    expect(
      groupScannedModules(
        output,
        { 'expo-clipboard': '/private/tmp/app/node_modules/expo-clipboard' },
        'ios'
      )
    ).toEqual({
      'expo-clipboard': [
        {
          name: 'ClipboardModule',
          // The real path, which is what the pod lookup in `apple.ts` compares with.
          file: '/private/tmp/app/node_modules/expo-clipboard/ios/ClipboardModule.swift',
        },
      ],
    });
  });

  it('skips a class that does not compile for the platform being linked', () => {
    // From schema 2 the scanner reports each module's platforms instead of omitting conditional
    // ones. The provider references a class by name, so emitting one the target can't see would
    // fail the build.
    const output = scannerOutput({
      schemaVersion: 2,
      modules: [
        {
          name: 'TvOnlyModule',
          jsName: 'TvOnlyModule',
          accessLevel: 'public',
          file: '/app/node_modules/expo-camera/ios/TvOnlyModule.swift',
          platforms: ['tvOS'],
        },
        {
          name: 'CameraModule',
          jsName: 'CameraModule',
          accessLevel: 'public',
          file: '/app/node_modules/expo-camera/ios/CameraModule.swift',
          platforms: ['iOS', 'tvOS'],
        },
      ],
    });

    expect(groupScannedModules(output, packageRoots, 'ios')).toEqual({
      'expo-camera': [
        { name: 'CameraModule', file: '/app/node_modules/expo-camera/ios/CameraModule.swift' },
      ],
    });
    expect(groupScannedModules(output, packageRoots, 'tvos')).toEqual({
      'expo-camera': [
        { name: 'TvOnlyModule', file: '/app/node_modules/expo-camera/ios/TvOnlyModule.swift' },
        { name: 'CameraModule', file: '/app/node_modules/expo-camera/ios/CameraModule.swift' },
      ],
    });
  });

  it('skips a class whose compilation condition the scanner could not evaluate', () => {
    // An empty list is how the scanner reports `#if DEBUG` or `canImport(...)`, which it warns
    // about separately. Declaring the class in the module config stays the way to link it.
    const output = scannerOutput({
      schemaVersion: 2,
      modules: [
        {
          name: 'DebugOnlyModule',
          jsName: 'DebugOnlyModule',
          accessLevel: 'public',
          file: '/app/node_modules/expo-camera/ios/DebugOnlyModule.swift',
          platforms: [],
        },
      ],
    });

    expect(groupScannedModules(output, packageRoots, 'ios')).toEqual({});
    expect(groupScannedModules(output, packageRoots, 'apple')).toEqual({});
  });

  it('links every reported class for the umbrella apple platform', () => {
    // Pods resolve for `apple`, which has no single target to match against.
    const output = scannerOutput({
      schemaVersion: 2,
      modules: [
        {
          name: 'TvOnlyModule',
          jsName: 'TvOnlyModule',
          accessLevel: 'public',
          file: '/app/node_modules/expo-camera/ios/TvOnlyModule.swift',
          platforms: ['tvOS'],
        },
      ],
    });

    expect(groupScannedModules(output, packageRoots, 'apple')).toEqual({
      'expo-camera': [
        { name: 'TvOnlyModule', file: '/app/node_modules/expo-camera/ios/TvOnlyModule.swift' },
      ],
    });
  });

  it('skips malformed entries instead of failing the whole report', () => {
    // `isPathInside` throws on a non-string path, which would escape the scan's error handling.
    const output = scannerOutput({
      modules: [
        { name: 'NoFile', jsName: 'NoFile', accessLevel: 'public' },
        {
          jsName: 'NoName',
          accessLevel: 'public',
          file: '/app/node_modules/expo-camera/ios/A.swift',
          platforms: ALL_PLATFORMS,
        },
        {
          name: 'CameraModule',
          jsName: 'CameraModule',
          accessLevel: 'public',
          file: '/app/node_modules/expo-camera/ios/CameraModule.swift',
          platforms: ALL_PLATFORMS,
        },
      ] as any,
    });

    expect(groupScannedModules(output, packageRoots, 'ios')).toEqual({
      'expo-camera': [
        { name: 'CameraModule', file: '/app/node_modules/expo-camera/ios/CameraModule.swift' },
      ],
    });
  });

  it('reports a module found under overlapping roots only once', () => {
    // A package nested inside another one (a hoisted npm or yarn install) makes the scanner walk
    // the nested directory once per containing root and report its modules once per walk. Linking
    // the same class twice would register the module twice in the runtime.
    const nestedRoots = {
      'expo-camera': '/app/node_modules/expo-camera',
      'expo-camera-next': '/app/node_modules/expo-camera/node_modules/expo-camera-next',
    };
    const scannedModule = {
      name: 'NextCameraModule',
      jsName: 'NextCameraModule',
      accessLevel: 'public',
      file: '/app/node_modules/expo-camera/node_modules/expo-camera-next/ios/NextCameraModule.swift',
      platforms: ALL_PLATFORMS,
    } as const;
    const output = scannerOutput({ modules: [scannedModule, scannedModule] });

    const grouped = groupScannedModules(output, nestedRoots, 'ios');

    expect(grouped).toEqual({
      'expo-camera-next': [{ name: 'NextCameraModule', file: scannedModule.file }],
    });
  });

  it('warns once about an internal class reported several times', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation();
    const scannedModule = {
      name: 'InternalModule',
      jsName: 'InternalModule',
      accessLevel: 'internal',
      file: '/app/node_modules/expo-clipboard/ios/InternalModule.swift',
      platforms: ALL_PLATFORMS,
    } as const;
    const output = scannerOutput({ modules: [scannedModule, scannedModule] });

    groupScannedModules(output, packageRoots, 'ios');

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('links a class declared in several files of one package only once', () => {
    // A package can declare the same class name in per-platform files behind conditional
    // compilation. Only one of them ever compiles, and the provider references the class by name,
    // so the tuple must be emitted once no matter how many declarations the scan reports.
    const output = scannerOutput({
      modules: [
        {
          name: 'CameraModule',
          jsName: 'CameraModule',
          accessLevel: 'public',
          file: '/app/node_modules/expo-camera/ios/CameraModule.swift',
          platforms: ALL_PLATFORMS,
        },
        {
          name: 'CameraModule',
          jsName: 'CameraModule',
          accessLevel: 'public',
          file: '/app/node_modules/expo-camera/tvos/CameraModule.swift',
          platforms: ALL_PLATFORMS,
        },
      ],
    });

    const grouped = groupScannedModules(output, packageRoots, 'ios');

    expect(grouped).toEqual({
      'expo-camera': [
        { name: 'CameraModule', file: '/app/node_modules/expo-camera/ios/CameraModule.swift' },
      ],
    });
  });

  it('prefers the longest matching root for nested package paths', () => {
    const nestedRoots = {
      'expo-camera': '/app/node_modules/expo-camera',
      'expo-camera-next': '/app/node_modules/expo-camera/next',
    };
    const output = scannerOutput({
      modules: [
        {
          name: 'NextCameraModule',
          jsName: 'NextCameraModule',
          accessLevel: 'public',
          file: '/app/node_modules/expo-camera/next/ios/NextCameraModule.swift',
          platforms: ALL_PLATFORMS,
        },
      ],
    });

    const grouped = groupScannedModules(output, nestedRoots, 'ios');

    expect(grouped).toEqual({
      'expo-camera-next': [
        {
          name: 'NextCameraModule',
          file: '/app/node_modules/expo-camera/next/ios/NextCameraModule.swift',
        },
      ],
    });
  });
});

describe(groupScannedPackageClasses, () => {
  function scannedClass(
    name: string,
    file: string,
    accessLevel: ScanPackagesOutput['modules'][number]['accessLevel'] = 'public'
  ) {
    return { name, jsName: name, accessLevel, file, platforms: ALL_PLATFORMS };
  }

  it('groups the modules, shared objects and views by package', () => {
    const output = scannerOutput({
      modules: [
        scannedClass('CameraModule', '/app/node_modules/expo-camera/ios/CameraModule.swift'),
      ],
      sharedObjects: [
        scannedClass('CameraSession', '/app/node_modules/expo-camera/ios/CameraSession.swift'),
        scannedClass('ClipboardItem', '/app/node_modules/expo-clipboard/ios/ClipboardItem.swift'),
      ],
      views: [scannedClass('CameraView', '/app/node_modules/expo-camera/ios/CameraView.swift')],
    });

    expect(groupScannedPackageClasses(output, packageRoots, 'ios')).toEqual({
      modules: {
        'expo-camera': [
          { name: 'CameraModule', file: '/app/node_modules/expo-camera/ios/CameraModule.swift' },
        ],
      },
      sharedObjects: {
        'expo-camera': [
          { name: 'CameraSession', file: '/app/node_modules/expo-camera/ios/CameraSession.swift' },
        ],
        'expo-clipboard': [
          {
            name: 'ClipboardItem',
            file: '/app/node_modules/expo-clipboard/ios/ClipboardItem.swift',
          },
        ],
      },
      views: {
        'expo-camera': [
          { name: 'CameraView', file: '/app/node_modules/expo-camera/ios/CameraView.swift' },
        ],
      },
    });
  });

  it('accepts the output of a scanner that does not report shared objects and views', () => {
    const output = scannerOutput({});
    delete output.sharedObjects;
    delete output.views;

    expect(groupScannedPackageClasses(output, packageRoots, 'ios')).toEqual({
      modules: {},
      sharedObjects: {},
      views: {},
    });
  });

  it('excludes internal shared objects and views without a warning', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation();
    const output = scannerOutput({
      sharedObjects: [
        scannedClass(
          'CameraSession',
          '/app/node_modules/expo-camera/ios/CameraSession.swift',
          'internal'
        ),
      ],
      views: [
        scannedClass(
          'CameraView',
          '/app/node_modules/expo-camera/ios/CameraView.swift',
          'internal'
        ),
      ],
    });

    expect(groupScannedPackageClasses(output, packageRoots, 'ios')).toEqual({
      modules: {},
      sharedObjects: {},
      views: {},
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe(collectPackageRoots, () => {
  it('resolves symlinked package paths to their real directories', () => {
    vol.fromJSON({ '/store/expo-camera/package.json': '{}' });
    vol.mkdirSync('/app/node_modules', { recursive: true });
    vol.symlinkSync('/store/expo-camera', '/app/node_modules/expo-camera');

    const roots = collectPackageRoots({
      'expo-camera': {
        name: 'expo-camera',
        path: '/app/node_modules/expo-camera',
        version: '1.0.0',
      },
    });

    // The scanner reports fully resolved absolute paths, so the roots used for the path-prefix
    // grouping must be resolved the same way, or a symlinked package matches nothing.
    expect(roots).toEqual({ 'expo-camera': '/store/expo-camera' });
  });

  it('deduplicates package names sharing one directory, keeping the first', () => {
    vol.fromJSON({ '/app/node_modules/expo-camera/package.json': '{}' });

    const roots = collectPackageRoots({
      'expo-camera': {
        name: 'expo-camera',
        path: '/app/node_modules/expo-camera',
        version: '1.0.0',
      },
      'camera-alias': {
        name: 'camera-alias',
        path: '/app/node_modules/expo-camera',
        version: '1.0.0',
      },
    });

    expect(roots).toEqual({ 'expo-camera': '/app/node_modules/expo-camera' });
  });

  it('skips packages whose path does not exist', () => {
    expect(
      collectPackageRoots({
        gone: { name: 'gone', path: '/nonexistent/gone', version: '1.0.0' },
      })
    ).toEqual({});
  });
});

describe(hasModuleAnnotations, () => {
  it('finds an @ExpoModule attribute in a nested Swift source', () => {
    vol.fromJSON({
      '/app/node_modules/expo-haptics/ios/Sources/HapticsModule.swift':
        'import ExpoModulesCore\n\n@ExpoModule("ExpoHaptics")\npublic class HapticsModule: Module {}\n',
    });
    expect(hasModuleAnnotations('/app/node_modules/expo-haptics')).toBe(true);
  });

  it('finds an @ExpoModule attribute that follows other attributes on the line', () => {
    vol.fromJSON({
      '/app/node_modules/expo-a/ios/A.swift':
        '@MainActor @ExpoModule("A")\npublic class AModule {}\n',
      '/app/node_modules/expo-b/ios/B.swift': '@objc(B) @ExpoModule\npublic class BModule {}\n',
      '/app/node_modules/expo-c/ios/C.swift': '// @MainActor @ExpoModule\nclass C {}\n',
    });
    expect(hasModuleAnnotations('/app/node_modules/expo-a')).toBe(true);
    expect(hasModuleAnnotations('/app/node_modules/expo-b')).toBe(true);
    expect(hasModuleAnnotations('/app/node_modules/expo-c')).toBe(false);
  });

  it('ignores mentions in comments and non-Swift files', () => {
    vol.fromJSON({
      '/app/node_modules/expo-modules-core/ios/ModuleHolder.swift':
        '/// Set by the `@ExpoModule` macro.\nlet name = "x"\n',
      '/app/node_modules/expo-modules-core/README.md': '@ExpoModule\n',
    });
    expect(hasModuleAnnotations('/app/node_modules/expo-modules-core')).toBe(false);
  });

  it('skips the directories the scanner prunes', () => {
    vol.fromJSON({
      '/app/node_modules/expo-foo/ios/Tests/FooTests.swift': '@ExpoModule\nclass FooModule {}\n',
      '/app/node_modules/expo-foo/example/ios/App.swift': '@ExpoModule\nclass AppModule {}\n',
      '/app/node_modules/expo-foo/node_modules/expo-bar/ios/Bar.swift':
        '@ExpoModule\npublic class BarModule {}\n',
    });
    expect(hasModuleAnnotations('/app/node_modules/expo-foo')).toBe(false);
  });

  it('returns false for a missing directory', () => {
    expect(hasModuleAnnotations('/nonexistent')).toBe(false);
  });
});
