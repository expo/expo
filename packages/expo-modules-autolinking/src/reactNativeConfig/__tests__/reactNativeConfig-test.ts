import { vol } from 'memfs';

import type { AutolinkingOptions } from '../../commands/autolinkingOptions';
import { DependencyResolutionSource } from '../../dependencies/types';
import { createMemoizer, _verifyMemoizerFreed } from '../../memoize';
import type { findGradleAndManifestAsync, parsePackageNameAsync } from '../androidResolver';
import { loadConfigAsync } from '../config';
import { resolveDependencyConfigImplIosAsync } from '../iosResolver';
import {
  createReactNativeConfigAsync,
  resolveAppProjectConfigAsync,
  resolveReactNativeModule,
} from '../reactNativeConfig';
import type {
  RNConfigReactNativeLibraryConfig,
  RNConfigReactNativeProjectConfig,
} from '../reactNativeConfig.types';

jest.mock('fs/promises');
jest.mock('resolve-from');
jest.mock('../../platforms/android');
jest.mock('../iosResolver');
jest.mock('../config');

beforeEach(() => {
  jest.resetAllMocks();
});

const BASE_AUTOLINKING_OPTIONS: AutolinkingOptions = {
  legacy_shallowReactNativeLinking: false,
  searchPaths: [],
  nativeModulesDir: null,
  exclude: [],
  include: [],
};

const itWithMemoize = (name: string, fn: () => Promise<void>) => {
  return it(name, async () => {
    await createMemoizer().withMemoizer(fn);
    expect(_verifyMemoizerFreed()).toBe(true);
  });
};

