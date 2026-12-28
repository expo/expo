import { vol } from 'memfs';
import path from 'path';

import { ExpoModuleConfig } from '../../ExpoModuleConfig';
import * as iosInlineModules from '../../inlineModules/iosInlineModules';
import {
  coreSupportsPackagesAsync,
  formatArrayOfReactDelegateHandler,
  generateModulesProviderAsync,
  getSwiftModuleNames,
  resolveExtraBuildDependenciesAsync,
  resolveModuleAsync,
  scanNativeModulesAsync,
} from '../apple/apple';
import * as moduleScanner from '../apple/moduleScanner';
import type { PackageClass, ScannedPackageClasses } from '../apple/moduleScanner';
import { PodfilePropertiesError } from '../apple/podfileProperties';

afterEach(() => {
  vol.reset();
  jest.resetAllMocks();
});

type ScannedClassNames = Record<string, (string | PackageClass)[]>;

/**
 * Scanned classes by package. A class given by name is found in `node_modules/<package>/ios/<name>.swift`.
 */
function scannedClasses(
  modules: ScannedClassNames,
  sharedObjects: ScannedClassNames = {},
  views: ScannedClassNames = {}
): ScannedPackageClasses {
  const withFiles = (classes: ScannedClassNames) =>
    Object.fromEntries(
      Object.entries(classes).map(([packageName, packageClasses]) => [
        packageName,
        packageClasses.map((packageClass) =>
          typeof packageClass === 'string'
            ? {
                name: packageClass,
                file: path.resolve('node_modules', packageName, 'ios', `${packageClass}.swift`),
              }
            : packageClass
        ),
      ])
    );
  return {
    modules: withFiles(modules),
    sharedObjects: withFiles(sharedObjects),
    views: withFiles(views),
  };
}

describe(formatArrayOfReactDelegateHandler, () => {
  it('should output empty array when no one specify `reactDelegateHandlers`', () => {
    const modules = [
      {
        packageName: 'expo-constants',
        packageVersion: '10.0.1',
        pods: [
          {
            podName: 'EXConstants',
            podspecDir: '/path/to/expo/packages/expo-constants/ios',
          },
        ],
        flags: { inhibit_warnings: false },
        modules: [],
        swiftModuleNames: [],
        appDelegateSubscribers: [],
        reactDelegateHandlers: [],
        debugOnly: false,
      },
    ];
    expect(formatArrayOfReactDelegateHandler(modules)).toBe(`[
    ]`);
  });

  it('should output array of `(packageName, handler)` tuple', () => {
    const modules = [
      {
        packageName: 'expo-constants',
        packageVersion: '10.0.1',
        pods: [
          {
            podName: 'EXConstants',
            podspecDir: '/path/to/expo/packages/expo-constants/ios',
          },
        ],
        flags: { inhibit_warnings: false },
        modules: [],
        swiftModuleNames: [],
        appDelegateSubscribers: [],
        reactDelegateHandlers: ['ConstantsReactDelegateHandler', 'ConstantsReactDelegateHandler2'],
        debugOnly: false,
      },
      {
        packageName: 'expo-device',
        packageVersion: '4.0.1',
        pods: [
          {
            podName: 'EXDevice',
            podspecDir: '/path/to/expo/packages/expo-device/ios',
          },
        ],
        flags: { inhibit_warnings: false },
        modules: [],
        swiftModuleNames: [],
        appDelegateSubscribers: [],
        reactDelegateHandlers: ['DeviceReactDelegateHandler'],
        debugOnly: false,
      },
    ];
    expect(formatArrayOfReactDelegateHandler(modules)).toBe(`[
      (packageName: "expo-constants", handler: ConstantsReactDelegateHandler.self),
      (packageName: "expo-constants", handler: ConstantsReactDelegateHandler2.self),
      (packageName: "expo-device", handler: DeviceReactDelegateHandler.self)
    ]`);
  });
});

describe(getSwiftModuleNames, () => {
  it('should use value from module config when it exists', () => {
    const pods = [{ podName: 'expotest', podspecDir: '/path/to/pod' }];
    expect(getSwiftModuleNames(pods, ['EXTest'])).toEqual(['EXTest']);
    expect(getSwiftModuleNames(pods, undefined)).toEqual(['expotest']);
  });

  it('should replace non-alphanumeric values with _', () => {
    const pods = [{ podName: 'expo-test.2', podspecDir: '/path/to/pod' }];
    expect(getSwiftModuleNames(pods, undefined)).toEqual(['expo_test_2']);
  });

  it('uses the Swift module name given for a pod', () => {
    const pods = [
      { podName: 'ProviderPod', podspecDir: '/path/to/provider' },
      { podName: 'expo-other', podspecDir: '/path/to/other' },
    ];
    expect(getSwiftModuleNames(pods, undefined, new Map([['ProviderPod', 'PublicKit']]))).toEqual([
      'PublicKit',
      'expo_other',
    ]);
  });

  it.each([
    ['Public-Kit', 'Public_Kit'],
    ['Kit.v2', 'Kit_v2'],
    ['3DKit', '_DKit'],
    ['42', '_2'],
    ['Café', 'Café'],
  ])(
    'turns the name %p given for a pod into the Swift module %p, as SwiftPM does',
    (given, swift) => {
      const pods = [{ podName: 'ProviderPod', podspecDir: '/path/to/pod' }];
      expect(getSwiftModuleNames(pods, undefined, new Map([['ProviderPod', given]]))).toEqual([
        swift,
      ]);
    }
  );

  it('prefers the Swift module name given for a pod over the module config', () => {
    const pods = [{ podName: 'ProviderPod', podspecDir: '/path/to/pod' }];
    const swiftModuleNamesByPod = new Map([['ProviderPod', 'PublicKit']]);
    expect(getSwiftModuleNames(pods, ['ProviderKit'], swiftModuleNamesByPod)).toEqual([
      'PublicKit',
    ]);
    expect(getSwiftModuleNames(pods, ['ProviderKit'], new Map([['OtherPod', 'Other']]))).toEqual([
      'ProviderKit',
    ]);
  });
});

