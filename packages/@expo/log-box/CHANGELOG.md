# Changelog

## 59.0.3

### Patch Changes

- [Internal] Remove unused React Native deep-import modules and type declarations, and reference `react-native` root types in `expo-dev-client`. ([#55599](https://github.com/expo/expo/pull/55599) by [@huntie](https://github.com/huntie))
- [Internal] Drop `RCTModalHostViewNativeComponent` and `LogBoxLog` deep `react-native/Libraries/*` imports from `logbox-rn-polyfill`. ([#55602](https://github.com/expo/expo/pull/55602) by [@huntie](https://github.com/huntie))

## 59.0.2

### Patch Changes

- Upgrade `react-native-web` and `babel-plugin-react-native-web` to 0.22.0. ([#55516](https://github.com/expo/expo/pull/55516) by [@zoontek](https://github.com/zoontek))

## 59.0.1

### Patch Changes

- Upgrade `react-native-web` and `babel-plugin-react-native-web` to 0.22.0-rc.1. ([#55274](https://github.com/expo/expo/pull/55274) by [@zoontek](https://github.com/zoontek))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Replace glob with filesystem directory listings. ([#52762](https://github.com/expo/expo/pull/52762) by [@kitten](https://github.com/kitten))
- Correctly resolve `@expo/log-box/lib` to its native implementation. ([#54434](https://github.com/expo/expo/pull/54434) by [@hassankhan](https://github.com/hassankhan))
- Remove the unused `com.google.android.material:material` dependency on Android. ([#52322](https://github.com/expo/expo/pull/52322) by [@lukmccall](https://github.com/lukmccall))
- Upgrade `react-native-web` and `babel-plugin-react-native-web` to 0.22.0-rc.0 (ESM only). `expo/types` now uses `react-native-web/types`. ([#53663](https://github.com/expo/expo/pull/53663) by [@zoontek](https://github.com/zoontek))
- [iOS] Read `EXPO_UNSTABLE_LOG_BOX`, `EXPO_DEVELOP_LOG_BOX` and `EXPO_DEBUG_LOG_BOX` from the `ExpoLogBoxSettings` package when built with SwiftPM. ([#54609](https://github.com/expo/expo/pull/54609) by [@chrfalch](https://github.com/chrfalch))
- Updated dependencies. ([#54302](https://github.com/expo/expo/pull/54302), [#55229](https://github.com/expo/expo/pull/55229))
  - @expo/dom-webview@59.0.0
  - @expo/log-box-utils@59.0.0

## 58.0.13

### Patch Changes

- Fix `window.ReactNativeWebView.injectedObjectJson is not a function` error in the log box WebView on Android and iOS. ([#51868](https://github.com/expo/expo/pull/51868) by [@krystofwoldrich-agent](https://github.com/krystofwoldrich-agent))

## 58.0.12

### Patch Changes

- [Internal] Bump `react-native-web` to `~0.21.4`. ([#51260](https://github.com/expo/expo/pull/51260) by [@zoontek](https://github.com/zoontek))
- Updated dependencies. ([#51185](https://github.com/expo/expo/pull/51185))
  - @expo/log-box-utils@58.0.2

## 58.0.11

### Patch Changes

- [Internal] Import React Native internals from `react-native/unstable-internals-do-not-use`. ([#50860](https://github.com/expo/expo/pull/50860) by [@huntie](https://github.com/huntie))

## 58.0.10

### Patch Changes

- Expand the call stack and show its code frame when every frame is collapsed, like React Native's LogBox. ([#50976](https://github.com/expo/expo/pull/50976) by [@ramonclaudio](https://github.com/ramonclaudio))

## 58.0.9

### Patch Changes

- [Internal] Bump `react-native-web` to `~0.21.3`. ([#50458](https://github.com/expo/expo/pull/50458) by [@hassankhan](https://github.com/hassankhan))

## 58.0.8

### Patch Changes

- [Android] Only enable LogBox WebView debugging in debuggable apps. ([#49529](https://github.com/expo/expo/pull/49529) by [@kosumic](https://github.com/kosumic))

## 58.0.7

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762))
  - @expo/dom-webview@58.0.2
  - @expo/log-box-utils@58.0.1

## 58.0.6 — 2026-09-28

_This version does not introduce any user-facing changes._

## 58.0.5 — 2026-09-25

### 🐛 Bug fixes

- [iOS] Fix `with-node.sh` ignoring the app's `NODE_BINARY` and `.xcode.env` when building without CocoaPods. ([#50084](https://github.com/expo/expo/pull/50084) by [@chrfalch](https://github.com/chrfalch))

## 58.0.4 — 2026-09-21

_This version does not introduce any user-facing changes._

## 58.0.3 — 2026-09-16

### 💡 Others

- [Internal] Drop `expo-modules-core` dependency ([#50228](https://github.com/expo/expo/pull/50228) by [@kitten](https://github.com/kitten))

## 58.0.2 — 2026-09-15

_This version does not introduce any user-facing changes._

## 58.0.1 — 2026-09-14

### 💡 Others

- Upgrade React Native to 0.88.0-rc.0 ([#49910](https://github.com/expo/expo/pull/49910) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 58.0.0 — 2026-09-10

### 🐛 Bug fixes

- Fix the web overlay bundle printing a `Deep imports from the 'react-native' package are deprecated` warning on every load. ([#47772](https://github.com/expo/expo/pull/47772) by [@ramonclaudio](https://github.com/ramonclaudio))
- Resolve development server requests from the URL the bundle was loaded from, instead of the default Metro address ([#48276](https://github.com/expo/expo/pull/48276) by [@kitten](https://github.com/kitten))
- Stop the iOS webview wrapper printing `Unknown message type` for DOM runtime messages that LogBox does not handle, matching Android. ([#48813](https://github.com/expo/expo/pull/48813) by [@kudo](https://github.com/Kudo))
- [ios] Fix LogBox not appearing for fatal errors reported from the JS thread ([#49056](https://github.com/expo/expo/pull/49056) by [@hassankhan](https://github.com/hassankhan))
- [Android] Explicitly enable `buildFeatures.buildConfig`, required by AGP 9. ([#47729](https://github.com/expo/expo/pull/47729) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- [iOS] Split the mixed Swift/Objective-C++ sources into `ExpoLogBox` and `ExpoLogBoxObjC` so the module can be built with Swift Package Manager, and add a `Package.swift` describing them. ([#47651](https://github.com/expo/expo/pull/47651) by [@chrfalch](https://github.com/chrfalch))
- Get the development server address from the loaded bundle. ([#48722](https://github.com/expo/expo/pull/48722) by [@ramonclaudio](https://github.com/ramonclaudio))

## 57.0.2 - 2026-07-29

_This version does not introduce any user-facing changes._

## 57.0.1 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.0 - 2026-06-25

### 🐛 Bug fixes

- Add missing `expo` peer dependency. ([#46950](https://github.com/expo/expo/pull/46950) by [@zoontek](https://github.com/zoontek))

## 56.0.13 - 2026-06-10

### 🐛 Bug fixes

- Preserve Error call stacks when capturing component stacks. ([#46584](https://github.com/expo/expo/pull/46584) by [@krystofwoldrich](https://github.com/krystofwoldrich))

## 56.0.12 — 2026-05-20

_This version does not introduce any user-facing changes._

## 56.0.11 — 2026-05-19

_This version does not introduce any user-facing changes._

## 56.0.10 — 2026-05-15

_This version does not introduce any user-facing changes._

## 56.0.9 — 2026-05-13

_This version does not introduce any user-facing changes._

## 56.0.8 — 2026-05-13

_This version does not introduce any user-facing changes._

## 56.0.7 — 2026-05-11

_This version does not introduce any user-facing changes._

## 56.0.6 — 2026-05-08

### 🐛 Bug fixes

- Fix error overlay footer overlapping content by using fixed positioning and adding bottom padding. ([#45526](https://github.com/expo/expo/pull/45526) by [@EvanBacon](https://github.com/EvanBacon))

## 56.0.5 — 2026-05-07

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

- Bumped minimum iOS/tvOS version to 16.4, macOS to 13.4. ([#43296](https://github.com/expo/expo/pull/43296) by [@tsapeta](https://github.com/tsapeta))

### 💡 Others

- Stop @expo/log-box from rebuilding on every pnpm install ([#44330](https://github.com/expo/expo/pull/44330) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### ⚠️ Notices

- Added support for React Native 0.84.x. ([#43018](https://github.com/expo/expo/pull/43018) by [@chrfalch](https://github.com/chrfalch))

## 55.0.12 - 2026-05-05

_This version does not introduce any user-facing changes._

## 55.0.11 - 2026-04-21

### 💡 Others

- Use `OkHttpClientProvider` instead of raw `OkHttpClient` ([#44416](https://github.com/expo/expo/pull/44416)) by [@cortinico](https://github.com/cortinico) ([#44416](https://github.com/expo/expo/pull/44416) by [@cortinico](https://github.com/cortinico))

## 55.0.10 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.9 - 2026-04-02

### 🐛 Bug fixes

- Add native no-op for `renderInShadowRoot` to avoid `react-dom` resolution errors on native platforms. ([#43893](https://github.com/expo/expo/issues/43893)) ([#44190](https://github.com/expo/expo/pull/44190) by [@mvincentong](https://github.com/mvincentong))

## 55.0.8 - 2026-03-27

_This version does not introduce any user-facing changes._

## 55.0.7 — 2026-02-16

### 🐛 Bug fixes

- Add missing `Content-Type: application/json` to `/symbolicate` requests ([#43074](https://github.com/expo/expo/pull/43074) by [@kitten](https://github.com/kitten))

## 55.0.6 — 2026-02-08

### 🐛 Bug fixes

- Migrate away from react-native-web to fix styles in SPA output. ([#42853](https://github.com/expo/expo/pull/42853) by [@EvanBacon](https://github.com/EvanBacon))

## 55.0.5 — 2026-02-03

_This version does not introduce any user-facing changes._

## 55.0.4 — 2026-02-03

### 🐛 Bug fixes

- Drop `react-native-web` and `react-dom` peers ([#42728](https://github.com/expo/expo/pull/42728) by [@kitten](https://github.com/kitten))

## 55.0.3 — 2026-01-27

### 🐛 Bug fixes

- absolute position web content to prevent modifying body layout. ([#42565](https://github.com/expo/expo/pull/42565) by [@EvanBacon](https://github.com/EvanBacon))

## 55.0.2 — 2026-01-26

_This version does not introduce any user-facing changes._

## 55.0.1 — 2026-01-22

_This version does not introduce any user-facing changes._

## 55.0.0 — 2026-01-21

### 🎉 New features

- Add error overlay for Expo apps (initial release) ([#39958](https://github.com/expo/expo/pull/39958) by [@krystofwoldrich](https://github.com/krystofwoldrich))

### 🐛 Bug fixes

- Fix missing backdrop blur on Web ([#40737](https://github.com/expo/expo/pull/40737) by [@krystofwoldrich](https://github.com/krystofwoldrich))

### ⚠️ Notices

- Added support for React Native 0.83.x. ([#41564](https://github.com/expo/expo/pull/41564) by [@gabrieldonadel](https://github.com/gabrieldonadel))
