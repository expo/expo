// @ts-nocheck
/**
 * Adds Expo-related mocks to the Jest environment. Jest runs this setup module after it runs the
 * React Native setup module.
 */
'use strict';

const fs = require('fs');
const merge = require('lodash/merge');
const path = require('path');
const mockNativeModules = require('react-native/Libraries/BatchedBridge/NativeModules').default;
const stackTrace = require('stacktrace-js');

const {
  getNativeModuleMock,
  installNativePackageMocks,
  keepImplementationAfterReset,
} = require('./nativePackages');

const publicExpoModules = require('./moduleMocks/expoModules');
const internalExpoModules = require('./moduleMocks/internalExpoModules');
const thirdPartyModules = require('./moduleMocks/thirdPartyModules');

// window isn't defined as of react-native 0.45+ it seems
if (typeof window !== 'object') {
  globalThis.window = global;
  globalThis.window.navigator = {};
}

if (typeof globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ === 'undefined') {
  // RN 0.74 checks for the __REACT_DEVTOOLS_GLOBAL_HOOK__ on startup if getInspectorDataForViewAtPoint is used
  // React Navigation uses getInspectorDataForViewAtPoint() for improved log box integration in non-production builds
  globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    isDisabled: true, // Used by `react-test-renderer` https://github.com/facebook/react/blob/113ab9af08c46e8a548a397154f5c9dfeb96ab6a/packages/react-reconciler/src/ReactFiberDevToolsHook.js#L60
    renderers: {
      // https://github.com/facebook/react-native/blob/fbbb4246707d85b692c006e0cb3b186a7c9068bc/packages/react-native/Libraries/Inspector/getInspectorDataForViewAtPoint.js#L40
      values: () => [],
    },
    on() {}, // https://github.com/facebook/react-native/blob/fbbb4246707d85b692c006e0cb3b186a7c9068bc/packages/react-native/Libraries/Inspector/getInspectorDataForViewAtPoint.js#L45
    off() {},
  };
  // React is inconsistent with how it checks for the global hook
  globalThis.window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__;
}

const mockImageLoader = {
  configurable: true,
  enumerable: true,
  get: () => ({
    prefetchImage: jest.fn(),
    getSize: jest.fn((uri, success) => process.nextTick(() => success(320, 240))),
  }),
};
Object.defineProperty(mockNativeModules, 'ImageLoader', mockImageLoader);
Object.defineProperty(mockNativeModules, 'ImageViewManager', mockImageLoader);

Object.defineProperty(mockNativeModules, 'LinkingManager', {
  configurable: true,
  enumerable: true,
  get: () => mockNativeModules.Linking,
});

// React Native's preset mock lacks the emitter methods `useVerticalBarEdgeIOS` subscribes through.
const mockStatusBarManager = {
  ...mockNativeModules.StatusBarManager,
  addListener: jest.fn(),
  removeListeners: jest.fn(),
};
Object.defineProperty(mockNativeModules, 'StatusBarManager', {
  configurable: true,
  enumerable: true,
  get: () => mockStatusBarManager,
});

const expoModules = merge(publicExpoModules, merge(thirdPartyModules, internalExpoModules));

function mock(property, customMock) {
  const propertyType = property.type;
  let mockValue;
  if (customMock !== undefined) {
    mockValue = customMock;
  } else if (propertyType === 'function') {
    if (property.functionType === 'promise') {
      mockValue = jest.fn(() => Promise.resolve());
    } else {
      mockValue = jest.fn();
    }
  } else if (propertyType === 'number') {
    mockValue = 1;
  } else if (propertyType === 'string') {
    mockValue = 'mock';
  } else if (propertyType === 'array') {
    mockValue = [];
  } else if (propertyType === 'mock') {
    mockValue = mockByMockDefinition(property.mockDefinition);
  } else {
    mockValue = {};
  }
  return mockValue;
}

function mockProperties(moduleProperties, customMocks) {
  const mockedProperties = {};
  for (const propertyName of Object.keys(moduleProperties)) {
    const property = moduleProperties[propertyName];
    const customMock =
      customMocks && customMocks.hasOwnProperty(propertyName)
        ? customMocks[propertyName]
        : property.mock;
    mockedProperties[propertyName] = mock(property, customMock);
  }
  return mockedProperties;
}

function mockByMockDefinition(definition) {
  const mock = {};
  for (const key of Object.keys(definition)) {
    mock[key] = mockProperties(definition[key]);
  }
  return mock;
}