describe(createReactNativeConfigAsync, () => {
  const mockPlatformResolverIos = resolveDependencyConfigImplIosAsync as jest.MockedFunction<
    typeof resolveDependencyConfigImplIosAsync
  >;

  afterEach(() => {
    vol.reset();
  });

  itWithMemoize('should return config', async () => {
    const packageJson = {
      name: 'test',
      version: '1.0.0',
      dependencies: {
        'react-native': '0.0.1',
        'react-native-test': '~0.0.2',
      },
      devDependencies: {
        '@react-native/subtest': '^2.0.0',
      },
    };

    vol.fromJSON({
      '/app/package.json': JSON.stringify(packageJson),
      '/app/node_modules/react-native/package.json': '',
      '/app/node_modules/react-native-test/package.json': '',
      '/app/node_modules/@react-native/subtest/package.json': '',
    });
    mockPlatformResolverIos.mockImplementationOnce(
      async ({ path: packageRoot }, _reactNativeConfig) => {
        if (packageRoot.endsWith('react-native-test')) {
          return {
            podspecPath: '/app/node_modules/react-native-test/RNTest.podspec',
            version: '1.0.0',
            configurations: [],
            scriptPhases: [],
          };
        }
        return null;
      }
    );
    const result = await createReactNativeConfigAsync({
      appRoot: '/app',
      sourceDir: undefined,
      autolinkingOptions: {
        ...BASE_AUTOLINKING_OPTIONS,
        platform: 'ios',
        searchPaths: ['/app/node_modules'],
      },
    });
    expect(result).toMatchInlineSnapshot(`
      {
        "dependencies": {
          "react-native": {
            "name": "react-native",
            "platforms": {
              "ios": {
                "configurations": [],
                "podspecPath": "",
                "scriptPhases": [],
                "version": "",
              },
            },
            "root": "/app/node_modules/react-native",
          },
          "react-native-test": {
            "name": "react-native-test",
            "platforms": {
              "ios": {
                "configurations": [],
                "podspecPath": "/app/node_modules/react-native-test/RNTest.podspec",
                "scriptPhases": [],
                "version": "1.0.0",
              },
            },
            "root": "/app/node_modules/react-native-test",
          },
        },
        "project": {
          "ios": {
            "sourceDir": "/app/ios",
          },
        },
        "reactNativePath": "/app/node_modules/react-native",
        "root": "/app",
      }
    `);
  });

  itWithMemoize('should return dependencies sorted by name', async () => {
    const packageJson = {
      name: 'test',
      version: '1.0.0',
      dependencies: {
        'react-native-z': '~0.0.1',
        'react-native': '0.0.1',
        'react-native-a': '~0.0.2',
      },
    };

    vol.fromJSON({
      '/app/package.json': JSON.stringify(packageJson),
      '/app/node_modules/react-native/package.json': '',
      '/app/node_modules/react-native-z/package.json': '',
      '/app/node_modules/react-native-a/package.json': '',
    });
    mockPlatformResolverIos.mockImplementation(async ({ path: packageRoot }) => ({
      podspecPath: `${packageRoot}/Test.podspec`,
      version: '1.0.0',
      configurations: [],
      scriptPhases: [],
    }));

    const result = await createReactNativeConfigAsync({
      appRoot: '/app',
      sourceDir: undefined,
      autolinkingOptions: {
        ...BASE_AUTOLINKING_OPTIONS,
        platform: 'ios',
      },
    });

    expect(Object.keys(result.dependencies)).toEqual([
      'react-native',
      'react-native-a',
      'react-native-z',
    ]);
  });

  itWithMemoize('should return config with local dependencies', async () => {
    const packageJson = {
      name: 'test',
      version: '1.0.0',
      dependencies: {
        'react-native': '0.0.1',
      },
    };
    const projectConfig: RNConfigReactNativeProjectConfig = {
      dependencies: {
        'react-native-test': {
          root: '/app/modules/react-native-test',
        },
      },
    };
    const mockLoadReactNativeConfigAsync = loadConfigAsync as jest.MockedFunction<
      typeof loadConfigAsync
    >;
    mockLoadReactNativeConfigAsync.mockResolvedValueOnce(projectConfig);

    vol.fromJSON({
      '/app/package.json': JSON.stringify(packageJson),
      '/app/modules/react-native-test/package.json': '',
      '/app/node_modules/react-native/package.json': '',
    });
    mockPlatformResolverIos.mockImplementationOnce(
      async ({ path: packageRoot }, _reactNativeConfig) => {
        if (packageRoot.endsWith('react-native-test')) {
          return {
            podspecPath: '/app/modules/react-native-test/RNTest.podspec',
            version: '1.0.0',
            configurations: [],
            scriptPhases: [],
          };
        }
        return null;
      }
    );
    const result = await createReactNativeConfigAsync({
      appRoot: '/app',
      sourceDir: undefined,
      autolinkingOptions: {
        ...BASE_AUTOLINKING_OPTIONS,
        platform: 'ios',
        searchPaths: ['/app/node_modules'],
      },
    });
    expect(result.dependencies['react-native-test']).toBeDefined();
    expect(result.dependencies['react-native-test']!.root).toBe('/app/modules/react-native-test');
  });

  itWithMemoize('should return config if local dependencies are not specified', async () => {
    const packageJson = {
      name: 'test',
      version: '1.0.0',
      dependencies: {
        'react-native': '0.0.1',
      },
    };
    const projectConfig: RNConfigReactNativeProjectConfig = {};
    const mockLoadReactNativeConfigAsync = loadConfigAsync as jest.MockedFunction<
      typeof loadConfigAsync
    >;
    mockLoadReactNativeConfigAsync.mockResolvedValueOnce(projectConfig);

    vol.fromJSON({
      '/app/package.json': JSON.stringify(packageJson),
      '/app/node_modules/react-native/package.json': '',
    });
    const result = await createReactNativeConfigAsync({
      appRoot: '/app',
      sourceDir: undefined,
      autolinkingOptions: {
        ...BASE_AUTOLINKING_OPTIONS,
        platform: 'ios',
        searchPaths: ['/app/node_modules'],
      },
    });
    expect(result).toBeDefined();
  });

  itWithMemoize('applies SwiftPM shims on iOS only when spmShims is true', async () => {
    const asyncStorageRoot = '/app/node_modules/@react-native-async-storage/async-storage';
    const packageJson = {
      name: 'test',
      version: '1.0.0',
      dependencies: {
        'react-native': '0.89.1',
        '@react-native-async-storage/async-storage': '2.2.0',
      },
    };
    vol.fromJSON({
      '/app/package.json': JSON.stringify(packageJson),
      '/app/node_modules/react-native/package.json': '',
      [`${asyncStorageRoot}/package.json`]: JSON.stringify({
        name: '@react-native-async-storage/async-storage',
        version: '2.2.0',
      }),
      [`${asyncStorageRoot}/ios/RNCAsyncStorage.mm`]: '// impl',
      [`${asyncStorageRoot}/ios/RNCAsyncStorage.h`]: '// header',
      [`${asyncStorageRoot}/ios/RNCAsyncStorageDelegate.h`]: '// delegate',
    });
    mockPlatformResolverIos.mockImplementation(async ({ path: packageRoot }) => {
      if (packageRoot.endsWith('@react-native-async-storage/async-storage')) {
        return {
          podspecPath: `${asyncStorageRoot}/RNCAsyncStorage.podspec`,
          version: '2.2.0',
          configurations: [],
          scriptPhases: [],
        };
      }
      return null;
    });

    const withoutShims = await createReactNativeConfigAsync({
      appRoot: '/app',
      sourceDir: '/app/ios',
      autolinkingOptions: {
        ...BASE_AUTOLINKING_OPTIONS,
        platform: 'ios',
        searchPaths: ['/app/node_modules'],
      },
    });
    expect(
      withoutShims.dependencies['@react-native-async-storage/async-storage']?.platforms.ios
        ?.sourceDir
    ).toBeUndefined();

    const withShims = await createReactNativeConfigAsync({
      appRoot: '/app',
      sourceDir: '/app/ios',
      autolinkingOptions: {
        ...BASE_AUTOLINKING_OPTIONS,
        platform: 'ios',
        searchPaths: ['/app/node_modules'],
      },
      spmShims: true,
    });
    expect(
      withShims.dependencies['@react-native-async-storage/async-storage']?.platforms.ios?.sourceDir
    ).toBe('/app/ios/build/generated/autolinking/expo-spm-shims/RNCAsyncStorage');
  });
});