describe(scanNativeModulesAsync, () => {
  const searchResults = {
    'expo-modules-core': {
      name: 'expo-modules-core',
      path: '/nonexistent/node_modules/expo-modules-core',
      version: '3.0.0',
    },
  };

  it('scans modules on a non-macOS host', async () => {
    vol.fromJSON({
      '/app/node_modules/expo-clipboard/ios/ClipboardModule.swift': '',
    });
    const scanPackages = jest.fn(async () => ({
      schemaVersion: 2,
      modules: [
        {
          name: 'ClipboardModule',
          jsName: 'Clipboard',
          accessLevel: 'public' as const,
          file: '/app/node_modules/expo-clipboard/ios/ClipboardModule.swift',
          platforms: ['iOS'],
        },
      ],
      warnings: [],
      stats: { filesScanned: 1, filesParsed: 1, durationMs: 1 },
    }));
    jest.spyOn(moduleScanner, 'loadModulesScanner').mockReturnValue({ scanPackages });

    const results = {
      ...searchResults,
      'expo-clipboard': {
        name: 'expo-clipboard',
        path: '/app/node_modules/expo-clipboard',
        version: '1.0.0',
      },
    };
    // `process.platform` is a read-only accessor, so `jest.replaceProperty` can't restore it.
    const descriptor = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { value: 'linux', configurable: true });
    try {
      const scanned = await scanNativeModulesAsync(results, 'ios');
      expect(scanned?.modules['expo-clipboard']?.map((m) => m.name)).toEqual(['ClipboardModule']);
    } finally {
      Object.defineProperty(process, 'platform', descriptor);
    }
  });

  it('returns null when expo-modules-core is not among the packages', async () => {
    expect(await scanNativeModulesAsync({}, 'ios')).toBeNull();
  });

  it('returns null when the macros plugin cannot be resolved', async () => {
    // The plugin is resolved from the expo-modules-core path, which doesn't exist here.
    expect(await scanNativeModulesAsync(searchResults, 'ios')).toBeNull();
  });
});

