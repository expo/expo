// @ts-nocheck
/**
 * Mocks the native packages of Expo Modules API 2.0 (`globalThis.expo.packages`) from the `mocks/native`
 * file of each package. The file exports a class for each module and shared object, and the views:
 *
 * ```ts
 * export class ExampleModule extends globalThis.expo.NativeModule<ExampleModuleEvents> {
 *   isAvailable(): boolean {
 *     return false;
 *   }
 * }
 * export class ExampleSession extends globalThis.expo.SharedObject {
 *   close(): void {}
 * }
 * export const views = { ExampleView: { play() {} } };
 * ```
 *
 * The package object has one instance of each module class, the shared object classes and a component for
 * each view. The functions of the classes and the `@JS` functions of the views become `jest.fn` mocks, with
 * the functions of the file as their default implementations. `views` is an array of view names, or an object
 * with the `@JS` members of each view by its name.
 *
 * On Android, the package object has only the modules, like native. A package has it only when its Android
 * modules use Expo Modules API 2.0, because the file usually describes the Swift code.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const stackTrace = require('stacktrace-js');

/**
 * The default implementations of the mock functions, so `restoreDefaultImplementations` can give them back
 * after Jest's `resetMocks` option removed them.
 */
const defaultImplementations = new Map();

/** The real paths of the package folders by package name. Packages that weren't found aren't cached. */
const packageDirectoriesByName = new Map();

/** The package objects by the real path of their package folder, or `null` for packages without a mock. */
const packageMocksByDirectory = new Map();

/** The package objects for Android by the package object with all exports of the mock. */
const androidPackagesByMock = new WeakMap();

/** The package folders whose mock is loading. */
const loadingPackageDirectories = new Set();

/** The classes whose functions are already mocks. */
const mockedClasses = new WeakSet();

/**
 * The implementation of React Native's mock of `NativeComponentRegistry.get`, which creates the host
 * components of the views.
 */
let getNativeComponentImplementation = null;

/**
 * Installs the proxy that loads the package mocks as `globalThis.expo.packages`. Packages that a test
 * assigns to `globalThis.expo.packages` win over the mocks, and `fallbackPackages` are used for packages
 * that have no mock. `delete` removes a package that the test assigned, so the mock comes back. Without
 * such a package, it removes the mock until the test assigns a package. Assigning the mock again, as
 * `jest.replaceProperty` does when it restores a package, gives the package back to the mock.
 */
function installNativePackageMocks(fallbackPackages = {}) {
  const explicitPackages = globalThis.expo.packages ?? {};
  const deletedPackageNames = new Set();
  const isMockedPackage = (target, packageName) =>
    typeof packageName === 'string' &&
    !Object.hasOwn(target, packageName) &&
    !deletedPackageNames.has(packageName);
  // A package name is never a property of `Object.prototype`, such as `constructor`.
  const getPackage = (packageName) =>
    getNativePackageMock(packageName) ??
    // The fallback packages have only views, and package objects have no views on Android.
    (getPlatform() === 'ios' && Object.hasOwn(fallbackPackages, packageName)
      ? fallbackPackages[packageName]
      : undefined);
  const isMockOfPackage = (packageName, value) => {
    try {
      return value != null && value === getPackage(packageName);
    } catch {
      // The mock of the package fails to load, so the value isn't the mock.
      return false;
    }
  };

  globalThis.expo.packages = new Proxy(explicitPackages, {
    get(target, packageName, receiver) {
      if (typeof packageName !== 'string') {
        return Reflect.get(target, packageName, receiver);
      }
      if (isMockedPackage(target, packageName)) {
        return getPackage(packageName);
      }
      return Object.hasOwn(target, packageName) ? target[packageName] : undefined;
    },
    has(target, packageName) {
      if (typeof packageName !== 'string') {
        return Reflect.has(target, packageName);
      }
      return isMockedPackage(target, packageName)
        ? getPackage(packageName) != null
        : Object.hasOwn(target, packageName);
    },
    // Without this trap, an assignment would define the property through the descriptor of the trap below,
    // which makes it read-only.
    set(target, packageName, value) {
      if (typeof packageName === 'string') {
        deletedPackageNames.delete(packageName);
        if (isMockOfPackage(packageName, value)) {
          Reflect.deleteProperty(target, packageName);
          return true;
        }
      }
      return Reflect.set(target, packageName, value);
    },
    deleteProperty(target, packageName) {
      if (typeof packageName === 'string' && !Object.hasOwn(target, packageName)) {
        deletedPackageNames.add(packageName);
      }
      return Reflect.deleteProperty(target, packageName);
    },
    // Describes the mocks as own properties, so `jest.replaceProperty` can replace a package.
    getOwnPropertyDescriptor(target, packageName) {
      if (!isMockedPackage(target, packageName)) {
        return Reflect.getOwnPropertyDescriptor(target, packageName);
      }
      const nativePackage = getPackage(packageName);
      return nativePackage == null
        ? undefined
        : { configurable: true, enumerable: true, writable: true, value: nativePackage };
    },
  });

  // React Native mocks this function with `jest.fn`, so Jest's `resetMocks` option removes its implementation.
  // Then a view that a test reads for the first time would get no host component.
  const registry = require('react-native/Libraries/NativeComponent/NativeComponentRegistry');
  if (jest.isMockFunction(registry.get)) {
    keepImplementationAfterReset(registry.get);
    getNativeComponentImplementation = registry.get.getMockImplementation();
  }
}

