const { requireNativeModule, requireNativeViewManager } = require('expo-modules-core');

// jest-expo finds this file by the names of the modules in these calls.
exports.getLocalModule = () => requireNativeModule('LocalModule');
exports.getReplacedModule = () => requireNativeModule('ReplacedModule');
exports.getLocalDefinitionModule = () => requireNativeModule('LocalDefinitionModule');
exports.getLocalDefinitionView = () => requireNativeViewManager('LocalDefinitionModule');