describe(resolveModuleAsync, () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it('should resolve podspec in ios/ folder', async () => {
    const name = 'react-native-third-party';
    const podName = 'RNThirdParty';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ [`ios/${podName}.podspec`]: '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({ platforms: ['ios'] }),
      },
      {}
    );

    expect(result).toEqual({
      packageName: 'react-native-third-party',
      pods: [
        {
          podName: 'RNThirdParty',
          podspecDir: 'node_modules/react-native-third-party/ios',
        },
      ],
      swiftModuleNames: ['RNThirdParty'],
      flags: undefined,
      modules: [],
      appDelegateSubscribers: [],
      reactDelegateHandlers: [],
      debugOnly: false,
    });
  });

  it('should export local modules in the local package', async () => {
    const name = 'local-module';
    const pkgDir = path.join('modules', name);

    vol.fromJSON({ [`ios/LocalModule.podspec`]: '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name,
        path: pkgDir,
        version: '',
        config: new ExpoModuleConfig({ platforms: ['ios'] }),
        isLocal: true,
      },
      {}
    );

    expect(result).toMatchObject({ packageName: 'local-module', exportedPackageName: '$local' });
  });

  it('uses scanned modules when the config declares none', async () => {
    const name = 'expo-clipboard';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ [`ios/ExpoClipboard.podspec`]: '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({ platforms: ['apple'] }),
      },
      {
        scannedModules: scannedClasses({
          [name]: ['ClipboardPasteButtonModule', 'ClipboardModule'],
        }),
      }
    );

    expect(result?.modules).toEqual([
      { name: null, class: 'ExpoClipboard::ClipboardModule' },
      { name: null, class: 'ExpoClipboard::ClipboardPasteButtonModule' },
    ]);
    expect(result?.expoModules).toEqual(result?.modules);
  });

  it('lists the scanned shared objects and views of the package', async () => {
    const name = 'expo-audio';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ [`ios/ExpoAudio.podspec`]: '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({ platforms: ['apple'] }),
      },
      {
        scannedModules: scannedClasses(
          { [name]: ['AudioModule'] },
          { [name]: ['AudioPlayer'], 'expo-video': ['VideoPlayer'] },
          { [name]: ['AudioWaveformView'] }
        ),
      }
    );

    expect(result?.expoSharedObjects).toEqual(['ExpoAudio::AudioPlayer']);
    expect(result?.expoViews).toEqual(['ExpoAudio::AudioWaveformView']);
  });

  it('leaves the classes unqualified when several pods are in the directory of their files', async () => {
    const name = 'expo-audio';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ [`ios/ExpoAudio.podspec`]: '', [`ios/ExpoAudioExtras.podspec`]: '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({ platforms: ['apple'] }),
      },
      {
        scannedModules: scannedClasses(
          {},
          { [name]: ['AudioPlayer'] },
          { [name]: ['AudioWaveformView'] }
        ),
      }
    );

    expect(result?.expoSharedObjects).toEqual(['AudioPlayer']);
    expect(result?.expoViews).toEqual(['AudioWaveformView']);
  });

  it('qualifies the scanned classes with the Swift module of the pod in the closest directory', async () => {
    const name = 'expo-calendar';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ 'ios/ExpoCalendar.podspec': '', 'next/ExpoCalendarNext.podspec': '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({
          platforms: ['apple'],
          apple: { appDelegateSubscribers: ['CalendarAppDelegateSubscriber'] },
        }),
      },
      {
        scannedModules: scannedClasses(
          {
            [name]: [
              { name: 'CalendarModule', file: path.resolve(pkgDir, 'ios/CalendarModule.swift') },
              {
                name: 'CalendarNextModule',
                file: path.resolve(pkgDir, 'next/CalendarNextModule.swift'),
              },
            ],
          },
          {
            [name]: [
              {
                name: 'ExpoCalendarEvent',
                file: path.resolve(pkgDir, 'next/ExpoCalendarEvent.swift'),
              },
            ],
          }
        ),
      }
    );

    expect(result?.modules).toEqual([
      { name: null, class: 'ExpoCalendar::CalendarModule' },
      { name: null, class: 'ExpoCalendarNext::CalendarNextModule' },
    ]);
    expect(result?.expoSharedObjects).toEqual(['ExpoCalendarNext::ExpoCalendarEvent']);
    // There's no file to find the pod of a class that only the config declares.
    expect(result?.appDelegateSubscribers).toEqual(['CalendarAppDelegateSubscriber']);
  });

  it('leaves the classes unqualified when the config names several Swift modules', async () => {
    const name = 'expo-calendar';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ 'ios/ExpoCalendar.podspec': '', 'next/ExpoCalendarNext.podspec': '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({
          platforms: ['apple'],
          apple: { swiftModuleName: ['Calendar', 'CalendarNext'] },
        }),
      },
      {
        scannedModules: scannedClasses({
          [name]: [
            {
              name: 'CalendarNextModule',
              file: path.resolve(pkgDir, 'next/CalendarNextModule.swift'),
            },
          ],
        }),
      }
    );

    expect(result?.modules).toEqual([{ name: null, class: 'CalendarNextModule' }]);
  });

  it('qualifies the scanned classes when the Swift module names given for the pods override the config', async () => {
    const name = 'expo-calendar';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ 'ios/ExpoCalendar.podspec': '', 'next/ExpoCalendarNext.podspec': '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({
          platforms: ['apple'],
          apple: { swiftModuleName: ['Calendar', 'CalendarNext'] },
        }),
      },
      {
        scannedModules: scannedClasses({
          [name]: [
            {
              name: 'CalendarNextModule',
              file: path.resolve(pkgDir, 'next/CalendarNextModule.swift'),
            },
          ],
        }),
        swiftModuleNamesByPod: new Map([['ExpoCalendarNext', 'CalendarNextKit']]),
      }
    );

    expect(result?.modules).toEqual([{ name: null, class: 'CalendarNextKit::CalendarNextModule' }]);
  });

  it('finds the pod of a scanned class when the package path is a symlink', async () => {
    const name = 'expo-calendar';
    const realDir = path.resolve('store', name);
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ 'ios/ExpoCalendar.podspec': '', 'next/ExpoCalendarNext.podspec': '' }, realDir);
    vol.mkdirSync('node_modules', { recursive: true });
    vol.symlinkSync(realDir, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({ platforms: ['apple'] }),
      },
      {
        scannedModules: scannedClasses({
          // The scanner reports real paths.
          [name]: [
            {
              name: 'CalendarNextModule',
              file: path.join(realDir, 'next/CalendarNextModule.swift'),
            },
          ],
        }),
      }
    );

    expect(result?.modules).toEqual([
      { name: null, class: 'ExpoCalendarNext::CalendarNextModule' },
    ]);
  });

  it('finds the pod of a scanned class when the scanner reports the path through a symlink', async () => {
    // On macOS `/tmp` is a symlink into `/private`, and the scanner reports paths without the
    // `/private` prefix. The grouped classes carry real paths, so the pod is still found.
    const name = 'expo-calendar';
    const pkgDir = `/private/tmp/app/node_modules/${name}`;

    vol.fromJSON(
      {
        'ios/ExpoCalendar.podspec': '',
        'next/ExpoCalendarNext.podspec': '',
        'next/CalendarNextModule.swift': '',
      },
      pkgDir
    );
    vol.symlinkSync('/private/tmp', '/tmp');

    const scannedModules = moduleScanner.groupScannedModules(
      {
        schemaVersion: 2,
        modules: [
          {
            name: 'CalendarNextModule',
            jsName: 'ExpoCalendarNext',
            accessLevel: 'public',
            file: `/tmp/app/node_modules/${name}/next/CalendarNextModule.swift`,
            platforms: ['iOS', 'macOS', 'tvOS'],
          },
        ],
        warnings: [],
        stats: { filesScanned: 0, filesParsed: 0, durationMs: 0 },
      },
      { [name]: pkgDir },
      'ios'
    );

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({ platforms: ['apple'] }),
      },
      { scannedModules: { modules: scannedModules, sharedObjects: {}, views: {} } }
    );

    expect(result?.modules).toEqual([
      { name: null, class: 'ExpoCalendarNext::CalendarNextModule' },
    ]);
  });

  it('qualifies the config classes of a package with one Swift module', async () => {
    const name = 'expo-screen-orientation';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ 'ios/ExpoScreenOrientation.podspec': '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({
          platforms: ['apple'],
          apple: {
            modules: ['ScreenOrientationModule', 'ExpoScreenOrientation.QualifiedModule'],
            appDelegateSubscribers: ['ScreenOrientationAppDelegate'],
            reactDelegateHandlers: ['ScreenOrientationReactDelegateHandler'],
          },
        }),
      },
      {}
    );

    expect(result?.modules).toEqual([
      { name: null, class: 'ExpoScreenOrientation::ScreenOrientationModule' },
      { name: null, class: 'ExpoScreenOrientation.QualifiedModule' },
    ]);
    expect(result?.appDelegateSubscribers).toEqual([
      'ExpoScreenOrientation::ScreenOrientationAppDelegate',
    ]);
    expect(result?.reactDelegateHandlers).toEqual([
      'ExpoScreenOrientation::ScreenOrientationReactDelegateHandler',
    ]);
  });

  it('orders scanned modules by code unit, independent of the host locale', async () => {
    const name = 'expo-clipboard';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ [`ios/ExpoClipboard.podspec`]: '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({ platforms: ['apple'] }),
      },
      {
        scannedModules: scannedClasses({
          [name]: ['bModule', 'aModule', 'BModule'],
        }),
      }
    );

    expect(result?.modules?.map((module) => module.class)).toEqual([
      'ExpoClipboard::BModule',
      'ExpoClipboard::aModule',
      'ExpoClipboard::bModule',
    ]);
  });

  it('ignores scanned modules when the config declares an empty list, as an opt-out', async () => {
    const name = 'expo-clipboard';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ [`ios/ExpoClipboard.podspec`]: '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({ platforms: ['apple'], apple: { modules: [] } }),
      },
      {
        scannedModules: scannedClasses({
          [name]: ['ClipboardModule'],
        }),
      }
    );

    expect(result?.modules).toEqual([]);
    expect(result?.expoModules).toBeUndefined();
  });

  it('ignores scanned modules when the config declares any, as an explicit override', async () => {
    const name = 'expo-clipboard';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ [`ios/ExpoClipboard.podspec`]: '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({
          platforms: ['apple'],
          apple: { modules: ['ClipboardModule'] },
        }),
      },
      {
        scannedModules: scannedClasses({
          [name]: ['ClipboardModule', 'ClipboardPasteButtonModule'],
        }),
      }
    );

    expect(result?.modules).toEqual([{ name: null, class: 'ExpoClipboard::ClipboardModule' }]);
    expect(result?.expoModules).toEqual([{ name: null, class: 'ExpoClipboard::ClipboardModule' }]);
  });

  it('marks only the declared modules that the scan found as declared with the macro', async () => {
    const name = 'expo-clipboard';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ [`ios/ExpoClipboard.podspec`]: '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({
          platforms: ['apple'],
          apple: { modules: ['LegacyClipboardModule', 'ClipboardModule'] },
        }),
      },
      {
        scannedModules: scannedClasses({
          [name]: ['ClipboardModule'],
        }),
      }
    );

    expect(result?.modules).toEqual([
      { name: null, class: 'ExpoClipboard::LegacyClipboardModule' },
      { name: null, class: 'ExpoClipboard::ClipboardModule' },
    ]);
    expect(result?.expoModules).toEqual([{ name: null, class: 'ExpoClipboard::ClipboardModule' }]);
  });

  it('matches a declared class qualified with the Swift module of the package', async () => {
    const name = 'expo-clipboard';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ [`ios/ExpoClipboard.podspec`]: '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({
          platforms: ['apple'],
          apple: { modules: ['ExpoClipboard.ClipboardModule', 'OtherModule.PasteModule'] },
        }),
      },
      {
        scannedModules: scannedClasses({
          [name]: ['ClipboardModule', 'PasteModule'],
        }),
      }
    );

    expect(result?.expoModules).toEqual([{ name: null, class: 'ExpoClipboard.ClipboardModule' }]);
  });

  it('qualifies and matches the classes with the Swift module name given for the pod', async () => {
    const name = 'expo-provider';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ 'ios/ProviderPod.podspec': '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({
          platforms: ['apple'],
          apple: {
            swiftModuleName: 'ProviderKit',
            modules: ['PublicKit::ProviderModule', 'ProviderSettingsModule'],
          },
        }),
      },
      {
        scannedModules: scannedClasses({ [name]: ['ProviderModule', 'ProviderSettingsModule'] }),
        swiftModuleNamesByPod: new Map([['ProviderPod', 'PublicKit']]),
      }
    );

    expect(result?.swiftModuleNames).toEqual(['PublicKit']);
    expect(result?.expoModules).toEqual([
      { name: null, class: 'PublicKit::ProviderModule' },
      { name: null, class: 'PublicKit::ProviderSettingsModule' },
    ]);
  });

  it('should contain coreFeature field', async () => {
    const name = 'react-native-third-party';
    const podName = 'RNThirdParty';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON({ [`ios/${podName}.podspec`]: '' }, pkgDir);

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({ platforms: ['ios'], coreFeatures: ['swiftui'] }),
      },
      {}
    );
    expect(result).toEqual({
      packageName: 'react-native-third-party',
      pods: [
        {
          podName: 'RNThirdParty',
          podspecDir: 'node_modules/react-native-third-party/ios',
        },
      ],
      swiftModuleNames: ['RNThirdParty'],
      flags: undefined,
      modules: [],
      appDelegateSubscribers: [],
      reactDelegateHandlers: [],
      debugOnly: false,
      coreFeatures: ['swiftui'],
    });
  });

  it('should resolve multiple podspecs', async () => {
    const name = 'react-native-third-party';
    const podName = 'RNThirdParty';
    const podName2 = 'RNThirdParty2';
    const pkgDir = path.join('node_modules', name);

    vol.fromJSON(
      {
        [`ios/${podName}.podspec`]: '',
        [`pod2/${podName2}.podspec`]: '',
      },
      pkgDir
    );

    const result = await resolveModuleAsync(
      name,
      {
        name: '',
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({ platforms: ['ios'] }),
      },
      {}
    );
    expect(result).toEqual({
      packageName: 'react-native-third-party',
      pods: [
        {
          podName: 'RNThirdParty',
          podspecDir: 'node_modules/react-native-third-party/ios',
        },
        {
          podName: 'RNThirdParty2',
          podspecDir: 'node_modules/react-native-third-party/pod2',
        },
      ],
      swiftModuleNames: ['RNThirdParty', 'RNThirdParty2'],
      flags: undefined,
      modules: [],
      appDelegateSubscribers: [],
      reactDelegateHandlers: [],
      debugOnly: false,
    });
  });
});