function getPlatform() {
  return require('react-native').Platform.OS;
}

/**
 * Returns the error of `requireNative` for a package that has no package object in Jest.
 */
function createMissingPackageError(packageName) {
  return new Error(
    `Cannot find native modules of the '${packageName}' package in Jest. ` +
      `${describeMissingPackage(packageName)}, or assign a mock to ` +
      `\`globalThis.expo.packages['${packageName}']\` in a Jest setup file.`
  );
}

/**
 * Returns the reason why the package has no package object, and what to do about it.
 */
function describeMissingPackage(packageName) {
  const platform = getPlatform();
  if (platform !== 'ios' && platform !== 'android') {
    return (
      `jest-expo creates package objects only on Android and iOS, and the tests run on ${platform}. ` +
      `Don't call \`requireNative\` on this platform`
    );
  }
  const packageDirectory = platform === 'android' && findPackageDirectory(packageName);
  const androidProblem = packageDirectory && findAndroidProblem(packageDirectory);
  if (androidProblem) {
    return (
      `On Android, only packages with modules of the Expo Modules API 2.0 have a package object, but the ` +
      `'expo-module.config.json' file of the package ${androidProblem}. Read the modules with ` +
      `\`requireNativeModule\` on this platform`
    );
  }
  return (
    `jest-expo creates the package object from the 'mocks/native' file of the package, but it didn't ` +
    (platform === 'android'
      ? `find the package, this file or a module in it. On Android, the package object has only modules. `
      : `find the package or this file. `) +
    `Add a 'mocks/native' file to the package (the \`expo-modules mockgen\` command generates it from ` +
    `the Swift code)`
  );
}

/**
 * Returns the mock of the package with the given name, or `undefined` when the package has no mock,
 * or no package object on the current platform.
 */
function getNativePackageMock(packageName) {
  const platform = getPlatform();
  if (platform !== 'ios' && platform !== 'android') {
    return undefined;
  }
  const packageDirectory = findPackageDirectory(packageName);
  if (!packageDirectory) {
    return undefined;
  }
  if (platform === 'android') {
    return getAndroidPackageMock(packageDirectory, packageName) ?? undefined;
  }
  return getPackageMock(packageDirectory, packageName) ?? undefined;
}

/**
 * Returns the package object for Android, which has only the modules of the mock, or `null` when the package
 * has none. The shared object classes stay members of their modules.
 */
function getAndroidPackageMock(packageDirectory, packageName) {
  if (findAndroidProblem(packageDirectory)) {
    return null;
  }
  const packageMock = getPackageMock(packageDirectory, packageName);
  if (!packageMock) {
    return null;
  }
  if (!androidPackagesByMock.has(packageMock)) {
    // Reads the descriptors, because the getter of a view creates its component.
    const modules = Object.entries(Object.getOwnPropertyDescriptors(packageMock)).filter(
      ([, { value }]) => value instanceof globalThis.expo.NativeModule
    );
    androidPackagesByMock.set(
      packageMock,
      modules.length > 0 ? Object.defineProperties({}, Object.fromEntries(modules)) : null
    );
  }
  return androidPackagesByMock.get(packageMock);
}

