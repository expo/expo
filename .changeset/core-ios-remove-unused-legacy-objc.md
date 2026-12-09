---
'expo-modules-core': major
---

[iOS] Remove legacy Objective-C APIs that no Expo package uses:

- The `EXJavaScriptContextProvider` protocol. `EXReactNativeAdapter` doesn't provide it anymore, and `ExpoModulesCore.h` doesn't import `JavaScriptCore` anymore. Code that uses `JavaScriptCore` types must import `JavaScriptCore` itself.
- `EXReactNativeUserNotificationCenterProxy`. The module registry doesn't register a module for `EXUserNotificationCenterProxyInterface` by default anymore.
- `EXReactDelegateWrapper`, `EXLegacyModuleRegistry` (`LegacyModuleRegistry` in Swift), `EXFaceDetectorManagerInterface` and `EXFaceDetectorManagerProviderInterface`.
- The `getExportedModuleForName:`, `getExportedModuleOfClass:`, `getAllExportedModules` and `getAllSingletonModules` methods of `EXModuleRegistry`.
- The `getExportedMethods` and `callExportedMethod:withArguments:resolver:rejecter:` methods of `EXExportedModule`.
- The `EX_VIEW_PROPERTY` and `EX_PROPSETTERS_PREFIX` macros.
