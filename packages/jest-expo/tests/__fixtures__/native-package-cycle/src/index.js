const nativePackage = require('expo-modules-core').requireOptionalNative(
  'jest-expo-fixture-cycle-package'
);

exports.isAvailable = nativePackage != null;
