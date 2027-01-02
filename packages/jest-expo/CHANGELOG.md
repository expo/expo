# Changelog

## 59.0.4

### Patch Changes

- Remove the hand-written mock of the `ExpoUI` module and the views of `@expo/ui`, which now has its own mocks in `mocks/native`. `requireNativeModule('ExpoUI')` now returns the module only in the code of `@expo/ui`. Other code gets it from `requireOptionalNative('@expo/ui')` on iOS. Like native, `requireOptionalNative('@expo/ui')` now returns `null` on Android. ([#55851](https://github.com/expo/expo/pull/55851) by [@tsapeta](https://github.com/tsapeta))

## 59.0.3

### Patch Changes

- Mock the views that `expo-clipboard` reads from its package object (`expo.packages['expo-clipboard']`). ([#55758](https://github.com/expo/expo/pull/55758) by [@tsapeta](https://github.com/tsapeta))
- Load the mocks of Expo Modules API 2.0 packages from their `mocks/native` file. On iOS, `requireNative` and `requireOptionalNative` return a package object with the mocked modules, shared object classes and views. On iOS and Android, `requireNativeModule` from the code of these packages returns the same modules. Tests of packages that have this file now get working mocks, where `requireNative` threw before. For a package without this file, the error of `requireNative` tells how to add a mock. Jest's `resetMocks` option no longer removes the default implementations of these mocks, or the host components of views that a test reads for the first time. ([#55846](https://github.com/expo/expo/pull/55846) by [@tsapeta](https://github.com/tsapeta))

## 59.0.2

### Patch Changes

- Fixed a failure to load the Jest configuration when `chalk` is unavailable. ([#55542](https://github.com/expo/expo/pull/55542) by [@kitten](https://github.com/kitten))

## 59.0.1

### Patch Changes

- Regenerated the native module mocks for SDK 59. ([#55263](https://github.com/expo/expo/pull/55263) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Upgrade React Native to 0.88.1. ([#52403](https://github.com/expo/expo/pull/52403) by [@intergalacticspacehighway](https://github.com/intergalacticspacehighway))
- Mock the views that `@expo/ui` reads from its package object (`expo.packages['@expo/ui']`). ([#53866](https://github.com/expo/expo/pull/53866) by [@tsapeta](https://github.com/tsapeta))
- Mock the `ObservableState` and `WorkletCallback` classes of `@expo/ui`. Before, tests that rendered a component using `useNativeState` or `withAnimation`, such as `PagerView`, failed with `ExpoUI.ObservableState is not a constructor`. ([#53569](https://github.com/expo/expo/pull/53569) by [@expo-bot](https://github.com/expo-bot))
- Initialize `globalThis.expo.packages` before registering the `@expo/ui` package mock so the preset does not throw when used with an older `expo-modules-core`. ([#54514](https://github.com/expo/expo/pull/54514) by [@tsapeta](https://github.com/tsapeta))
- Mock the views that `expo-live-photo` reads from its package object (`expo.packages['expo-live-photo']`), and remove the mocks of the `ExpoLivePhoto` module, which no longer exists. ([#54801](https://github.com/expo/expo/pull/54801) by [@tsapeta](https://github.com/tsapeta))
- Mock the copy of `expo-modules-core` that `expo` resolves, so a second copy elsewhere in `node_modules` is not left unmocked. ([#53296](https://github.com/expo/expo/pull/53296) by [@maschwenk](https://github.com/maschwenk))
- Mock the `AssetRegistry` that `import { AssetRegistry } from 'react-native'` returns, so `expo-asset` and `@expo/vector-icons` no longer fail with `Module "1" is missing from the asset registry`. ([#52048](https://github.com/expo/expo/pull/52048) by [@expo-bot](https://github.com/expo-bot))
- Make `addListener` on generated native module mocks register the listener and return a subscription with `remove()`, so `expo-notifications` `setNotificationHandler()` no longer throws `handleSubscription.remove is not a function`. ([#53298](https://github.com/expo/expo/pull/53298) by [@abhiramshaji-cyber](https://github.com/abhiramshaji-cyber))
- Add `setConsent` to the `ExpoObserve` mock. ([#53710](https://github.com/expo/expo/pull/53710) by [@Ubax](https://github.com/Ubax))
- Added mocks for the pedometer Recording API functions. ([#35652](https://github.com/expo/expo/pull/35652) by [@Krisztiaan](https://github.com/Krisztiaan))
- Replace the `@react-native/jest-preset` Babel transform when React Native 0.89 sets it to a resolved `babel-jest` path. ([#52979](https://github.com/expo/expo/pull/52979) by [@intergalacticspacehighway](https://github.com/intergalacticspacehighway))
- Add `canUseDeviceCredentialsAuthentication` to the `ExpoSecureStore` mock. ([#41409](https://github.com/expo/expo/pull/41409) by [@JakubKorytko](https://github.com/JakubKorytko))
- Mock `addListener` and `removeListeners` on `StatusBarManager`, so components that use React Native's `useVerticalBarEdgeIOS` render in tests. ([#53898](https://github.com/expo/expo/pull/53898) by [@huntie](https://github.com/huntie))
- Add the native mock for `Notifications.setNotificationCategoriesAsync`. ([#40132](https://github.com/expo/expo/pull/40132) by [@vonovak](https://github.com/vonovak))

## 58.0.12

### Patch Changes

- Skip Jest's own stack frames when looking up native module mocks. On Jest 30 this lookup reread Jest's runtime source for every native module and slowed down test runs. ([#51778](https://github.com/expo/expo/pull/51778) by [@expo-bot](https://github.com/expo-bot))

## 58.0.11

### Patch Changes

- Upgrade React Native to 0.88.0. ([#51613](https://github.com/expo/expo/pull/51613) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 58.0.10

### Patch Changes

- Accept `jest@^29` again as a peer dependency. ([#51462](https://github.com/expo/expo/pull/51462) by [@hassankhan](https://github.com/hassankhan))

## 58.0.9

### Patch Changes

- Remove the internal-only `expo-source` export condition. ([#51215](https://github.com/expo/expo/pull/51215) by [@kitten](https://github.com/kitten))
- Remapped `import.meta.url` under Jest to the module's `file://` URL. `jest-expo` now reports `bundler: 'jest'` to Babel. ([#51110](https://github.com/expo/expo/pull/51110) by [@abappi19](https://github.com/abappi19))

## 58.0.8

### Patch Changes

- [Internal] Import React Native internals from `react-native/unstable-internals-do-not-use`. ([#50860](https://github.com/expo/expo/pull/50860) by [@huntie](https://github.com/huntie))

## 58.0.7

### Patch Changes

- Upgrade to Jest 30 and declare `jest@^30` as a peer dependency. ([#50427](https://github.com/expo/expo/pull/50427) by [@hassankhan](https://github.com/hassankhan))
- Preserve the base preset's `moduleNameMapper` entries in web and Node presets. ([#50444](https://github.com/expo/expo/pull/50444) by [@joernroeder](https://github.com/joernroeder))
- Bump `lodash` to `^4.18.1`. ([#50391](https://github.com/expo/expo/pull/50391) by [@hassankhan](https://github.com/hassankhan))

## 58.0.6

### Patch Changes

- [Internal] Replace `react-test-renderer` with `test-renderer` for `@testing-library/react-native` v14 compatibility. ([#50686](https://github.com/expo/expo/pull/50686) by [@hassankhan](https://github.com/hassankhan))

## 58.0.5

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 58.0.4 — 2026-09-28

_This version does not introduce any user-facing changes._

## 58.0.3 — 2026-09-21

_This version does not introduce any user-facing changes._

## 58.0.2 — 2026-09-15

_This version does not introduce any user-facing changes._

## 58.0.1 — 2026-09-14

### 💡 Others

- Upgrade React Native to 0.88.0-rc.0 ([#49910](https://github.com/expo/expo/pull/49910) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 58.0.0 — 2026-09-10

### 🛠 Breaking changes

- Align `jest-expo` Babel options for all platforms with `resolveBabelOptions` output

### 🐛 Bug fixes

- Support React Native 0.87's `react-native/asset-registry`. ([#47729](https://github.com/expo/expo/pull/47729) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Keep the upstream React Native `moduleNameMapper` entries in the iOS and Android presets, so React Native 0.87's `react-native/setup-env` mock resolves. ([#47729](https://github.com/expo/expo/pull/47729) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 57.0.3 - 2026-07-29

_This version does not introduce any user-facing changes._

## 57.0.2 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 56.0.5 - 2026-06-10

_This version does not introduce any user-facing changes._

## 56.0.4 — 2026-05-20

### 🎉 New features

- Align `jest-expo`'s Babel config loading with `@expo/metro-config` changes ([#45968](https://github.com/expo/expo/pull/45968) by [@kitten](https://github.com/kitten))

## 56.0.3 — 2026-05-15

_This version does not introduce any user-facing changes._

## 56.0.2 — 2026-05-13

_This version does not introduce any user-facing changes._

## 56.0.1 — 2026-05-13

### 🐛 Bug fixes

- Switch from `react-native/jest-preset` to `@react-native/jest-preset` ([#45699](https://github.com/expo/expo/pull/45699) by [@kitten](https://github.com/kitten))

### 💡 Others

- Bump to `react-server-dom-webpack@~19.0.6` ([#45645](https://github.com/expo/expo/pull/45645) by [@kitten](https://github.com/kitten))

## 56.0.0 — 2026-05-05

### 🐛 Bug fixes

- Add missing `expo-modules-core` dependency. ([#44874](https://github.com/expo/expo/pull/44874) by [@zoontek](https://github.com/zoontek))
- Add `@react-native/babel-preset` to ignored transform patterns, since it's part of the transformer pipeline ([#44152](https://github.com/expo/expo/pull/44152) by [@kitten](https://github.com/kitten))

### 💡 Others

- Drop expo dependencies from `jest-expo` to prevent cycles ([#45048](https://github.com/expo/expo/pull/45048) by [@kitten](https://github.com/kitten))
- Fixed `expo/fetch` testing. ([#44987](https://github.com/expo/expo/pull/44987) by [@kudo](https://github.com/kudo))

### ⚠️ Notices

- Added support for React Native 0.84.x. ([#43018](https://github.com/expo/expo/pull/43018) by [@chrfalch](https://github.com/chrfalch))

## 55.0.17 - 2026-05-05

_This version does not introduce any user-facing changes._

## 55.0.16 - 2026-04-13

_This version does not introduce any user-facing changes._

## 55.0.15 - 2026-04-09

_This version does not introduce any user-facing changes._

## 55.0.14 - 2026-04-07

_This version does not introduce any user-facing changes._

## 55.0.13 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.12 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.11 - 2026-03-19

_This version does not introduce any user-facing changes._

## 55.0.10 - 2026-03-17

_This version does not introduce any user-facing changes._

## 55.0.9 — 2026-02-25

_This version does not introduce any user-facing changes._

## 55.0.8 — 2026-02-20

_This version does not introduce any user-facing changes._

## 55.0.7 — 2026-02-20

### 🐛 Bug fixes

- Fix `expo-file-system` mock to target `expo-file-system/legacy` instead of replacing the entire module, and preserve prototype chains for native module class mocks. ([#43005](https://github.com/expo/expo/pull/43005) by [@aleqsio](https://github.com/aleqsio))

## 55.0.6 — 2026-02-03

_This version does not introduce any user-facing changes._

## 55.0.5 — 2026-01-27

### 💡 Others

- Bump `react-server-dom-webpack` ([#42570](https://github.com/expo/expo/pull/42570) by [@vonovak](https://github.com/vonovak))

## 55.0.4 — 2026-01-26

_This version does not introduce any user-facing changes._

## 55.0.3 — 2026-01-23

_This version does not introduce any user-facing changes._

## 55.0.2 — 2026-01-22

_This version does not introduce any user-facing changes._

## 55.0.1 — 2026-01-22

_This version does not introduce any user-facing changes._

## 55.0.0 — 2026-01-21

### 💡 Others

- Improve local mock lookup. ([#39743](https://github.com/expo/expo/pull/39743) by [@aleqsio](https://github.com/aleqsio))
- Remove `experiments.reactCanary` support in favor of built-in React +19.1 support. ([#40386](https://github.com/expo/expo/pull/40386) by [@EvanBacon](https://github.com/EvanBacon))
- Fixed check-packages error on Windows. ([#41194](https://github.com/expo/expo/pull/41194) by [@kudo](https://github.com/kudo))
- Switch `react-server-dom-webpack` to optional peer dependency ([#41379](https://github.com/expo/expo/pull/41379) by [@kitten](https://github.com/kitten))
- Bump `react-server-dom-webpack` ([#41574](https://github.com/expo/expo/pull/41574) by [@kitten](https://github.com/kitten)) ([#41589](https://github.com/expo/expo/pull/41589) by [@kitten](https://github.com/kitten))

### ⚠️ Notices

- Added support for React Native 0.82.x. ([#39678](https://github.com/expo/expo/pull/39678) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 54.0.13 - 2025-10-21

_This version does not introduce any user-facing changes._

## 54.0.12 - 2025-09-18

### 🐛 Bug fixes

- Simplify `transformIgnorePatterns` to avoid unnecessary transforms and remove legacy packages. ([#39807](https://github.com/expo/expo/pull/39807) by [@byCedric](https://github.com/byCedric))

## 54.0.11 — 2025-09-12

### 🐛 Bug fixes

- Add missing trailing `/` to `transformIgnorePatterns` resolving pnpm isolated modules paths. ([#39605](https://github.com/expo/expo/pull/39605) by [@byCedric](https://github.com/byCedric))

## 54.0.10 — 2025-09-10

_This version does not introduce any user-facing changes._

## 54.0.9 — 2025-09-10

### 💡 Others

- Remove dependency on `find-up` ([#39470](https://github.com/expo/expo/pull/39470) by [@kitten](https://github.com/kitten))

## 54.0.8 — 2025-09-04

### 💡 Others

- Change `ExpoLiquidGlassConstants` to `ExpoGlassEffect` in expoModules mocks ([#39349](https://github.com/expo/expo/pull/39349) by [@Ubax](https://github.com/Ubax))

## 54.0.7 — 2025-09-02

### 💡 Others

- Add `ExpoLiquidGlassConstants` to expoModules mocks ([#39333](https://github.com/expo/expo/pull/39333) by [@Ubax](https://github.com/Ubax))

## 54.0.6 — 2025-08-31

_This version does not introduce any user-facing changes._

## 54.0.5 — 2025-08-28

_This version does not introduce any user-facing changes._

## 54.0.4 — 2025-08-26

_This version does not introduce any user-facing changes._

## 54.0.3 — 2025-08-25

_This version does not introduce any user-facing changes._

## 54.0.2 — 2025-08-21

_This version does not introduce any user-facing changes._

## 54.0.1 — 2025-08-16

_This version does not introduce any user-facing changes._

## 54.0.0 — 2025-08-13

### 🐛 Bug fixes

- Mock Expo's default async-require messaging socket. ([#37524](https://github.com/expo/expo/pull/37524) by [@byCedric](https://github.com/byCedric))

### 💡 Others

- Change the `global.expo` polyfill to work with package exports and be more explicit. ([#37588](https://github.com/expo/expo/pull/37588) by [@EvanBacon](https://github.com/EvanBacon))
- add experimental link preview ([#37336](https://github.com/expo/expo/pull/37336) by [@Ubax](https://github.com/Ubax))
- Add ExpoFont to ignorelist. ([#37736](https://github.com/expo/expo/pull/37736) by [@aleqsio](https://github.com/aleqsio))
- Update mocks for SDK54. ([#38679](https://github.com/expo/expo/pull/38679) by [@alanjhughes](https://github.com/alanjhughes))

## 53.0.9 - 2025-07-03

_This version does not introduce any user-facing changes._

## 53.0.8 - 2025-07-01

_This version does not introduce any user-facing changes._

## 53.0.7 - 2025-06-06

_This version does not introduce any user-facing changes._

## 53.0.6 - 2025-06-04

### 🐛 Bug fixes

- Fix `requireOptionalNativeModule` throwing error if mock is missing. ([#36839](https://github.com/expo/expo/pull/36839) by [@aleqsio](https://github.com/aleqsio))

### 💡 Others

- Fix ES6 import syntax inconsistency in setup.js by converting to CommonJS require. ([#37240](https://github.com/expo/expo/pull/37240) by [@huextrat](https://github.com/huextrat))
- Rework mock generation for expo modules. ([#36677](https://github.com/expo/expo/pull/36677) by [@aleqsio](https://github.com/aleqsio))

## 53.0.5 — 2025-05-06

_This version does not introduce any user-facing changes._

## 53.0.4 — 2025-05-02

### 🐛 Bug fixes

- Add ExpoFontUtils mock ([#36585](https://github.com/expo/expo/pull/36585) by [@brentvatne](https://github.com/brentvatne))

## 53.0.3 — 2025-05-01

_This version does not introduce any user-facing changes._

## 53.0.2 — 2025-04-30

_This version does not introduce any user-facing changes._

## 53.0.1 — 2025-04-28

### 🎉 New features

- add web stream API support globally on native ([#36407](https://github.com/expo/expo/pull/36407) by [@EvanBacon](https://github.com/EvanBacon))

## 53.0.0 — 2025-04-25

_This version does not introduce any user-facing changes._

## 53.0.0-preview.3 — 2025-04-14

_This version does not introduce any user-facing changes._

## 53.0.0-preview.2 — 2025-04-11

_This version does not introduce any user-facing changes._

## 53.0.0-preview.1 — 2025-04-08

_This version does not introduce any user-facing changes._

## 53.0.0-preview.0 — 2025-04-04

### 🛠 Breaking changes

- upgrade RN to 0.78 ([#35050](https://github.com/expo/expo/pull/35050) by [@vonovak](https://github.com/vonovak))

### 🐛 Bug fixes

- Drop `fbemitter` in favor of internal logic. ([#35318](https://github.com/expo/expo/pull/35319) by [@kitten](https://github.com/kitten)
- Update mocks to for esm exports. ([#35574](https://github.com/expo/expo/pull/35574) by [@alanjhughes](https://github.com/alanjhughes))

## 52.0.6 - 2025-03-11

### 🐛 Bug fixes

- Fixed jest error from `FormData`. ([#35162](https://github.com/expo/expo/pull/35162) by [@WoLewicki](https://github.com/WoLewicki))

## 52.0.5 - 2025-02-21

_This version does not introduce any user-facing changes._

## 52.0.4 - 2025-02-14

_This version does not introduce any user-facing changes._

## 52.0.3 - 2025-01-10

_This version does not introduce any user-facing changes._

## 52.0.2 — 2024-11-15

### 🐛 Bug fixes

- Fixed error when `babel.config.js` is not existed. ([#32942](https://github.com/expo/expo/pull/32942) by [@kudo](https://github.com/kudo))

## 52.0.1 — 2024-11-14

_This version does not introduce any user-facing changes._

## 52.0.0 — 2024-11-11

### 🐛 Bug fixes

- Update transform ignore patterns to replace deprecated Sentry SDK with current one. ([#32528](https://github.com/expo/expo/pull/32528) by [@KoenCa](https://github.com/KoenCa))

## 52.0.0-preview.4 — 2024-11-05

### 💡 Others

- Add mocks for internal native methods in splash screen ([#32610](https://github.com/expo/expo/pull/32610) by [@brentvatne](https://github.com/brentvatne))

## 52.0.0-preview.3 — 2024-10-31

### 💡 Others

- Update SplashScreen api to add `hide` method. ([#32484](https://github.com/expo/expo/pull/32484) by [@alanjhughes](https://github.com/alanjhughes))

## 52.0.0-preview.2 — 2024-10-29

### 🐛 Bug fixes

- Fix mocking for requireOptionalNativeModule. ([#32412](https://github.com/expo/expo/pull/32412) by [@aleqsio](https://github.com/aleqsio))

## 52.0.0-preview.1 — 2024-10-24

_This version does not introduce any user-facing changes._

## 52.0.0-preview.0 — 2024-10-22

### 🎉 New features

- Add experimental `jest-expo/rsc` preset for testing React Server Components. ([#29404](https://github.com/expo/expo/pull/29404) by [@EvanBacon](https://github.com/EvanBacon))
- Load view mocks included in packages. ([#28157](https://github.com/expo/expo/pull/28157) by [@aleqsio](https://github.com/aleqsio))

### 🐛 Bug fixes

- Fix snapshot writing for RSC. ([#30589](https://github.com/expo/expo/pull/30589) by [@EvanBacon](https://github.com/EvanBacon))
- Fixes jest spitting console error caused by ref stubbing. ([#29420](https://github.com/expo/expo/pull/29420) by [@aleqsio](https://github.com/aleqsio))
- Avoid adding typescript wildcard paths as jest module mapping. ([#29836](https://github.com/expo/expo/pull/29836) by [@byCedric](https://github.com/byCedric))
- Add missing `fbemitter` dependency and `expo`/`react-native` peer dependencies. ([#30573](https://github.com/expo/expo/pull/30573) by [@byCedric](https://github.com/byCedric))

### 💡 Others

- Mock files from the `src` folder instead of `build`. ([#29702](https://github.com/expo/expo/pull/29702) by [@tsapeta](https://github.com/tsapeta))
- Rewrite experimental `jest-expo/rsc` matchers to Jest only matchers. ([#30710](https://github.com/expo/expo/pull/30710) by [@byCedric](https://github.com/byCedric))

### ⚠️ Notices

- Added support for React Native 0.75.x. ([#30034](https://github.com/expo/expo/pull/30034), [#30828](https://github.com/expo/expo/pull/30828) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Added support for React Native 0.76.x. ([#31552](https://github.com/expo/expo/pull/31552) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 51.0.2 — 2024-05-16

_This version does not introduce any user-facing changes._

## 51.0.1 — 2024-04-24

### 💡 Others

- Update mocks for SDK51. ([#28424](https://github.com/expo/expo/pull/28424) by [@aleqsio](https://github.com/aleqsio))

## 51.0.0 — 2024-04-18

### 🎉 New features

- Add support for internal `process.env.EXPO_OS` environment variable and passing `platform` to `babel-jest` caller. ([#27637](https://github.com/expo/expo/pull/27637) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Mock `EventEmitter` from `expo-modules-core`. ([#26945](https://github.com/expo/expo/pull/26945) by [@aleqsio](https://github.com/aleqsio))
- Remove most of Constants.appOwnership. ([#26313](https://github.com/expo/expo/pull/26313) by [@wschurman](https://github.com/wschurman))
- Simulate the mocked `expo-modules-core.EventEmitter` like a true EventEmitter. ([#27257](https://github.com/expo/expo/pull/27257) by [@kudo](https://github.com/kudo))
- Rename `ExpoCamera` to `ExpoCameraLegacy`. ([#28226](https://github.com/expo/expo/pull/28226) by [@alanjhughes](https://github.com/alanjhughes))

## 50.0.4 - 2024-03-13

_This version does not introduce any user-facing changes._

## 50.0.3 - 2024-03-07

### 💡 Others

- Add mock for `window.__REACT_DEVTOOLS_GLOBAL_HOOK__` if undefined. ([#27434](https://github.com/expo/expo/pull/27434) by [@marklawlor](https://github.com/marklawlor))
- Add off() stub to `__REACT_DEVTOOLS_GLOBAL_HOOK__` mock ([#27487](https://github.com/expo/expo/pull/27487) by [@marklawlor](https://github.com/marklawlor))

## 50.0.2 - 2024-02-06

_This version does not introduce any user-facing changes._

## 50.0.1 — 2023-12-13

_This version does not introduce any user-facing changes._

## 50.0.0 — 2023-12-12

### 🎉 New features

- Alias `react-native-vector-icons` to `@expo/vector-icons` in the Metro resolver. ([#25512](https://github.com/expo/expo/pull/25512) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Update `expo-font` mock for custom native fonts checks. ([#25770](https://github.com/expo/expo/pull/25770) by [@kudo](https://github.com/kudo))

## 50.0.0-alpha.4 — 2023-11-14

### 🎉 New features

- Install `URL` API support on the global for native. ([#24941](https://github.com/expo/expo/pull/24941) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Ensure `experienceUrl` is defined in `expo-constants`. ([#24941](https://github.com/expo/expo/pull/24941) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Collapse re-export of `react-native/Libraries/Image/AssetRegistry` to `@react-native/assets-registry/registry`. ([#25265](https://github.com/expo/expo/pull/25265) by [@EvanBacon](https://github.com/EvanBacon))
- Renamed `ExponentCamera` to `ExpoCamera`. ([#22604](https://github.com/expo/expo/pull/22604) by [@alanjhughes](https://github.com/alanjhughes))

## 50.0.0-alpha.3 — 2023-10-17

### 🎉 New features

- Read mocks for native code from individual modules. ([#24065](https://github.com/expo/expo/pull/24065) by [@aleqsio](https://github.com/aleqsio))

## 50.0.0-alpha.2 — 2023-09-15

_This version does not introduce any user-facing changes._

## 50.0.0-alpha.1 — 2023-09-04

### 🎉 New features

- Automatically generate `moduleNameMapping` from `tsconfig.json` when available. ([#23442](https://github.com/expo/expo/pull/23442) by [@byCedric](https://github.com/byCedric))

### 🐛 Bug fixes

- Files under `/node_modules/react-native-reanimated/plugin/` are excluded from being transformed by Jest. This fixes a "Reentrant plugin detected" error that occurred when running tests that applied to multiple platforms, like `__tests__/example.native.js` (run for both Android and iOS tests). ([#23912](https://github.com/expo/expo/pull/23912) by [@ide](https://github.com/ide))

## 50.0.0-alpha.0 — 2023-07-28

_This version does not introduce any user-facing changes._

## 49.0.0 — 2023-06-28

_This version does not introduce any user-facing changes._

## 49.0.0-alpha.5 — 2023-06-27

### 💡 Others

- upgrade `json5` lib. ([#23113](https://github.com/expo/expo/pull/23113) by [@felipemillhouse](https://github.com/felipemillhouse))

## 49.0.0-alpha.4 — 2023-06-24

### 🎉 New features

- Updated mocks for Expo SDK 49. ([#23062](https://github.com/expo/expo/pull/23062) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 49.0.0-alpha.3 — 2023-06-22

_This version does not introduce any user-facing changes._

## 49.0.0-alpha.2 — 2023-06-13

_This version does not introduce any user-facing changes._

## 49.0.0-alpha.1 — 2023-05-08

_This version does not introduce any user-facing changes._

## 48.0.2 - 2023-03-08

### 🐛 Bug fixes

- Use the mocked `globalThis` rather than `global`. ([#21581](https://github.com/expo/expo/pull/21581) by [@kudo](https://github.com/kudo))

## 48.0.1 - 2023-02-21

### 🎉 New features

- Updated mocks for Expo SDK 48. ([#21308](https://github.com/expo/expo/pull/21308) by [@aleqsio](https://github.com/aleqsio))

## 48.0.0 — 2023-02-03

### 🛠 Breaking changes

- Drop support for `.expo.*` extensions (deprecated in SDK 41). ([#19910](https://github.com/expo/expo/pull/19910) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Added support for React Native 0.71.x. ([#20799](https://github.com/expo/expo/pull/20799) [#20832](https://github.com/expo/expo/pull/20832) by [@kudo](https://github.com/kudo))

### 💡 Others

- Renamed `ExponentMediaLibrary` to `ExpoMediaLibrary` ([#20232](https://github.com/expo/expo/pull/20232) by [@alanhughes](https://github.com/alanjhughes))

## 47.0.1 — 2022-10-30

_This version does not introduce any user-facing changes._

## 47.0.0 — 2022-10-27

### 🎉 New features

- Updated mocks for Expo SDK 47. ([#19706](https://github.com/expo/expo/pull/19706) by [@tsapeta](https://github.com/tsapeta))

## 46.0.2 — 2022-10-25

### 🐛 Bug fixes

- Update `transform` in `jest-preset` to support transforming other file extensions such as .jsx, .tsx, etc. ([#18476](https://github.com/expo/expo/pull/18476) by [@@amandeepmittal](https://github.com/@amandeepmittal))

### ⚠️ Notices

- Added support for React Native 0.70.x. ([#19261](https://github.com/expo/expo/pull/19261) by [@kudo](https://github.com/kudo))

## 46.0.1 — 2022-07-11

_This version does not introduce any user-facing changes._

## 46.0.0 — 2022-07-07

### 🛠 Breaking changes

- Remove base mocked manifest and test both manifest types. ([#17402](https://github.com/expo/expo/pull/17402) by [@wschurman](https://github.com/wschurman))

### 🎉 New features

- Make `jest-expo` compatible with Jest 28. ([#17874](https://github.com/expo/expo/pull/17874) by [@madhums](https://github.com/madhums))

### 🐛 Bug fixes

- Added support for react-native-web 0.18. ([#18006](https://github.com/expo/expo/pull/18006) by [@kudo](https://github.com/kudo))