describe(resolveExtraBuildDependenciesAsync, () => {
  it('should resolve extra build dependencies from Podfile.properties.json', async () => {
    vol.fromJSON(
      { 'Podfile.properties.json': `{"apple.extraPods": "[{\\"name\\":\\"test\\"}]"}` },
      '/app/ios'
    );

    const extraBuildDeps = await resolveExtraBuildDependenciesAsync('/app/ios');
    expect(extraBuildDeps).toEqual([{ name: 'test' }]);
  });

  it('should return null for invalid JSON', async () => {
    vol.fromJSON({ 'Podfile.properties.json': `{"apple.extraPods": [{ name }]}` }, '/app/ios');

    const extraBuildDeps = await resolveExtraBuildDependenciesAsync('/app/ios');
    expect(extraBuildDeps).toBe(null);
  });

  it('should return null if it does not contain any known properties', async () => {
    vol.fromJSON({ 'Podfile.properties.json': '' }, '/app/ios');

    const extraBuildDeps = await resolveExtraBuildDependenciesAsync('/app/ios');
    expect(extraBuildDeps).toBe(null);
  });

  it('should return null if Podfile.properties.json not found', async () => {
    const extraBuildDeps = await resolveExtraBuildDependenciesAsync('/app/macos');
    expect(extraBuildDeps).toBe(null);
  });

  it('rejects in strict mode when apple.extraPods is not valid JSON', async () => {
    vol.fromJSON({ 'Podfile.properties.json': `{"apple.extraPods": "[{ name }]"}` }, '/app/ios');

    await expect(resolveExtraBuildDependenciesAsync('/app/ios', { strict: true })).rejects.toThrow(
      PodfilePropertiesError
    );
  });

  it('rejects in strict mode when Podfile.properties.json is not valid JSON', async () => {
    vol.fromJSON({ 'Podfile.properties.json': `{"apple.extraPods": [{ name }]}` }, '/app/ios');

    await expect(resolveExtraBuildDependenciesAsync('/app/ios', { strict: true })).rejects.toThrow(
      PodfilePropertiesError
    );
  });
});