describe(resolveAppProjectConfigAsync, () => {
  itWithMemoize('should return app project config for android', async () => {
    const androidResolver = require('../androidResolver');
    const mockFindGradleAndManifestAsync = jest.spyOn(
      androidResolver,
      'findGradleAndManifestAsync'
    ) as jest.MockedFunction<typeof findGradleAndManifestAsync>;

    mockFindGradleAndManifestAsync.mockResolvedValueOnce({
      gradle: 'app/build.gradle',
      manifest: 'src/main/AndroidManifest.xml',
    });

    const mockParsePackageNameAsync = jest.spyOn(
      androidResolver,
      'parsePackageNameAsync'
    ) as jest.MockedFunction<typeof parsePackageNameAsync>;
    mockParsePackageNameAsync.mockResolvedValueOnce('com.test');
    const config = await resolveAppProjectConfigAsync('/app', 'android');
    expect(config).toMatchInlineSnapshot(`
      {
        "android": {
          "packageName": "com.test",
          "sourceDir": "/app/android",
        },
      }
    `);
  });

  itWithMemoize('should return app project config for android with custom sourceDir', async () => {
    vol.fromJSON({
      '/brownfield/app/src/main/AndroidManifest.xml': `\
        <manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.test">
      `,
      '/brownfield/app/build.gradle': '',
      '/brownfield/build.gradle': '',
      '/brownfield/node_modules/react-native/package.json': '',
      '/brownfield/package.json': '',
      '/brownfield/exp/package.json': '',
    });

    const config = await resolveAppProjectConfigAsync('/brownfield/exp', 'android', '/brownfield');
    expect(config).toMatchInlineSnapshot(`
      {
        "android": {
          "packageName": "com.test",
          "sourceDir": "/brownfield",
        },
      }
    `);
  });

  itWithMemoize(
    'should return empty project config for android if no gradle files or manifest files',
    async () => {
      const androidResolver = require('../androidResolver');
      const mockFindGradleAndManifestAsync = jest.spyOn(
        androidResolver,
        'findGradleAndManifestAsync'
      ) as jest.MockedFunction<typeof findGradleAndManifestAsync>;
      mockFindGradleAndManifestAsync.mockResolvedValueOnce({
        gradle: null,
        manifest: null,
      });
      const mockParsePackageNameAsync = jest.spyOn(
        androidResolver,
        'parsePackageNameAsync'
      ) as jest.MockedFunction<typeof parsePackageNameAsync>;
      mockParsePackageNameAsync.mockResolvedValueOnce('com.test');
      const config = await resolveAppProjectConfigAsync('/app', 'android');
      expect(config).toEqual({});
    }
  );

  itWithMemoize('should return app project config for ios', async () => {
    const config = await resolveAppProjectConfigAsync('/app', 'ios');
    expect(config).toMatchInlineSnapshot(`
      {
        "ios": {
          "sourceDir": "/app/ios",
        },
      }
    `);
  });

  itWithMemoize(
    'should return tvos project config under its own key, falling back to ios',
    async () => {
      const config = await resolveAppProjectConfigAsync('/app', 'tvos');
      expect(config).toEqual({ tvos: { sourceDir: '/app/ios' } });
    }
  );

  itWithMemoize(
    'should return macos project config under its own key with a custom sourceDir',
    async () => {
      const config = await resolveAppProjectConfigAsync('/app', 'macos', '/customNative');
      expect(config).toEqual({ macos: { sourceDir: '/customNative' } });
    }
  );

  itWithMemoize('should return app project config with custom sourceDir', async () => {
    const androidResolver = require('../androidResolver');
    const mockFindGradleAndManifestAsync = jest.spyOn(
      androidResolver,
      'findGradleAndManifestAsync'
    ) as jest.MockedFunction<typeof findGradleAndManifestAsync>;
    mockFindGradleAndManifestAsync.mockResolvedValueOnce({
      gradle: 'app/build.gradle',
      manifest: 'src/main/AndroidManifest.xml',
    });
    const mockParsePackageNameAsync = jest.spyOn(
      androidResolver,
      'parsePackageNameAsync'
    ) as jest.MockedFunction<typeof parsePackageNameAsync>;
    mockParsePackageNameAsync.mockResolvedValueOnce('com.test');
    const configAndroid = await resolveAppProjectConfigAsync('/app', 'android', '/customNative');
    expect(configAndroid).toMatchInlineSnapshot(`
      {
        "android": {
          "packageName": "com.test",
          "sourceDir": "/customNative",
        },
      }
    `);

    const configIOS = await resolveAppProjectConfigAsync('/app', 'ios', '/customNative');
    expect(configIOS).toMatchInlineSnapshot(`
      {
        "ios": {
          "sourceDir": "/customNative",
        },
      }
    `);
  });
});