/**
 * Tells what in the module config of the package shows that `expo.packages` doesn't have it on Android,
 * or returns `null`. The config lists only the modules of Expo Modules API 1.0, because the other modules
 * are discovered in the build. When a package has both, the config doesn't tell which modules of the mock
 * are in the package object, so the package has no package object in Jest.
 */
function findAndroidProblem(packageDirectory) {
  const config = readJsonFile(path.join(packageDirectory, 'expo-module.config.json'));
  if (!config?.platforms?.includes('android')) {
    return "is missing or doesn't have 'android' in `platforms`";
  }
  const projects = [config.android, ...(config.android?.projects ?? [])];
  return projects.some((project) => project?.modules?.length > 0)
    ? 'lists modules in `android.modules`, which are modules of the Expo Modules API 1.0'
    : null;
}

/**
 * Returns the module with the given name from the mock of the package in the given folder,
 * or `null` when the package has no mock or its mock doesn't export the module.
 * `requireNativeModule` gets the same object as `requireNative` through it.
 */
function getNativeModuleMock(packageDirectory, moduleName) {
  const packageMock = getPackageMock(fs.realpathSync(packageDirectory));
  const nativeModule = packageMock?.[moduleName];
  return nativeModule instanceof globalThis.expo.NativeModule ? nativeModule : null;
}

/**
 * Creates the component of a view with `expo.__createNativeViewComponent`, like native.
 */
function createViewComponent(componentName, displayName, members) {
  // The component is cached by its name, so it must never be created without a host component.
  // After `jest.resetModules()`, the registry is another instance, so it's read each time.
  const { get } = require('react-native/Libraries/NativeComponent/NativeComponentRegistry');
  if (
    getNativeComponentImplementation &&
    jest.isMockFunction(get) &&
    !get.getMockImplementation()
  ) {
    get.mockImplementation(getNativeComponentImplementation);
  }
  return globalThis.expo.__createNativeViewComponent(componentName, displayName, {}, {}, members);
}

/**
 * Makes `restoreDefaultImplementations` give the current implementation of a mock function back,
 * for mocks that the package mocks need.
 */
function keepImplementationAfterReset(mockFunction) {
  const implementation = mockFunction.getMockImplementation();
  if (implementation) {
    defaultImplementations.set(mockFunction, implementation);
  }
}

/**
 * Gives the default implementation back to each mock function that has none,
 * because Jest's `resetMocks` option removed it.
 */
function restoreDefaultImplementations() {
  for (const mockFunction of defaultImplementations.keys()) {
    restoreDefaultImplementation(mockFunction);
  }
}

function restoreDefaultImplementation(mockFunction) {
  const implementation = defaultImplementations.get(mockFunction);
  if (implementation && !mockFunction.getMockImplementation()) {
    mockFunction.mockImplementation(implementation);
  }
}

/**
 * Finds the folder of the package with the given name. jest-expo itself can't resolve the packages of the
 * project when the `node_modules` folder is isolated, as in pnpm. So it looks up from the files in the stack
 * trace (usually the package itself, or a package that depends on it), then from the folder of the test file
 * and the current working directory, for the package itself or for the package in a `node_modules` folder.
 */
function findPackageDirectory(packageName) {
  let packageDirectory = packageDirectoriesByName.get(packageName);
  if (!packageDirectory) {
    packageDirectory = lookUpPackageDirectory(packageName);
    if (packageDirectory) {
      packageDirectoriesByName.set(packageName, packageDirectory);
    }
  }
  return packageDirectory;
}

function lookUpPackageDirectory(packageName) {
  const checkedDirectories = new Set();

  for (const startDirectory of getLookupStartDirectories()) {
    // The parents of a checked folder are checked too, so the walk stops there.
    for (
      let directory = startDirectory;
      !checkedDirectories.has(directory);
      directory = path.dirname(directory)
    ) {
      checkedDirectories.add(directory);

      if (readPackageName(directory) === packageName) {
        return fs.realpathSync(directory);
      }
      const dependencyDirectory = path.join(directory, 'node_modules', packageName);
      if (fs.existsSync(path.join(dependencyDirectory, 'package.json'))) {
        return fs.realpathSync(dependencyDirectory);
      }
    }
  }
  return null;
}

