// Reads the views of the module like a package of Expo Modules API 1.0.
const { requireNativeViewManager } = require('expo-modules-core');

module.exports = {
  DefaultView: requireNativeViewManager('ExampleModule'),
  ModuleView: requireNativeViewManager('ExampleModule', 'ExampleModuleView'),
};
