// A mock that imports a value from the code of its package, which reads the package.
const { isAvailable } = require('../src');

exports.ExampleModule = class ExampleModule extends globalThis.expo.NativeModule {
  isAvailable() {
    return isAvailable;
  }
};
