# Changelog

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- [Android] Remove the unused `androidx.appcompat:appcompat` dependency. ([#53040](https://github.com/expo/expo/pull/53040) by [@lukmccall](https://github.com/lukmccall))
- [iOS] Read the vertical bar edge from React Native's `StatusBar`. ([#54744](https://github.com/expo/expo/pull/54744) by [@alanjhughes](https://github.com/alanjhughes))
- [Web] Correctly resolve `expo-status-bar` to its web implementation. ([#54357](https://github.com/expo/expo/pull/54357) by [@hassankhan](https://github.com/hassankhan))
- [Web] Give `StatusBar` and its methods the same types on web as on Android and iOS. Before, a TypeScript 7 project that type checks with `moduleSuffixes: [".web", ""]` got an error for each `StatusBar` prop and method argument. ([#52926](https://github.com/expo/expo/pull/52926) by [@mozzius](https://github.com/mozzius))
- [iOS] Build from a checked-in Package.swift that the Expo SwiftPM plugin uses when the module is built from source. ([#53103](https://github.com/expo/expo/pull/53103) by [@chrfalch](https://github.com/chrfalch))

## 58.0.4

### Patch Changes

- Share one native read and listener across all `useVerticalBarEdgeIOS()` callers. ([#51996](https://github.com/expo/expo/pull/51996) by [@huntie](https://github.com/huntie))
- Add the `verticalBarBehaviorIOS` prop and `StatusBar.setVerticalBarBehaviorIOS()` to keep the status bar horizontal on devices such as iPhone Duo. ([#51928](https://github.com/expo/expo/pull/51928) by [@huntie](https://github.com/huntie))
- Add `StatusBar.getVerticalBarEdgeIOS()` and `useVerticalBarEdgeIOS()` to read the edge of the vertical bar that holds the status bar on devices such as iPhone Duo. ([#51927](https://github.com/expo/expo/pull/51927) by [@huntie](https://github.com/huntie))

## 58.0.3

### Patch Changes

- Bump precompiled artifacts due to ABI breakage in expo-modules-jsi@58.0.6. ([#50881](https://github.com/expo/expo/pull/50881) by [@kitten](https://github.com/kitten))

## 58.0.2

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 58.0.1 — 2026-09-21

_This version does not introduce any user-facing changes._

## 58.0.0 — 2026-09-10

_This version does not introduce any user-facing changes._

## 57.0.1 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 56.0.4 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.3 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.2 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.1 — 2026-05-05

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🛠 Breaking changes

- Removed `setStatusBarBackgroundColor`, `setStatusBarNetworkActivityIndicatorVisible`, `setStatusBarTranslucent` functions and `backgroundColor`, `networkActivityIndicatorVisible`, `translucent` props from `StatusBarProps`. ([#44196](https://github.com/expo/expo/pull/44196) by [@zoontek](https://github.com/zoontek))

### 🎉 New features

- Expose a typed config plugin function ([#44098](https://github.com/expo/expo/pull/44098) by [@zoontek](https://github.com/zoontek))
- Added config plugin for Android and iOS status bar configuration. ([#43968](https://github.com/expo/expo/pull/43968), [#44536](https://github.com/expo/expo/pull/44536) by [@zoontek](https://github.com/zoontek))

### 💡 Others

- Removed `androidStatusBar` config overwrite (for Expo Go sync). ([#44469](https://github.com/expo/expo/pull/44469) by [@zoontek](https://github.com/zoontek))
- Moved `setStatusBarStyle` and `setStatusBarHidden` to `StatusBar.setStyle` and `StatusBar.setHidden` static methods. The old named exports are still available but deprecated. ([#44172](https://github.com/expo/expo/pull/44172) by [@zoontek](https://github.com/zoontek))
- Removed `react-native-is-edge-to-edge` dependency. ([#44196](https://github.com/expo/expo/pull/44196) by [@zoontek](https://github.com/zoontek))

## 55.0.6 - 2026-05-05

_This version does not introduce any user-facing changes._

## 55.0.5 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.4 — 2026-02-25

### 💡 Others

- Deprecated and turned into no-ops the `backgroundColor`, `networkActivityIndicatorVisible` and `translucent` `StatusBar` props, as well as the `setStatusBarBackgroundColor`, `setStatusBarNetworkActivityIndicatorVisible` and `setStatusBarTranslucent` functions. ([#43276](https://github.com/expo/expo/pull/43276) by [@zoontek](https://github.com/zoontek))

## 55.0.3 — 2026-02-16

_This version does not introduce any user-facing changes._

## 55.0.2 — 2026-01-26

_This version does not introduce any user-facing changes._

## 55.0.1 — 2026-01-22

_This version does not introduce any user-facing changes._

## 55.0.0 — 2026-01-21

_This version does not introduce any user-facing changes._

## 3.0.9 - 2025-12-05

_This version does not introduce any user-facing changes._

## 3.0.8 — 2025-09-11

_This version does not introduce any user-facing changes._

## 3.0.7 — 2025-09-02

_This version does not introduce any user-facing changes._

## 3.0.6 — 2025-08-31

_This version does not introduce any user-facing changes._

## 3.0.5 — 2025-08-27

_This version does not introduce any user-facing changes._

## 3.0.4 — 2025-08-25

_This version does not introduce any user-facing changes._

## 3.0.3 — 2025-08-18

_This version does not introduce any user-facing changes._

## 3.0.2 — 2025-08-16

_This version does not introduce any user-facing changes._

## 3.0.1 — 2025-08-15

_This version does not introduce any user-facing changes._

## 3.0.0 — 2025-08-13

### 💡 Others

- Migrate to package exports ([#37298](https://github.com/expo/expo/pull/37298) by [@EvanBacon](https://github.com/EvanBacon))
- Remove `react-native-edge-to-edge` dependency ([#38768](https://github.com/expo/expo/pull/38768) by [@behenate](https://github.com/behenate))

## 2.2.3 — 2025-04-30

_This version does not introduce any user-facing changes._

## 2.2.2 — 2025-04-25

_This version does not introduce any user-facing changes._

## 2.2.1 — 2025-04-14

### 🎉 New features

- Support imperative functions from `SystemBars` when edge-to-edge is enabled. ([#36156](https://github.com/expo/expo/pull/36156) by [@behenate](https://github.com/behenate))

## 2.2.0 — 2025-04-11

### 🎉 New features

- Use react-native-edge-to-edge system bars when edge-to-edge is enabled ([#36087](https://github.com/expo/expo/pull/36087) by [@brentvatne](https://github.com/brentvatne))

## 2.1.0 — 2025-04-04

- Warn about potential edge-to-edge interferences. ([#34478](https://github.com/expo/expo/pull/34478) by [@zoontek](https://github.com/zoontek))

## 2.0.1 - 2025-01-10

_This version does not introduce any user-facing changes._

## 2.0.0 — 2024-10-22

### 🐛 Bug fixes

- Add missing `react`/`react-native` peer dependencies. ([#30573](https://github.com/expo/expo/pull/30573) by [@byCedric](https://github.com/byCedric))

### 💡 Others

- Minimize modules. ([#31088](https://github.com/expo/expo/pull/31088) by [@EvanBacon](https://github.com/EvanBacon))

## 1.12.1 — 2024-04-23

_This version does not introduce any user-facing changes._

## 1.12.0 — 2024-04-18

_This version does not introduce any user-facing changes._

## 1.11.1 - 2023-12-19

_This version does not introduce any user-facing changes._

## 1.11.0 — 2023-12-12

_This version does not introduce any user-facing changes._

## 1.10.0 — 2023-11-14

### 🐛 Bug fixes

- Made the `setStatusBarHidden` methods `animation` parameter optional to match the documentation. ([#23866](https://github.com/expo/expo/pull/23866) by [@DoctorJohn](https://github.com/DoctorJohn))

## 1.9.0 — 2023-10-17

### 💡 Others

- Ship untranspiled JSX to support custom handling of `jsx` and `createElement`. ([#24889](https://github.com/expo/expo/pull/24889) by [@EvanBacon](https://github.com/EvanBacon))

## 1.8.0 — 2023-09-15

### 💡 Others

- Reduce web bundle size. ([#24297](https://github.com/expo/expo/pull/24297) by [@EvanBacon](https://github.com/EvanBacon))

## 1.7.1 — 2023-08-02

_This version does not introduce any user-facing changes._

## 1.7.0 — 2023-07-28

### 🎉 New features

- Added support for `animated` property in `setStatusBarStyle`. ([#23408](https://github.com/expo/expo/pull/23408) by [@haikov](https://github.com/haikov))

## 1.6.0 — 2023-06-21

_This version does not introduce any user-facing changes._

## 1.5.0 — 2023-05-08

_This version does not introduce any user-facing changes._

## 1.4.4 — 2023-02-09

_This version does not introduce any user-facing changes._

## 1.4.3 — 2023-02-03

### 💡 Others

- On Android bump `compileSdkVersion` and `targetSdkVersion` to `33`. ([#20721](https://github.com/expo/expo/pull/20721) by [@lukmccall](https://github.com/lukmccall))

## 1.4.2 — 2022-11-02

_This version does not introduce any user-facing changes._

## 1.4.1 — 2022-10-25

_This version does not introduce any user-facing changes._

## 1.4.0 — 2022-07-07

_This version does not introduce any user-facing changes._

## 1.3.0 — 2022-04-18

_This version does not introduce any user-facing changes._

## 1.2.0 — 2021-12-03

_This version does not introduce any user-facing changes._

## 1.1.0 — 2021-09-09

_This version does not introduce any user-facing changes._

## 1.0.4 — 2021-03-10

_This version does not introduce any user-facing changes._

## 1.0.3 — 2020-11-17

_This version does not introduce any user-facing changes._

## 1.0.2 — 2020-06-25

### 🐛 Bug fixes

- Provide web fallback for styleToBarStyle in order to not produce a warning.
