# create-expo-nightly

## 0.7.2

### Patch Changes

- [iOS] Require `ios.useCocoaPods: false` to enable Swift Package Manager so only new projects created with `create-expo-app` use it by default, while existing projects keep CocoaPods until they opt in. ([#55690](https://github.com/expo/expo/pull/55690) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 0.7.1

### Patch Changes

- `--swiftpm` no longer writes `experiments.swiftPackageManager`, because Swift Package Manager is the default for iOS. ([#54389](https://github.com/expo/expo/pull/54389) by [@chrfalch](https://github.com/chrfalch))
- Precompile the Expo modules before prebuild when you use `--swiftpm`, because `expo prebuild` now sets up Swift Package Manager on macOS. `--no-install` now skips only the CocoaPods install. ([#55411](https://github.com/expo/expo/pull/55411) by [@chrfalch](https://github.com/chrfalch))

## 0.7.0

### Minor Changes

- Add the `--swiftpm` option, which sets up the iOS project with Swift Package Manager instead of CocoaPods. ([#54959](https://github.com/expo/expo/pull/54959) by [@chrfalch](https://github.com/chrfalch))

## 0.6.1

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