for (const moduleName of Object.keys(expoModules)) {
  const moduleProperties = expoModules[moduleName];
  const mockedProperties = mockProperties(moduleProperties);

  Object.defineProperty(mockNativeModules, moduleName, {
    configurable: true,
    enumerable: true,
    get: () => mockedProperties,
  });
}

Object.keys(mockNativeModules.NativeUnimoduleProxy.viewManagersMetadata).forEach(
  (viewManagerName) => {
    Object.defineProperty(mockNativeModules.UIManager, `ViewManagerAdapter_${viewManagerName}`, {
      get: () => ({
        NativeProps: {},
        directEventTypes: [],
      }),
    });
  }
);

// Mock Expo's default async require messaging sockets when running tests
[
  'expo/src/async-require/messageSocket',
  'expo/src/async-require/messageSocket.native',
  'expo/build/async-require/messageSocket',
  'expo/build/async-require/messageSocket.native',
].forEach((moduleName) => {
  try {
    jest.doMock(require.resolve(moduleName), () => undefined);
  } catch {
    jest.doMock(moduleName, () => undefined, { virtual: true });
  }
});

[
  '../../../expo/src/async-require/messageSocket.ts',
  '../../../expo/src/async-require/messageSocket.native.ts',
  '../../../expo/build/async-require/messageSocket.js',
  '../../../expo/build/async-require/messageSocket.native.js',
]
  .map((modulePath) => path.resolve(__dirname, modulePath))
  .filter((modulePath) => fs.existsSync(modulePath))
  .forEach((modulePath) => {
    jest.doMock(modulePath, () => undefined);
  });

try {
  jest.mock('expo-file-system/legacy', () => ({
    downloadAsync: jest.fn(() => Promise.resolve({ md5: 'md5', uri: 'uri' })),
    getInfoAsync: jest.fn(() => Promise.resolve({ exists: true, md5: 'md5', uri: 'uri' })),
    readAsStringAsync: jest.fn(() => Promise.resolve()),
    writeAsStringAsync: jest.fn(() => Promise.resolve()),
    deleteAsync: jest.fn(() => Promise.resolve()),
    moveAsync: jest.fn(() => Promise.resolve()),
    copyAsync: jest.fn(() => Promise.resolve()),
    makeDirectoryAsync: jest.fn(() => Promise.resolve()),
    readDirectoryAsync: jest.fn(() => Promise.resolve()),
    createDownloadResumable: jest.fn(() => Promise.resolve()),
  }));
} catch (error) {
  // Allow this module to be optional for bare-workflow
  if (error.code !== 'MODULE_NOT_FOUND') {
    throw error;
  }
}

jest.mock('react-native/asset-registry', () => ({
  registerAsset: jest.fn(() => 1),
  getAssetByID: jest.fn(() => ({
    fileSystemLocation: '/full/path/to/directory',
    httpServerLocation: '/assets/full/path/to/directory',
    scales: [1],
    fileHashes: ['md5'],
    name: 'name',
    exists: true,
    type: 'type',
    hash: 'md5',
    uri: 'uri',
    width: 1,
    height: 1,
  })),
}));

// `import { AssetRegistry } from 'react-native'` loads this private module directly, not
// `react-native/asset-registry`. It is not in the `exports` map, so it needs an absolute path.
const reactNativeAssetRegistryPath = path.join(
  path.dirname(require.resolve('react-native/package.json')),
  'src/private/assets/AssetRegistry.js'
);
if (fs.existsSync(reactNativeAssetRegistryPath)) {
  jest.doMock(reactNativeAssetRegistryPath, () => ({
    AssetRegistry: jest.requireMock('react-native/asset-registry'),
  }));
}

jest.doMock('react-native/Libraries/BatchedBridge/NativeModules', () => ({
  __esModule: true,
  default: mockNativeModules,
}));

jest.doMock('react-native/Libraries/LogBox/LogBox', () => ({
  __esModule: true,
  default: {
    ignoreLogs: (patterns) => {
      // Do nothing.
    },
    ignoreAllLogs: (value) => {
      // Do nothing.
    },
    install: () => {
      // Do nothing.
    },
    uninstall: () => {
      // Do nothing.
    },
  },
}));

/**
 * Returns the folder of the package that calls `requireNativeModule` with the given module name,
 * or `null` when no file in the stack trace calls it.
 */
