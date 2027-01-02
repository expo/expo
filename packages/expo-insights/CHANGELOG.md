# expo-insights

## 59.0.2

### Patch Changes

- Updated dependencies. ([#55827](https://github.com/expo/expo/pull/55827))
  - expo-eas-client@59.0.1

## 59.0.1

### Patch Changes

- [iOS] Read one constant of the app context without computing all of the constants. The embedded app config is now read and parsed only once. `expo-insights`, `expo-observe` and `expo-task-manager` no longer compute the list of system fonts and the other constants that they don't use. ([#55708](https://github.com/expo/expo/pull/55708) by [@tsapeta](https://github.com/tsapeta))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- [iOS] Add a checked-in Package.swift so that the Expo SwiftPM plugin builds the module directly from it. ([#54552](https://github.com/expo/expo/pull/54552) by [@chrfalch](https://github.com/chrfalch))
- Updated dependencies. ([#54302](https://github.com/expo/expo/pull/54302), [#54362](https://github.com/expo/expo/pull/54362), [#53894](https://github.com/expo/expo/pull/53894), [#53998](https://github.com/expo/expo/pull/53998), [#54328](https://github.com/expo/expo/pull/54328), [#55010](https://github.com/expo/expo/pull/55010), [#55229](https://github.com/expo/expo/pull/55229))
  - expo-eas-client@59.0.0

## 58.0.11

### Patch Changes

- Bump precompiled artifacts due to ABI breakage in expo-modules-jsi@58.0.6. ([#50881](https://github.com/expo/expo/pull/50881) by [@kitten](https://github.com/kitten))

## 58.0.10

### Patch Changes

- Updated dependencies. ([#50734](https://github.com/expo/expo/pull/50734))
  - expo-eas-client@58.0.2

## 58.0.9

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762))
  - expo-eas-client@58.0.1