function getLookupStartDirectories() {
  const directories = [];

  for (const { fileName } of stackTrace.getSync()) {
    // Jest's own files and Node.js internals don't depend on the packages of the project. The files of
    // this preset and the `requireNative` functions of expo-modules-core pass the call on, so a package
    // next to them may be another copy than the one that the caller depends on.
    if (
      !fileName ||
      !path.isAbsolute(fileName) ||
      fileName.startsWith(__dirname + path.sep) ||
      /[\\/]node_modules[\\/](?:@jest[\\/]|jest-[^\\/]+[\\/])/.test(fileName) ||
      /[\\/]expo-modules-core[\\/](?:src|build)[\\/]requireNative(?:\.[a-z]+)?\.[jt]s$/.test(
        fileName
      )
    ) {
      continue;
    }
    directories.push(path.dirname(fileName));
  }
  const testPath = globalThis.expect?.getState?.().testPath;
  if (testPath) {
    directories.push(path.dirname(testPath));
  }
  directories.push(process.cwd());
  return directories;
}

function readPackageName(directory) {
  return readJsonFile(path.join(directory, 'package.json'))?.name ?? null;
}

/**
 * Returns the content of a JSON file, or `null` when the file is missing or isn't valid.
 */
function readJsonFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Returns the mock of the package in the given folder, or `null` when the package has no mock.
 * `requestedName` names the package when its `package.json` has no name.
 */
function getPackageMock(packageDirectory, requestedName) {
  if (packageMocksByDirectory.has(packageDirectory)) {
    return packageMocksByDirectory.get(packageDirectory);
  }
  const packageName =
    readPackageName(packageDirectory) ?? requestedName ?? path.basename(packageDirectory);

  if (loadingPackageDirectories.has(packageDirectory)) {
    throw createMockError(
      `The Jest mock of the '${packageName}' package reads its own package while it loads. ` +
        `The 'mocks/native' file, or a file that it imports, calls \`requireNative\`, \`requireOptionalNative\` ` +
        `or \`requireNativeModule\` for this package. In 'mocks/native', import only types from the code of ` +
        `the package, for example with \`import type\`.`
    );
  }

  let mockPath;
  try {
    mockPath = require.resolve(path.join(packageDirectory, 'mocks', 'native'));
  } catch {
    packageMocksByDirectory.set(packageDirectory, null);
    return null;
  }

  loadingPackageDirectories.add(packageDirectory);
  try {
    const packageMock = createPackageMock(jest.requireActual(mockPath), packageName);
    packageMocksByDirectory.set(packageDirectory, packageMock);
    return packageMock;
  } catch (error) {
    if (error?.isNativePackageMockError) {
      throw error;
    }
    // Nothing is cached, so the next read throws this error again.
    throw createMockError(
      `Cannot load the Jest mock of the '${packageName}' package from '${mockPath}': ${error?.message ?? error}\n` +
        `Fix the error in the mock file. If Jest doesn't transform the file, add the package to the ` +
        `exceptions in \`transformIgnorePatterns\` of the Jest config.`,
      error
    );
  } finally {
    loadingPackageDirectories.delete(packageDirectory);
  }
}

function createMockError(message, cause) {
  const error = new Error(message, cause === undefined ? undefined : { cause });
  error.isNativePackageMockError = true;
  return error;
}

function createPackageMock(mockExports, packageName) {
  const { NativeModule } = globalThis.expo;
  const packageMock = {};

  for (const [name, value] of Object.entries(mockExports)) {
    if (name === 'default') {
      continue;
    }
    if (name === 'views') {
      defineViews(packageMock, value, packageName);
    } else if (typeof value === 'function' && value.prototype instanceof NativeModule) {
      mockClassFunctions(value);
      packageMock[name] = new value();
    } else if (isClass(value)) {
      mockClassFunctions(value);
      packageMock[name] = value;
    } else {
      packageMock[name] = value;
    }
  }
  return packageMock;
}

/**
 * Replaces the functions of the class and its superclasses, up to the classes of expo-modules-core or
 * a built-in class, with mocks that call them. The class stays a class, so `new`, `instanceof` and
 * `extends` work.
 */