function findCallerPackageDirectory(moduleName) {
  // hack to get the package name from the module name
  const filePath = stackTrace.getSync().find((line) => {
    if (line.fileName.includes(moduleName)) {
      return true;
    }

    // Jest's own files never call requireNativeModule, and reading them dominates the lookup cost.
    if (/[\\/]node_modules[\\/](?:@jest[\\/]|jest-[^\\/]+[\\/])/.test(line.fileName)) {
      return false;
    }
    if (!fs.existsSync(line.fileName)) {
      return false;
    }
    const fileContents = fs.readFileSync(line.fileName, { encoding: 'utf8' });
    // Matches requireNativeModule<OptionalGeneric>("ModuleName")
    const regexPattern = new RegExp(
      `require(?:Optional)?NativeModule\\s*(?:<${moduleName}Module>)?\\s*\\(['"]${moduleName}['"]\\)`
    );

    if (regexPattern.test(fileContents)) {
      return true;
    }
    return false;
  });
  if (!filePath) {
    return null;
  }

  for (let dir = filePath.fileName; path.dirname(dir) !== dir; dir = path.dirname(dir)) {
    if (fs.existsSync(path.resolve(dir, 'package.json'))) {
      return dir;
    }
  }
  return null;
}

/**
 * Loads the mock of a module from the `mocks/<moduleName>` file of its package.
 */
function requireModuleMockFile(packageDirectory, moduleName) {
  if (!packageDirectory) {
    return null;
  }
  try {
    return jest.requireActual(path.join(packageDirectory, 'mocks', moduleName));
  } catch {
    return null;
  }
}

function attemptLookup(moduleName) {
  return requireModuleMockFile(findCallerPackageDirectory(moduleName), moduleName);
}

// Mock the copy of expo-modules-core that `expo` loads.
function resolveThroughExpo(request) {
  try {
    return require.resolve(request, {
      paths: [path.dirname(require.resolve('expo/package.json'))],
    });
  } catch {
    return request;
  }
}
const expoModulesCorePath = resolveThroughExpo('expo-modules-core');

jest.doMock(expoModulesCorePath, () => {
  const ExpoModulesCore = jest.requireActual(expoModulesCorePath);

  const { EventEmitter, NativeModule, SharedObject } = globalThis.expo;

  // support old hard-coded mocks TODO: remove this
  const { NativeModulesProxy } = ExpoModulesCore;

  // After the NativeModules mock is set up, we can mock NativeModuleProxy's functions that call
  // into the native proxy module. We're not really interested in checking whether the underlying
  // method is called, just that the proxy method is called, since we have unit tests for the
  // adapter and believe it works correctly.
  //
  // NOTE: The adapter validates the number of arguments, which we don't do in the mocked functions.
  // This means the mock functions will not throw validation errors the way they would in an app.

  const defaultNativeMethodMockImplementation = async () => {};

  function addListenerMockImplementation(eventName, listener) {
    if (this instanceof EventEmitter && typeof listener === 'function') {
      return NativeModule.prototype.addListener.call(this, eventName, listener);
    }
    return defaultNativeMethodMockImplementation();
  }

  for (const moduleName of Object.keys(NativeModulesProxy)) {
    const nativeModule = NativeModulesProxy[moduleName];
    for (const propertyName of Object.keys(nativeModule)) {
      if (typeof nativeModule[propertyName] === 'function') {
        nativeModule[propertyName] = jest.fn(
          propertyName === 'addListener'
            ? addListenerMockImplementation
            : defaultNativeMethodMockImplementation
        );
      }
    }
  }

  function requireMockModule(name) {
    const packageDirectory = findCallerPackageDirectory(name);

    // The module from the `mocks/native` file of a package of Expo Modules API 2.0. It's the same object
    // that `requireNative` returns, so it's not copied.
    const packageModuleMock = packageDirectory && getNativeModuleMock(packageDirectory, name);
    if (packageModuleMock) {
      return packageModuleMock;
    }

    // Support auto-mocking of expo-modules that:
    // 1. have a mock in the `mocks` directory
    // 2. the native module (e.g. ExpoCrypto) name matches the package name (expo-crypto)
    const nativeModuleMock =
      requireModuleMockFile(packageDirectory, name) ??
      ExpoModulesCore.requireOptionalNativeModule(name);
    if (!nativeModuleMock) {
      return null;
    }

    const nativeModule = new NativeModule();
    for (const [key, value] of Object.entries(nativeModuleMock)) {
      if (typeof value === 'function') {
        // Don't wrap classes with jest.fn() as it destroys the prototype chain
        // needed for `extends` (e.g. File extends ExpoFileSystem.FileSystemFile).
        const isClass = Object.getOwnPropertyNames(value.prototype ?? {}).length > 1;
        nativeModule[key] = isClass ? value : jest.fn(value);
      } else {
        nativeModule[key] = value;
      }
    }
    return nativeModule;
  }

  return {
    ...ExpoModulesCore,

    // Use web implementations for the common classes written natively
    EventEmitter,
    NativeModule,
    SharedObject,

    // Mock the `createSnapshotFriendlyRef` to return an ref that can be serialized in snapshots.
    createSnapshotFriendlyRef: () => {
      // We cannot use `createRef` since it is not extensible.
      const ref = { current: null };
      Object.defineProperty(ref, 'toJSON', {
        value: () => '[React.ref]',
      });
      return ref;
    },

    requireOptionalNativeModule: requireMockModule,
    requireNativeModule(moduleName) {
      const module = requireMockModule(moduleName);
      if (!module) {
        throw new Error(`Cannot find native module '${moduleName}'`);
      }
      return module;
    },
    requireNativeViewManager: (name) => {
      const nativeModuleMock = attemptLookup(name);
      if (!nativeModuleMock || !nativeModuleMock.View) {
        return ExpoModulesCore.requireNativeViewManager(name);
      }
      return nativeModuleMock.View;
    },
  };
});