describe(resolveReactNativeModule, () => {
  const mockLoadReactNativeConfigAsync = loadConfigAsync as jest.MockedFunction<
    typeof loadConfigAsync
  >;
  const mockPlatformResolverIos = resolveDependencyConfigImplIosAsync as jest.MockedFunction<
    typeof resolveDependencyConfigImplIosAsync
  >;
  afterEach(() => {
    vol.reset();
  });

  itWithMemoize('should return config with platform config', async () => {
    mockPlatformResolverIos.mockResolvedValueOnce({
      podspecPath: '/app/node_modules/react-native-test/RNTest.podspec',
      version: '1.0.0',
      configurations: [],
      scriptPhases: [],
    });

    const result = await resolveReactNativeModule(
      {
        name: 'react-native-test',
        version: '',
        path: '/app/node_modules/react-native-test',
        originPath: '/app/node_modules/react-native-test',
        source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
        duplicates: null,
        depth: 0,
      },
      null,
      'ios',
      new Set()
    );
    expect(result).toMatchInlineSnapshot(`
      {
        "name": "react-native-test",
        "platforms": {
          "ios": {
            "configurations": [],
            "podspecPath": "/app/node_modules/react-native-test/RNTest.podspec",
            "scriptPhases": [],
            "version": "1.0.0",
          },
        },
        "root": "/app/node_modules/react-native-test",
      }
    `);
  });

  itWithMemoize('should report tvos and macos under their own platform key', async () => {
    mockPlatformResolverIos.mockResolvedValue({
      podspecPath: '/app/node_modules/react-native-test/RNTest.podspec',
      version: '1.0.0',
      configurations: [],
      scriptPhases: [],
    });
    const resolution = {
      name: 'react-native-test',
      version: '',
      path: '/app/node_modules/react-native-test',
      originPath: '/app/node_modules/react-native-test',
      source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
      duplicates: null,
      depth: 0,
    };
    const macos = await resolveReactNativeModule(resolution, null, 'macos', new Set());
    expect(macos?.platforms).toEqual({
      macos: expect.objectContaining({
        podspecPath: '/app/node_modules/react-native-test/RNTest.podspec',
      }),
    });
    const tvos = await resolveReactNativeModule(resolution, null, 'tvos', new Set());
    expect(tvos?.platforms).toEqual({
      tvos: expect.objectContaining({
        podspecPath: '/app/node_modules/react-native-test/RNTest.podspec',
      }),
    });
  });

  itWithMemoize(
    'should honor an explicit per-platform null and fall back to ios when unset',
    async () => {
      mockLoadReactNativeConfigAsync.mockResolvedValue({
        dependency: {
          platforms: {
            ios: { configurations: ['Debug'], scriptPhases: [] },
            macos: null,
          },
        },
      });
      const resolution = {
        name: 'react-native-test',
        version: '',
        path: '/app/node_modules/react-native-test',
        originPath: '/app/node_modules/react-native-test',
        source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
        duplicates: null,
        depth: 0,
      };
      await resolveReactNativeModule(resolution, null, 'macos', new Set());
      expect(mockPlatformResolverIos).toHaveBeenLastCalledWith(
        expect.anything(),
        null,
        undefined,
        undefined
      );
      // Falling back to the ios config hands the platform to the resolver, so it can check the
      // podspec for it.
      await resolveReactNativeModule(resolution, null, 'tvos', new Set());
      expect(mockPlatformResolverIos).toHaveBeenLastCalledWith(
        expect.anything(),
        { configurations: ['Debug'], scriptPhases: [] },
        undefined,
        { platform: 'tvos' }
      );
    }
  );

  itWithMemoize(
    'should not check the podspec platforms when the platform config is explicit',
    async () => {
      mockLoadReactNativeConfigAsync.mockResolvedValue({
        dependency: {
          platforms: {
            macos: { configurations: [], scriptPhases: [] },
          },
        },
      });
      const resolution = {
        name: 'react-native-test',
        version: '',
        path: '/app/node_modules/react-native-test',
        originPath: '/app/node_modules/react-native-test',
        source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
        duplicates: null,
        depth: 0,
      };
      await resolveReactNativeModule(resolution, null, 'macos', new Set());
      expect(mockPlatformResolverIos).toHaveBeenLastCalledWith(
        expect.anything(),
        { configurations: [], scriptPhases: [] },
        undefined,
        undefined
      );
    }
  );

  itWithMemoize('should call the platform resolver', async () => {
    await resolveReactNativeModule(
      {
        name: 'react-native-test',
        version: '',
        path: '/app/node_modules/react-native-test',
        originPath: '/app/node_modules/react-native-test',
        source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
        duplicates: null,
        depth: 0,
      },
      null,
      'ios',
      new Set()
    );
    expect(mockPlatformResolverIos).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/app/node_modules/react-native-test' }),
      undefined,
      null
    );
  });

  itWithMemoize('should call platform resolver with config from library', async () => {
    const libraryConfig: RNConfigReactNativeLibraryConfig = {
      dependency: {
        platforms: {
          ios: {
            configurations: ['Debug'],
            scriptPhases: [{ name: 'test', path: './test.js' }],
          },
        },
      },
    };
    mockLoadReactNativeConfigAsync.mockResolvedValueOnce(libraryConfig);

    await resolveReactNativeModule(
      {
        name: 'react-native-test',
        version: '',
        path: '/app/node_modules/react-native-test',
        originPath: '/app/node_modules/react-native-test',
        source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
        duplicates: null,
        depth: 0,
      },
      null,
      'ios',
      new Set()
    );
    expect(mockPlatformResolverIos).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/app/node_modules/react-native-test' }),
      {
        configurations: ['Debug'],
        scriptPhases: [{ name: 'test', path: './test.js' }],
      },
      undefined
    );
  });

  itWithMemoize(
    'should honor project config null platform overrides when library config has platform data',
    async () => {
      const androidResolver = require('../androidResolver');
      const mockPlatformResolverAndroid = jest.spyOn(
        androidResolver,
        'resolveDependencyConfigImplAndroidAsync'
      );
      mockPlatformResolverAndroid.mockResolvedValueOnce(null);
      const projectConfig: RNConfigReactNativeProjectConfig = {
        dependencies: {
          'react-native-test': {
            platforms: {
              android: null,
            },
          },
        },
      };
      const libraryConfig: RNConfigReactNativeLibraryConfig = {
        dependency: {
          platforms: {
            android: {
              sourceDir: './android',
              cmakeListsPath: './src/main/jni/CMakeLists.txt',
            },
          },
        },
      };
      mockLoadReactNativeConfigAsync.mockResolvedValueOnce(libraryConfig);

      await resolveReactNativeModule(
        {
          name: 'react-native-test',
          version: '',
          path: '/app/node_modules/react-native-test',
          originPath: '/app/node_modules/react-native-test',
          source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
          duplicates: null,
          depth: 0,
        },
        projectConfig,
        'android',
        new Set()
      );

      expect(mockPlatformResolverAndroid).toHaveBeenCalledWith(
        '/app/node_modules/react-native-test',
        null,
        undefined
      );
      mockPlatformResolverAndroid.mockRestore();
    }
  );

  itWithMemoize(
    'should deep merge project config into library config preserving nested sibling keys',
    async () => {
      const projectConfig: RNConfigReactNativeProjectConfig = {
        dependencies: {
          'react-native-test': {
            platforms: {
              ios: {
                sourceDir: './mock-ios',
                scriptPhases: [{ name: 'test', path: './override.js' }],
              },
            },
          },
        },
      };
      const libraryConfig: RNConfigReactNativeLibraryConfig = {
        dependency: {
          platforms: {
            ios: {
              configurations: ['Debug'],
              scriptPhases: [{ name: 'test', path: './test.js' }],
            },
          },
        },
      };
      mockLoadReactNativeConfigAsync.mockResolvedValueOnce(libraryConfig);

      await resolveReactNativeModule(
        {
          name: 'react-native-test',
          version: '',
          path: '/app/node_modules/react-native-test',
          originPath: '/app/node_modules/react-native-test',
          source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
          duplicates: null,
          depth: 0,
        },
        projectConfig,
        'ios',
        new Set()
      );

      expect(mockPlatformResolverIos).toHaveBeenCalledWith(
        expect.objectContaining({ path: '/app/node_modules/react-native-test' }),
        {
          sourceDir: './mock-ios',
          configurations: ['Debug'],
          scriptPhases: [{ name: 'test', path: './override.js' }],
        },
        undefined
      );
    }
  );

  itWithMemoize(
    'should report the ios sourceDir from the project config over the library config',
    async () => {
      mockPlatformResolverIos.mockImplementation(
        jest.requireActual<typeof import('../iosResolver')>('../iosResolver')
          .resolveDependencyConfigImplIosAsync
      );
      vol.fromJSON({ '/app/node_modules/react-native-test/RNTest.podspec': '' });
      mockLoadReactNativeConfigAsync.mockResolvedValueOnce({
        dependency: { platforms: { ios: { sourceDir: 'ios/Library' } } },
      });
      const projectConfig: RNConfigReactNativeProjectConfig = {
        dependencies: {
          'react-native-test': { platforms: { ios: { sourceDir: 'ios/App' } } },
        },
      };

      const result = await resolveReactNativeModule(
        {
          name: 'react-native-test',
          version: '1.0.0',
          path: '/app/node_modules/react-native-test',
          originPath: '/app/node_modules/react-native-test',
          source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
          duplicates: null,
          depth: 0,
        },
        projectConfig,
        'ios',
        new Set()
      );
      expect(result?.platforms.ios?.sourceDir).toBe('/app/node_modules/react-native-test/ios/App');
    }
  );

  itWithMemoize(
    `should return null for the react-native because it's a platform package`,
    async () => {
      const result = await resolveReactNativeModule(
        {
          name: 'react-native',
          version: '',
          path: '/app/node_modules/react-native',
          originPath: '/app/node_modules/react-native',
          source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
          duplicates: null,
          depth: 0,
        },
        null,
        'ios',
        new Set()
      );
      expect(result).toBe(null);
    }
  );

  itWithMemoize(
    'should use originPath on Android when path contains = and .pnpm (workaround for https://github.com/google/prefab/issues/187)',
    async () => {
      const androidResolver = require('../androidResolver');
      const mockPlatformResolverAndroid = jest.spyOn(
        androidResolver,
        'resolveDependencyConfigImplAndroidAsync'
      );

      mockPlatformResolverAndroid.mockResolvedValueOnce({
        sourceDir: '/app/node_modules/react-native-reanimated/android',
        packageImportPath: 'import com.swmansion.reanimated.ReanimatedPackage;',
        packageInstance: 'new ReanimatedPackage()',
        buildTypes: [],
      });

      const result = await resolveReactNativeModule(
        {
          name: 'react-native-reanimated',
          version: '4.2.1',
          path: '/app/node_modules/.pnpm/react-native-reanimated@4.2.1_patch_hash=19e38bf7650a6a790106ae72f32af729572765bce71d6f_658a77dc5578c6448dc44cbda6094811/node_modules/react-native-reanimated',
          originPath: '/app/node_modules/react-native-reanimated',
          source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
          duplicates: null,
          depth: 0,
        },
        null,
        'android',
        new Set()
      );

      expect(result).toMatchObject({
        name: 'react-native-reanimated',
        root: '/app/node_modules/react-native-reanimated',
      });

      mockPlatformResolverAndroid.mockRestore();
    }
  );

  itWithMemoize(
    'should use real path on iOS even when path contains = and .pnpm (iOS does not need the workaround)',
    async () => {
      mockPlatformResolverIos.mockResolvedValueOnce({
        podspecPath:
          '/app/node_modules/.pnpm/react-native-reanimated@4.2.1_patch_hash=19e38bf7650a6a790106ae72f32af729572765bce71d6f_658a77dc5578c6448dc44cbda6094811/node_modules/react-native-reanimated/RNReanimated.podspec',
        version: '4.2.1',
        configurations: [],
        scriptPhases: [],
      });

      const result = await resolveReactNativeModule(
        {
          name: 'react-native-reanimated',
          version: '4.2.1',
          path: '/app/node_modules/.pnpm/react-native-reanimated@4.2.1_patch_hash=19e38bf7650a6a790106ae72f32af729572765bce71d6f_658a77dc5578c6448dc44cbda6094811/node_modules/react-native-reanimated',
          originPath: '/app/node_modules/react-native-reanimated',
          source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
          duplicates: null,
          depth: 0,
        },
        null,
        'ios',
        new Set()
      );

      expect(result).toMatchObject({
        name: 'react-native-reanimated',
        root: '/app/node_modules/.pnpm/react-native-reanimated@4.2.1_patch_hash=19e38bf7650a6a790106ae72f32af729572765bce71d6f_658a77dc5578c6448dc44cbda6094811/node_modules/react-native-reanimated',
      });
    }
  );

  itWithMemoize(
    'should use real path on Android when path does not contain = (workaround only applies when = is present)',
    async () => {
      const androidResolver = require('../androidResolver');
      const mockPlatformResolverAndroid = jest.spyOn(
        androidResolver,
        'resolveDependencyConfigImplAndroidAsync'
      );

      mockPlatformResolverAndroid.mockResolvedValueOnce({
        sourceDir: '/app/node_modules/react-native-test/android',
        packageImportPath: 'import com.test.TestPackage;',
        packageInstance: 'new TestPackage()',
        buildTypes: [],
      });

      const result = await resolveReactNativeModule(
        {
          name: 'react-native-test',
          version: '1.0.0',
          path: '/app/node_modules/.pnpm/react-native-test@1.0.0/node_modules/react-native-test',
          originPath: '/app/node_modules/react-native-test',
          source: DependencyResolutionSource.RECURSIVE_RESOLUTION,
          duplicates: null,
          depth: 0,
        },
        null,
        'android',
        new Set()
      );

      expect(result).toMatchObject({
        name: 'react-native-test',
        root: '/app/node_modules/.pnpm/react-native-test@1.0.0/node_modules/react-native-test',
      });

      mockPlatformResolverAndroid.mockRestore();
    }
  );
});
