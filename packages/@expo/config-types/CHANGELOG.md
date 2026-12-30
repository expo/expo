# @expo/config-types

## 59.0.3

### Patch Changes

- [Android] Add the `updates.useReactNativeHttpClient` config option. It defaults to `true`, which keeps downloading updates with a client built from React Native's `OkHttpClientProvider`. Set it to `false` to download updates with a separate OkHttp client that does not inherit interceptors, certificate pinning, or other customizations installed through `OkHttpClientProvider.setOkHttpClientFactory`. ([#53414](https://github.com/expo/expo/pull/53414) by [@dustinsoftware](https://github.com/dustinsoftware))

## 59.0.2

### Patch Changes

- [iOS] Require `ios.useCocoaPods: false` to enable Swift Package Manager so only new projects created with `create-expo-app` use it by default, while existing projects keep CocoaPods until they opt in. ([#55690](https://github.com/expo/expo/pull/55690) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 59.0.1

### Patch Changes

- Add `ios.useCocoaPods` to the `IOS` type. ([#54389](https://github.com/expo/expo/pull/54389) by [@chrfalch](https://github.com/chrfalch))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 58.0.3

### Patch Changes

- Regenerate types from XDL schemas to include `experiments.chunking` ([#50536](https://github.com/expo/expo/pull/50536) by [@hassankhan](https://github.com/hassankhan))

## 58.0.2

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