// Installs web implementations of the global.expo object for all platforms to polyfill APIs that are normally installed through JSI.
require(
  resolveThroughExpo('expo-modules-core/src/polyfill/dangerous-internal')
).installExpoGlobalPolyfill();

// `expo/fetch` defines `class FetchResponse extends ExpoFetchModule.NativeResponse`
// at module load — provide stub classes so tests that transitively import fetch
// don't need to mock `ExpoFetchModule` themselves.
globalThis.expo.modules.ExpoFetchModule = {
  NativeRequest: class extends globalThis.expo.SharedObject {
    start() {}
    cancel() {}
  },
  NativeResponse: class extends globalThis.expo.SharedObject {
    startStreaming() {}
    cancelStreaming() {}
    arrayBuffer() {}
    text() {}
  },
};

// `@expo/ui` constructs these SharedObject classes, which the generated module
// mocks cannot describe. This object shadows the generated `ExpoUI` mock, so it
// also repeats that mock's functions.
globalThis.expo.modules.ExpoUI = {
  completeRefresh: jest.fn(async () => {}),
  withAnimation: jest.fn(),
  ObservableState: class extends globalThis.expo.SharedObject {
    #value;
    constructor({ value }) {
      super();
      this.#value = value;
    }
    getValue() {
      return this.#value;
    }
    setValue({ value }) {
      this.#value = value;
    }
    setOnChange() {}
  },
  WorkletCallback: class extends globalThis.expo.SharedObject {
    setWorklet() {}
  },
};

// Older `expo-modules-core` versions do not define `globalThis.expo.packages` in `installExpoGlobalPolyfill`.
globalThis.expo.packages ??= {};

// These packages read their views of the Expo Modules API 2.0 from their package object, but don't have
// a `mocks/native` file yet. Like native, the mock creates the component of a view with
// `expo.__createNativeViewComponent`, and names it like `ExpoNativeView.packageComponentName`.
const viewOnlyPackages = {};
for (const packageName of ['@expo/ui', 'expo-clipboard', 'expo-live-photo']) {
  const componentNamePrefix = packageName.replace(/^@/, '').replace(/[^A-Za-z0-9]/g, '_');

  viewOnlyPackages[packageName] = new Proxy(
    {},
    {
      get(_target, viewName) {
        if (typeof viewName !== 'string') {
          return undefined;
        }
        return globalThis.expo.__createNativeViewComponent(
          `${componentNamePrefix}_${viewName}`,
          viewName,
          {},
          {}
        );
      },
    }
  );
}

installNativePackageMocks(viewOnlyPackages);

// React Native mocks this function with `jest.fn`, so Jest's `resetMocks` option removes its implementation.
// Then a view of Expo Modules API 2.0 that a test reads for the first time gets no host component.
const {
  get: getNativeComponent,
} = require('react-native/Libraries/NativeComponent/NativeComponentRegistry');
if (jest.isMockFunction(getNativeComponent)) {
  keepImplementationAfterReset(getNativeComponent);
}

jest.doMock('expo/src/winter/FormData', () => ({
  // The `installFormDataPatch` function is for native runtime only,
  // so we don't need to patch `FormData` for the jest runtime.
  installFormDataPatch: jest.fn(),
}));
// Ensure the environment globals are installed before the first test runs.
require('expo/src/winter');

// Normally injected by Metro.
if (process.env.EXPO_OS !== 'web' && typeof window !== 'undefined') {
  require('expo/virtual/streams');
}