function mockClassFunctions(mockClass) {
  const { EventEmitter, NativeModule, SharedObject, SharedRef } = globalThis.expo;
  const coreClasses = [EventEmitter, NativeModule, SharedObject, SharedRef];
  const isModule = mockClass.prototype instanceof NativeModule;

  for (
    let currentClass = mockClass;
    isClass(currentClass) &&
    !coreClasses.includes(currentClass) &&
    !isNativeCode(currentClass) &&
    !mockedClasses.has(currentClass);
    currentClass = Object.getPrototypeOf(currentClass)
  ) {
    mockedClasses.add(currentClass);
    // A module has one instance, so its functions are named like functions of an object.
    mockOwnFunctions(
      currentClass.prototype,
      isModule ? currentClass.name : `${currentClass.name}.prototype`
    );
    mockOwnFunctions(currentClass, currentClass.name);
  }
}

function mockOwnFunctions(target, ownerName) {
  for (const key of Object.getOwnPropertyNames(target)) {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    const value = descriptor.value;
    if (
      key === 'constructor' ||
      typeof value !== 'function' ||
      isClass(value) ||
      jest.isMockFunction(value)
    ) {
      continue;
    }
    Object.defineProperty(target, key, {
      ...descriptor,
      value: createMockFunction(value, ownerName, key),
    });
  }
}

/**
 * Whether the value is a class, also when Babel compiled it to a function. Arrow functions, async functions
 * and mock functions aren't classes.
 */
function isClass(value) {
  if (typeof value !== 'function' || !value.prototype || jest.isMockFunction(value)) {
    return false;
  }
  // A generator function has a prototype too, but its prototype has no own `constructor`.
  if (!Object.hasOwn(value.prototype, 'constructor')) {
    return false;
  }
  const superclass = Object.getPrototypeOf(value);
  return (
    Function.prototype.toString.call(value).startsWith('class') ||
    (typeof superclass === 'function' && superclass !== Function.prototype) ||
    Object.getOwnPropertyNames(value.prototype).length > 1
  );
}

function isNativeCode(value) {
  return /\{\s*\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(value));
}

function createMockFunction(implementation, ownerName, key) {
  const mockFunction = jest.fn(implementation).mockName(`${ownerName}.${key}`);
  defaultImplementations.set(mockFunction, implementation);
  return mockFunction;
}

/**
 * Defines a property of the package object for each view. `views` is an array of view names, or an object
 * with the `@JS` members of each view by its name. Each read creates the component with the current
 * `expo.__createNativeViewComponent`, which caches it by its name, so after `jest.resetModules()` a view uses
 * the React of the expo-modules-core that was loaded last.
 */
function defineViews(packageMock, views, packageName) {
  if (!views) {
    return;
  }
  // Like native, the component is named like `ExpoNativeView.packageComponentName`.
  const componentNamePrefix = packageName.replace(/^@/, '').replace(/[^A-Za-z0-9]/g, '_');
  const entries = Array.isArray(views)
    ? views.map((viewName) => [viewName, undefined])
    : Object.entries(views);

  for (const [viewName, members] of entries) {
    const mockedMembers = mockViewMembers(members, viewName);

    Object.defineProperty(packageMock, viewName, {
      configurable: true,
      enumerable: true,
      get: () => createViewComponent(`${componentNamePrefix}_${viewName}`, viewName, mockedMembers),
      // A test can replace the view by assigning a component to its property.
      set(value) {
        Object.defineProperty(this, viewName, {
          configurable: true,
          enumerable: true,
          writable: true,
          value,
        });
      },
    });
  }
}

/**
 * Returns the members of a view with its functions replaced with mocks. Like native, the getters and setters
 * of the properties stay, so they run on the ref of the view.
 */
function mockViewMembers(members, viewName) {
  if (!members || Reflect.ownKeys(members).length === 0) {
    return undefined;
  }
  const descriptors = Object.getOwnPropertyDescriptors(members);
  for (const key of Reflect.ownKeys(descriptors)) {
    const { value } = descriptors[key];
    if (typeof value === 'function' && !jest.isMockFunction(value)) {
      descriptors[key].value = createMockFunction(value, viewName, String(key));
    }
  }
  return Object.defineProperties({}, descriptors);
}

module.exports = {
  createMissingPackageError,
  createViewComponent,
  getNativeModuleMock,
  installNativePackageMocks,
  restoreDefaultImplementations,
};
