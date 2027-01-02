# expo-dev-menu-interface

## 59.0.2

### Patch Changes

- [iOS] Catch C++ JSI exceptions in borrowed property, array, dictionary, tuple, and `forEachProperty` decoding so throwing getters and `Proxy` traps propagate as `JavaScriptError`. ([#55827](https://github.com/expo/expo/pull/55827) by [@alanjhughes](https://github.com/alanjhughes))

## 59.0.1

### Patch Changes

- [iOS] Publish prebuilt Debug and Release-stub iOS XCFrameworks in the npm package for Swift Package Manager prebuilds. ([#55631](https://github.com/expo/expo/pull/55631) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- [Android] Remove the unused `react-android`, `okhttp`, and `kotlinx-coroutines-core` dependencies. The Android module has no source code. ([#53040](https://github.com/expo/expo/pull/53040) by [@lukmccall](https://github.com/lukmccall))
- [iOS] Link `expo-dev-menu-interface` in Debug configurations only, like `expo-dev-menu` and `expo-dev-launcher`. ([#53879](https://github.com/expo/expo/pull/53879) by [@huntie](https://github.com/huntie))
- [iOS] Build from a checked-in Package.swift that the Expo SwiftPM plugin uses when the module is built from source. ([#53103](https://github.com/expo/expo/pull/53103) by [@chrfalch](https://github.com/chrfalch))

## 58.0.1

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
