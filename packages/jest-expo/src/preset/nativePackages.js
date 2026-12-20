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
 * the functions of the file as their default implementations.
 */
'use strict';

const fs = require('fs');
const path = require('path');

/**
 * The default implementations of the mock functions, so `restoreDefaultImplementations` can give them back
 * after Jest's `resetMocks` option removed them.
 */
const defaultImplementations = new Map();

/** The real paths of the package folders by package name, or `null` for packages that aren't installed. */
const packageDirectoriesByName = new Map();

/** The package objects by the real path of their package folder, or `null` for packages without a mock. */
const packageMocksByDirectory = new Map();

/** The classes whose functions are already mocks. */
const mockedClasses = new WeakSet();

/**
 * Installs the proxy that loads the package mocks as `globalThis.expo.packages`. Packages that a test
 * assigns to `globalThis.expo.packages` win over the mocks, and `fallbackPackages` are used for packages
 * that have no mock.
 */
function installNativePackageMocks(fallbackPackages = {}) {
  const explicitPackages = globalThis.expo.packages ?? {};

  globalThis.expo.packages = new Proxy(explicitPackages, {
    get(target, packageName, receiver) {
      if (typeof packageName !== 'string' || Object.hasOwn(target, packageName)) {
        return Reflect.get(target, packageName, receiver);
      }
      return getNativePackageMock(packageName) ?? fallbackPackages[packageName];
    },
  });
}

/**
 * Returns the mock of the package with the given name, or `undefined` when the package has no mock.
 * Like native, only iOS has packages.
 */
function getNativePackageMock(packageName) {
  if (require('react-native').Platform.OS !== 'ios') {
    return undefined;
  }
  const packageDirectory = findPackageDirectory(packageName);
  return (packageDirectory && getPackageMock(packageDirectory)) ?? undefined;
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
  for (const [mockFunction, implementation] of defaultImplementations) {
    if (!mockFunction.getMockImplementation()) {
      mockFunction.mockImplementation(implementation);
    }
  }
}

/**
 * Finds the folder of the package with the given name. It looks up from the folder of the test file, then from
 * the current working directory, for the package itself (the package's own tests) or for the package in a
 * `node_modules` folder. jest-expo itself can't resolve the packages of the project when the
 * `node_modules` folder is isolated, as in pnpm.
 */
function findPackageDirectory(packageName) {
  if (!packageDirectoriesByName.has(packageName)) {
    packageDirectoriesByName.set(packageName, lookUpPackageDirectory(packageName));
  }
  return packageDirectoriesByName.get(packageName);
}

function lookUpPackageDirectory(packageName) {
  const testPath = globalThis.expect?.getState?.().testPath;
  const startDirectories = testPath ? [path.dirname(testPath), process.cwd()] : [process.cwd()];

  for (const startDirectory of startDirectories) {
    for (let directory = startDirectory; ; directory = path.dirname(directory)) {
      if (readPackageName(directory) === packageName) {
        return fs.realpathSync(directory);
      }
      const dependencyDirectory = path.join(directory, 'node_modules', packageName);
      if (fs.existsSync(path.join(dependencyDirectory, 'package.json'))) {
        return fs.realpathSync(dependencyDirectory);
      }
      if (path.dirname(directory) === directory) {
        break;
      }
    }
  }
  return null;
}

function readPackageName(directory) {
  const packageJsonPath = path.join(directory, 'package.json');
  if (!fs.existsSync(packageJsonPath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')).name ?? null;
  } catch {
    return null;
  }
}

function getPackageMock(packageDirectory) {
  if (packageMocksByDirectory.has(packageDirectory)) {
    return packageMocksByDirectory.get(packageDirectory);
  }
  // Set before the mock loads, so a mock that requires its own package gets `null` instead of a loop.
  packageMocksByDirectory.set(packageDirectory, null);

  let mockPath;
  try {
    mockPath = require.resolve(path.join(packageDirectory, 'mocks', 'native'));
  } catch {
    return null;
  }
  const packageMock = createPackageMock(
    jest.requireActual(mockPath),
    readPackageName(packageDirectory)
  );
  packageMocksByDirectory.set(packageDirectory, packageMock);
  return packageMock;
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
    } else if (typeof value === 'function') {
      mockClassFunctions(value);
      packageMock[name] = value;
    } else {
      packageMock[name] = value;
    }
  }
  return packageMock;
}

/**
 * Replaces the functions of the class and its superclasses, up to the classes of expo-modules-core,
 * with mocks that call them. The class stays a class, so `new`, `instanceof` and `extends` work.
 */
function mockClassFunctions(mockClass) {
  const { EventEmitter, NativeModule, SharedObject, SharedRef } = globalThis.expo;
  const coreClasses = [EventEmitter, NativeModule, SharedObject, SharedRef];
  const isModule = mockClass.prototype instanceof NativeModule;

  for (
    let currentClass = mockClass;
    typeof currentClass === 'function' &&
    currentClass !== Function.prototype &&
    !coreClasses.includes(currentClass) &&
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

function isClass(value) {
  return (
    Function.prototype.toString.call(value).startsWith('class') ||
    Object.getOwnPropertyNames(value.prototype ?? {}).length > 1
  );
}

function createMockFunction(implementation, ownerName, key) {
  const mockFunction = jest.fn(implementation).mockName(`${ownerName}.${key}`);
  defaultImplementations.set(mockFunction, implementation);
  return mockFunction;
}

/**
 * Defines a property for each view, which creates the component the first time it's read, like native.
 * `views` is an array of view names, or an object with the `@JS` members of each view by its name.
 */
function defineViews(packageMock, views, packageName) {
  // Like native, the component is named like `ExpoNativeView.packageComponentName`.
  const componentNamePrefix = packageName.replace(/^@/, '').replace(/[^A-Za-z0-9]/g, '_');
  const entries = Array.isArray(views)
    ? views.map((viewName) => [viewName, undefined])
    : Object.entries(views);

  for (const [viewName, members] of entries) {
    Object.defineProperty(packageMock, viewName, {
      configurable: true,
      enumerable: true,
      get() {
        const component = globalThis.expo.__createNativeViewComponent(
          `${componentNamePrefix}_${viewName}`,
          viewName,
          {},
          {},
          mockViewMembers(members, viewName)
        );
        Object.defineProperty(packageMock, viewName, { enumerable: true, value: component });
        return component;
      },
    });
  }
}

function mockViewMembers(members, viewName) {
  if (!members || Object.keys(members).length === 0) {
    return undefined;
  }
  const mockedMembers = {};
  for (const [key, value] of Object.entries(members)) {
    mockedMembers[key] =
      typeof value === 'function' && !jest.isMockFunction(value)
        ? createMockFunction(value, viewName, key)
        : value;
  }
  return mockedMembers;
}

module.exports = {
  getNativeModuleMock,
  installNativePackageMocks,
  keepImplementationAfterReset,
  restoreDefaultImplementations,
};
