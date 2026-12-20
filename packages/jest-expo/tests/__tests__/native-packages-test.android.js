const path = require('path');

const FIXTURE_PACKAGE_NAME = 'jest-expo-fixture-native-package';

// The package's own tests run from the package folder. It's not a mock function, because the tests reset them.
process.cwd = () => path.join(__dirname, '../__fixtures__/native-package');

const { requireOptionalNative } = require('expo-modules-core');

describe('package mocks of Expo Modules API 2.0 on Android', () => {
  it('has no packages, like native', () => {
    expect(requireOptionalNative(FIXTURE_PACKAGE_NAME)).toBeNull();
  });

  it('returns the module from the package mock from requireNativeModule', async () => {
    const ExampleModule = require('../__fixtures__/native-package/src/ExampleModule');

    expect(ExampleModule).toBeInstanceOf(globalThis.expo.NativeModule);
    expect(ExampleModule.isAvailable()).toBe(true);
    await expect(ExampleModule.readAsync('key')).resolves.toBeNull();
    expect(ExampleModule.readAsync).toHaveBeenCalledWith('key');
  });

  it('returns the views of the module from requireNativeViewManager', () => {
    const ExampleModule = require('../__fixtures__/native-package/src/ExampleModule');
    const { ModuleView } = require('../__fixtures__/native-package/src/views');

    expect(ModuleView).toBe(ExampleModule.ExampleModuleView);
  });
});
