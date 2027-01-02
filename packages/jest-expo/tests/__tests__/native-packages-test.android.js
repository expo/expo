const path = require('path');

const FIXTURES_DIRECTORY = path.join(__dirname, '../__fixtures__');
const FIXTURE_PACKAGE_NAME = 'jest-expo-fixture-native-package';

// The tests of a package run from its folder. It's not a mock function, because the tests reset them.
let currentDirectory = path.join(FIXTURES_DIRECTORY, 'native-package');
process.cwd = () => currentDirectory;

const { requireNative, requireOptionalNative } = require('expo-modules-core');

describe('package mocks of Expo Modules API 2.0 on Android', () => {
  beforeEach(() => {
    currentDirectory = path.join(FIXTURES_DIRECTORY, 'native-package');
    jest.clearAllMocks();
  });

  it('returns a package object with only the modules', () => {
    const nativePackage = requireNative(FIXTURE_PACKAGE_NAME);

    expect(Object.keys(nativePackage)).toEqual(['ExampleModule']);
    expect(nativePackage.ExampleSession).toBeUndefined();
    expect(nativePackage.ExampleView).toBeUndefined();
    expect(requireOptionalNative(FIXTURE_PACKAGE_NAME)).toBe(nativePackage);
    expect(FIXTURE_PACKAGE_NAME in globalThis.expo.packages).toBe(true);
  });

  it('returns the module of the package from requireNativeModule', async () => {
    const { ExampleModule } = requireNative(FIXTURE_PACKAGE_NAME);

    expect(require('../__fixtures__/native-package/src/ExampleModule')).toBe(ExampleModule);
    expect(ExampleModule).toBeInstanceOf(globalThis.expo.NativeModule);
    expect(ExampleModule.isAvailable()).toBe(true);
    await expect(ExampleModule.readAsync('key')).resolves.toBeNull();
    expect(ExampleModule.readAsync).toHaveBeenCalledWith('key');
  });

  it('has no package when the Android modules use the definition DSL', () => {
    currentDirectory = path.join(FIXTURES_DIRECTORY, 'native-package-android-definition');
    const packageName = 'jest-expo-fixture-native-package-android-definition';

    expect(requireOptionalNative(packageName)).toBeNull();
    expect(packageName in globalThis.expo.packages).toBe(false);
    expect(() => requireNative(packageName)).toThrow('lists modules in `android.modules`');
    expect(require('../__fixtures__/native-package-android-definition/src').isAvailable()).toBe(
      true
    );
  });

  it('has no package without modules', () => {
    currentDirectory = path.join(FIXTURES_DIRECTORY, 'native-package-views');
    const packageName = 'jest-expo-fixture-native-package-views';

    expect(requireOptionalNative(packageName)).toBeNull();
    expect(() => requireNative(packageName)).toThrow('the package object has only modules');
  });

  it('has no package that does not support Android, and does not load its mock', () => {
    // The mock of this package throws when it loads.
    currentDirectory = path.join(FIXTURES_DIRECTORY, 'native-package-broken');
    const packageName = 'jest-expo-fixture-broken-package';

    expect(requireOptionalNative(packageName)).toBeNull();
    expect(() => requireNative(packageName)).toThrow("doesn't have 'android' in `platforms`");
  });

  it('has no views of a package without a mock', () => {
    expect(requireOptionalNative('expo-live-photo')).toBeNull();
  });

  it('loads the mock that the package has only for Android', () => {
    currentDirectory = path.join(FIXTURES_DIRECTORY, 'native-package-android');

    const { AndroidModule } = requireNative('jest-expo-fixture-native-package-android');

    expect(AndroidModule.getSource()).toBe('android');
    expect(AndroidModule.getSource).toHaveBeenCalledTimes(1);
  });

  it('uses a package that the test assigns to expo.packages', () => {
    const nativePackage = requireNative(FIXTURE_PACKAGE_NAME);
    const customPackage = {};

    globalThis.expo.packages[FIXTURE_PACKAGE_NAME] = customPackage;
    expect(requireNative(FIXTURE_PACKAGE_NAME)).toBe(customPackage);
    delete globalThis.expo.packages[FIXTURE_PACKAGE_NAME];
    expect(requireNative(FIXTURE_PACKAGE_NAME)).toBe(nativePackage);
  });

  it('gives the default implementations back after jest.resetAllMocks()', () => {
    jest.resetAllMocks();
    expect(requireNative(FIXTURE_PACKAGE_NAME).ExampleModule.isAvailable()).toBeUndefined();
  });

  it('has the default implementations in the next test', () => {
    expect(requireNative(FIXTURE_PACKAGE_NAME).ExampleModule.isAvailable()).toBe(true);
  });
});