const corePath = '/app/node_modules/expo-modules-core';
const coreExpoPackagePath = path.join(corePath, 'ios/Core/ExpoPackage.swift');

describe(coreSupportsPackagesAsync, () => {
  it('supports a core with ExpoPackage.swift', async () => {
    vol.fromJSON({ [coreExpoPackagePath]: '' });
    expect(await coreSupportsPackagesAsync(corePath)).toBe(true);
  });

  it('supports a core with ExpoPackage.swift in the per-target folder layout', async () => {
    vol.fromJSON({ [path.join(corePath, 'ios/ExpoModulesCore/Core/ExpoPackage.swift')]: '' });
    expect(await coreSupportsPackagesAsync(corePath)).toBe(true);
  });

  it('does not support a missing core or a core without ExpoPackage.swift', async () => {
    vol.fromJSON({ [path.join(corePath, 'ios/Core/ModulesProvider.swift')]: '' });
    expect(await coreSupportsPackagesAsync(undefined)).toBe(false);
    expect(await coreSupportsPackagesAsync(null)).toBe(false);
    expect(await coreSupportsPackagesAsync(corePath)).toBe(false);
  });
});

describe(generateModulesProviderAsync, () => {
  const targetPath = '/app/ios/Pods/ExpoModulesProvider.swift';
  const params = {
    watchedDirectories: [],
    inlineModulesTargets: { targets: [] },
    targetPath,
    appRoot: '/app',
    corePath,
  };

  beforeEach(() => {
    vol.fromJSON({ [coreExpoPackagePath]: '' });
  });

  function descriptor(packageName: string, moduleClass: string, exportedPackageName?: string) {
    return {
      packageName,
      ...(exportedPackageName ? { exportedPackageName } : {}),
      pods: [],
      flags: undefined,
      swiftModuleNames: [],
      modules: [{ name: null, class: moduleClass }],
      expoModules: [{ name: null, class: moduleClass }],
      appDelegateSubscribers: [],
      reactDelegateHandlers: [],
      debugOnly: false,
    };
  }

  function readProvider() {
    const content = vol.readFileSync(targetPath, 'utf8') as string;
    const hasPackages = content.includes('override var packages');
    return {
      content,
      packages: hasPackages
        ? content.slice(
            content.indexOf('override var packages'),
            content.indexOf('getModuleClasses()')
          )
        : null,
      moduleClasses: content.slice(
        content.indexOf('getModuleClasses()'),
        content.indexOf('getAppDelegateSubscribers()')
      ),
      appDelegateSubscribers: content.slice(
        content.indexOf('getAppDelegateSubscribers()'),
        content.indexOf('getReactDelegateHandlers()')
      ),
      reactDelegateHandlers: content.slice(
        content.indexOf('getReactDelegateHandlers()'),
        content.indexOf('getAppCodeSignEntitlements()')
      ),
    };
  }

  function packageNames(source: string) {
    return [...source.matchAll(/"([^"]+)": ExpoPackage\(/g)].map((match) => match[1]);
  }

  function withoutClassLookups(source: string) {
    return source.replace(/lookUpDebugOnlyClass\(\[[^\]]*\]/g, '');
  }

  const devTools = {
    ...descriptor('expo-dev-tools', 'DevTools::DevToolsModule'),
    swiftModuleNames: ['DevTools'],
    modules: [{ name: 'Inspector', class: 'DevTools::DevToolsModule' }],
    expoModules: [],
    appDelegateSubscribers: ['DevTools::DevToolsAppDelegateSubscriber'],
    reactDelegateHandlers: ['DevTools.DevToolsReactDelegateHandler'],
    debugOnly: true,
  };
  const camera = {
    ...descriptor('expo-camera', 'ExpoCamera::CameraModule'),
    swiftModuleNames: ['ExpoCamera'],
    appDelegateSubscribers: ['ExpoCamera::CameraAppDelegateSubscriber'],
    reactDelegateHandlers: ['ExpoCamera::CameraReactDelegateHandler'],
  };

  it('lists all modules in getModuleClasses() and the scanned modules also in packages', async () => {
    await generateModulesProviderAsync(
      [
        { ...descriptor('expo-camera', 'CameraModule'), expoModules: undefined },
        descriptor('expo-audio', 'AudioModule'),
      ],
      targetPath,
      null,
      params
    );

    const { packages, moduleClasses } = readProvider();
    expect(moduleClasses).toContain('(module: CameraModule.self, name: nil)');
    expect(moduleClasses).toContain('(module: AudioModule.self, name: nil)');
    expect(packages).toContain('"expo-audio": ExpoPackage(');
    expect(packages).not.toContain('CameraModule');
  });

  it('generates getModuleClasses() the same way with and without packages', async () => {
    const modules = [
      { ...descriptor('expo-camera', 'CameraModule'), expoModules: undefined },
      descriptor('expo-audio', 'AudioModule'),
    ];
    await generateModulesProviderAsync(modules, targetPath, null, params);
    const withPackages = readProvider();
    vol.reset();
    await generateModulesProviderAsync(modules, targetPath, null, params);
    const withoutPackages = readProvider();

    expect(withPackages.packages).not.toBeNull();
    expect(withoutPackages.packages).toBeNull();
    expect(withPackages.moduleClasses).toBe(withoutPackages.moduleClasses);
    expect(
      withPackages.content.replace(/  public override var packages[\s\S]*?\n  }\n\n/, '')
    ).toBe(withoutPackages.content);
  });

  it.each([
    ['a core without ExpoPackage.swift', corePath],
    ['no core', null],
  ])('does not generate packages for %s', async (_, testCorePath) => {
    vol.reset();
    await generateModulesProviderAsync(
      [descriptor('expo-audio', 'AudioModule')],
      targetPath,
      null,
      { ...params, corePath: testCorePath }
    );

    const { content, moduleClasses } = readProvider();
    expect(content).not.toContain('ExpoPackage');
    expect(moduleClasses).toContain('(module: AudioModule.self, name: nil)');
  });

  it('lists the local package first and the other packages sorted', async () => {
    await generateModulesProviderAsync(
      [
        descriptor('expo-camera', 'CameraModule'),
        descriptor('my-local-module', 'MyLocalModule', '$local'),
        descriptor('@expo/ui', 'ExpoUIModule'),
      ],
      targetPath,
      null,
      params
    );

    expect(packageNames(readProvider().packages!)).toEqual(['$local', '@expo/ui', 'expo-camera']);
  });

  it('imports and qualifies a module with the Swift module name given for its pod', async () => {
    const name = 'expo-provider';
    const pkgDir = '/app/node_modules/expo-provider';
    vol.fromJSON({ 'ios/ProviderPod.podspec': '' }, pkgDir);
    const resolved = await resolveModuleAsync(
      name,
      {
        name,
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({ platforms: ['apple'] }),
      },
      {
        scannedModules: scannedClasses({ [name]: ['ProviderModule'] }),
        swiftModuleNamesByPod: new Map([['ProviderPod', 'PublicKit']]),
      }
    );

    await generateModulesProviderAsync([resolved!], targetPath, null, params);

    const { content, moduleClasses } = readProvider();
    expect(content).toContain('import PublicKit\n');
    expect(content).not.toContain('ProviderPod');
    expect(moduleClasses).toContain('(module: PublicKit::ProviderModule.self, name: nil)');
  });

  it('imports and qualifies a module under the Swift module SwiftPM makes of a product name that starts with a digit', async () => {
    const name = 'expo-provider';
    const pkgDir = '/app/node_modules/expo-provider';
    vol.fromJSON({ 'ios/ProviderPod.podspec': '' }, pkgDir);
    const resolved = await resolveModuleAsync(
      name,
      {
        name,
        path: pkgDir,
        version: '0.0.1',
        config: new ExpoModuleConfig({ platforms: ['apple'] }),
      },
      {
        scannedModules: scannedClasses({ [name]: ['ProviderModule'] }),
        swiftModuleNamesByPod: new Map([['ProviderPod', '3DKit']]),
      }
    );

    await generateModulesProviderAsync([resolved!], targetPath, null, params);

    const { content, moduleClasses } = readProvider();
    expect(content).toContain('import _DKit\n');
    expect(content).not.toContain('3DKit');
    expect(moduleClasses).toContain('(module: _DKit::ProviderModule.self, name: nil)');
  });

  it('lists the debug-only packages only in the debug configuration', async () => {
    await generateModulesProviderAsync(
      [
        descriptor('expo-camera', 'CameraModule'),
        { ...descriptor('expo-dev-tools', 'DevToolsModule'), debugOnly: true },
        { ...descriptor('expo-camera-dev', 'CameraDevModule'), debugOnly: true },
      ],
      targetPath,
      null,
      params
    );

    const packages = readProvider().packages!;
    const [debugBlock, releaseBlock] = packages
      .slice(packages.indexOf('#if EXPO_CONFIGURATION_DEBUG'), packages.indexOf('#endif'))
      .split('#else');
    expect(packageNames(debugBlock!)).toEqual(['expo-camera', 'expo-camera-dev', 'expo-dev-tools']);
    expect(packageNames(releaseBlock!)).toEqual(['expo-camera']);
  });

  it('looks up the debug-only classes by name and does not import a debug-only Swift module without package exports', async () => {
    await generateModulesProviderAsync([camera, devTools], targetPath, null, params);

    const { content } = readProvider();
    expect(content).not.toContain('#if');
    expect(content).not.toMatch(/import DevTools/);
    expect(content).toContain('internal import ExpoCamera');
    expect(withoutClassLookups(content)).not.toContain('DevTools');
  });

  it('lists the common entries first, then the debug-only entries found at runtime', async () => {
    await generateModulesProviderAsync([camera, devTools], targetPath, null, params);

    const { moduleClasses, appDelegateSubscribers, reactDelegateHandlers } = readProvider();
    const commonModule = moduleClasses.indexOf(
      '(module: ExpoCamera::CameraModule.self, name: nil)'
    );
    const debugOnlyModule = moduleClasses.indexOf(
      'lookUpDebugOnlyClass(["DevTools.DevToolsModule"], as: AnyModule.Type.self)'
    );
    expect(commonModule).not.toBe(-1);
    expect(debugOnlyModule).toBeGreaterThan(commonModule);
    expect(moduleClasses.slice(debugOnlyModule)).toContain('name: "Inspector"');

    const commonSubscriber = appDelegateSubscribers.indexOf(
      'ExpoCamera::CameraAppDelegateSubscriber.self'
    );
    const debugOnlySubscriber = appDelegateSubscribers.indexOf(
      'lookUpDebugOnlyClass(["DevTools.DevToolsAppDelegateSubscriber"], as: ExpoAppDelegateSubscriber.Type.self)'
    );
    expect(commonSubscriber).not.toBe(-1);
    expect(debugOnlySubscriber).toBeGreaterThan(commonSubscriber);

    const commonHandler = reactDelegateHandlers.indexOf(
      '(packageName: "expo-camera", handler: ExpoCamera::CameraReactDelegateHandler.self)'
    );
    const debugOnlyHandler = reactDelegateHandlers.indexOf(
      'lookUpDebugOnlyClass(["DevTools.DevToolsReactDelegateHandler"], as: ExpoReactDelegateHandler.Type.self)'
    );
    expect(commonHandler).not.toBe(-1);
    expect(debugOnlyHandler).toBeGreaterThan(commonHandler);
    expect(reactDelegateHandlers.slice(debugOnlyHandler)).toContain(
      'packageName: "expo-dev-tools"'
    );
  });

  it('declares the lookup helper once, only when the provider looks up a debug-only class', async () => {
    await generateModulesProviderAsync([camera], targetPath, null, params);
    expect(readProvider().content).not.toContain('lookUpDebugOnlyClass');

    vol.reset();
    vol.fromJSON({ [coreExpoPackagePath]: '' });
    await generateModulesProviderAsync([camera, devTools], targetPath, null, params);
    const { content } = readProvider();
    expect(content.match(/func lookUpDebugOnlyClass/g)).toHaveLength(1);
    expect(content).toContain(
      'private func lookUpDebugOnlyClass<T>(_ names: [String], as type: T.Type) -> T? {'
    );
    expect(content).toContain(
      'if let foundClass: AnyClass = NSClassFromString(name), let found = foundClass as? T {'
    );
  });

  it('looks up an unqualified debug-only class in each Swift module of the package', async () => {
    await generateModulesProviderAsync(
      [
        {
          ...descriptor('expo-dev-tools', 'DevToolsModule'),
          swiftModuleNames: ['', 'DevToolsCore', 'DevTools'],
          debugOnly: true,
        },
      ],
      targetPath,
      null,
      params
    );

    expect(readProvider().moduleClasses).toContain(
      'lookUpDebugOnlyClass(["DevToolsCore.DevToolsModule", "DevTools.DevToolsModule"], as: AnyModule.Type.self)'
    );
  });

  it.each([
    ['generates packages', true],
    ['does not generate packages', false],
  ])(
    'imports a debug-only Swift module with package exports only when the provider %s',
    async (_, withPackages) => {
      if (!withPackages) {
        vol.reset();
      }
      await generateModulesProviderAsync(
        [
          {
            ...descriptor('expo-dev-tools', 'DevToolsModule'),
            swiftModuleNames: ['DevTools'],
            debugOnly: true,
          },
        ],
        targetPath,
        null,
        params
      );

      const import_ = '#if EXPO_CONFIGURATION_DEBUG\ninternal import DevTools\n#endif';
      if (withPackages) {
        expect(readProvider().content).toContain(import_);
      } else {
        expect(readProvider().content).not.toContain('import DevTools');
      }
    }
  );

  it('merges the inline modules declared with the macro into the local package', async () => {
    jest.spyOn(iosInlineModules, 'getIosInlineModulesClassNames').mockResolvedValue({
      modules: [
        { class: 'InlineDslModule', name: null },
        { class: 'InlineExpoModule', name: null },
      ],
      expoModules: [{ class: 'InlineExpoModule', name: null }],
      expoSharedObjects: ['InlineCounter'],
      expoViews: ['InlineBadge'],
    });
    await generateModulesProviderAsync(
      [descriptor('my-local-module', 'MyLocalModule', '$local')],
      targetPath,
      null,
      {
        ...params,
        watchedDirectories: ['app'],
        inlineModulesTargets: { targets: ['App'] },
        targetName: 'App',
      }
    );

    const { packages, moduleClasses } = readProvider();
    expect(packageNames(packages!)).toEqual(['$local']);
    expect(packages).toContain(
      [
        'modules: [MyLocalModule.self, InlineExpoModule.self],',
        '        sharedObjects: [InlineCounter.self],',
        '        views: [InlineBadge.self]',
      ].join('\n')
    );
    expect(moduleClasses).toContain('(module: InlineDslModule.self, name: nil)');
    expect(moduleClasses).toContain('(module: InlineExpoModule.self, name: nil)');
  });
  it('lists the shared objects and views of the packages', async () => {
    await generateModulesProviderAsync(
      [
        {
          ...descriptor('expo-audio', 'AudioModule'),
          expoSharedObjects: ['AudioPlayer', 'AudioRecorder'],
          expoViews: ['AudioWaveformView'],
        },
      ],
      targetPath,
      null,
      params
    );

    expect(readProvider().packages).toContain(
      [
        '"expo-audio": ExpoPackage(',
        '        modules: [AudioModule.self],',
        '        sharedObjects: [AudioPlayer.self, AudioRecorder.self],',
        '        views: [AudioWaveformView.self]',
        '      )',
      ].join('\n')
    );
  });

  it('lists a package that has only shared objects', async () => {
    await generateModulesProviderAsync(
      [
        {
          ...descriptor('expo-player', 'PlayerModule'),
          modules: [],
          expoModules: undefined,
          expoSharedObjects: ['Player'],
        },
      ],
      targetPath,
      null,
      params
    );

    const { packages, moduleClasses } = readProvider();
    expect(packages).toContain(
      '"expo-player": ExpoPackage(\n        sharedObjects: [Player.self]\n      )'
    );
    expect(moduleClasses).not.toContain('Player');
  });

  it('merges the shared objects of the debug-only packages in the debug configuration', async () => {
    await generateModulesProviderAsync(
      [
        { ...descriptor('expo-camera', 'CameraModule'), expoSharedObjects: ['CameraSession'] },
        {
          ...descriptor('expo-camera', 'CameraDevModule'),
          expoSharedObjects: ['CameraDevSession'],
          debugOnly: true,
        },
      ],
      targetPath,
      null,
      params
    );

    const packages = readProvider().packages!;
    const [debugBlock, releaseBlock] = packages
      .slice(packages.indexOf('#if EXPO_CONFIGURATION_DEBUG'), packages.indexOf('#endif'))
      .split('#else');
    expect(debugBlock).toContain('sharedObjects: [CameraSession.self, CameraDevSession.self]');
    expect(releaseBlock).toContain('sharedObjects: [CameraSession.self]');
    expect(releaseBlock).not.toContain('CameraDevSession');
  });
});
