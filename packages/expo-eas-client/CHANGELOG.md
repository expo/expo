# Changelog

## 59.0.1

### Patch Changes

- [iOS] Catch C++ JSI exceptions in borrowed property, array, dictionary, tuple, and `forEachProperty` decoding so throwing getters and `Proxy` traps propagate as `JavaScriptError`. ([#55827](https://github.com/expo/expo/pull/55827) by [@alanjhughes](https://github.com/alanjhughes))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Minor Changes

- [iOS] Ship an `EASClientHeaders.xcframework` with the iOS prebuilds. A module built from its checked-in Package.swift can depend on the `EASClientHeaders` product to compile against `EASClient`. ([#54362](https://github.com/expo/expo/pull/54362) by [@chrfalch](https://github.com/chrfalch))

### Patch Changes

- [iOS] Build from a checked-in Package.swift that the Expo SwiftPM plugin uses directly when the module is built from source. ([#54302](https://github.com/expo/expo/pull/54302) by [@chrfalch](https://github.com/chrfalch))
- [iOS] Migrate to the Expo Modules API 2.0. ([#53894](https://github.com/expo/expo/pull/53894) by [@tsapeta](https://github.com/tsapeta))
- [iOS] [Internal] Cache `clientID` and `deterministicUniformValue` with `@JS(.cached)` instead of `lazy var`. ([#53998](https://github.com/expo/expo/pull/53998) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Move the iOS sources and `PrivacyInfo.xcprivacy` into `ios/<Target>`, and the tests into `ios/<Target>Tests`. ([#54328](https://github.com/expo/expo/pull/54328) by [@chrfalch](https://github.com/chrfalch))
- [iOS] Publish the precompiled XCFrameworks, including the headers XCFramework, in the npm package. An app installed from npm and built with Swift Package Manager links them when a module compiles against their headers. ([#55010](https://github.com/expo/expo/pull/55010) by [@chrfalch](https://github.com/chrfalch))

## 58.0.2

### Patch Changes

- [iOS] Add privacy manifest describing required reason API usage. ([#50734](https://github.com/expo/expo/pull/50734) by [@enavermate](https://github.com/enavermate))

## 58.0.1

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 58.0.0 — 2026-09-10

### 🐛 Bug fixes

- Fix `deterministicUniformValue` to return a uniformly distributed value over `[0, 1)`. ([#49182](https://github.com/expo/expo/pull/49182) by [@bjjeong](https://github.com/bjjeong))

## 57.0.1 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 56.0.1 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🛠 Breaking changes

- Bumped minimum iOS/tvOS version to 16.4, macOS to 13.4. ([#43296](https://github.com/expo/expo/pull/43296) by [@tsapeta](https://github.com/tsapeta))

## 55.0.5 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.4 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.3 - 2026-03-27

### 🎉 New features

- Add `deterministicUniformValue` constant ([#44075](https://github.com/expo/expo/pull/44075) by [@Ubax](https://github.com/Ubax))

## 55.0.2 — 2026-01-26

_This version does not introduce any user-facing changes._

## 55.0.1 — 2026-01-22

_This version does not introduce any user-facing changes._

## 55.0.0 — 2026-01-21

_This version does not introduce any user-facing changes._

## 1.0.8 - 2025-12-05

_This version does not introduce any user-facing changes._

## 1.0.7 — 2025-09-11

_This version does not introduce any user-facing changes._

## 1.0.6 — 2025-09-02

### 💡 Others

- Change Constants to Constant/Property. ([#38926](https://github.com/expo/expo/pull/38926) by [@jakex7](https://github.com/jakex7))

## 1.0.5 — 2025-08-31

_This version does not introduce any user-facing changes._

## 1.0.4 — 2025-08-27

_This version does not introduce any user-facing changes._

## 1.0.3 — 2025-08-25

_This version does not introduce any user-facing changes._

## 1.0.2 — 2025-08-16

_This version does not introduce any user-facing changes._

## 1.0.1 — 2025-08-15

_This version does not introduce any user-facing changes._

## 1.0.0 — 2025-08-13

### 🎉 New features

- Add support for macOS. ([#37629](https://github.com/expo/expo/pull/37629) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 0.14.4 - 2025-07-03

_This version does not introduce any user-facing changes._

## 0.14.3 — 2025-04-30

_This version does not introduce any user-facing changes._

## 0.14.2 — 2025-04-25

_This version does not introduce any user-facing changes._

## 0.14.1 — 2025-04-14

_This version does not introduce any user-facing changes._

## 0.14.0 — 2025-04-04

### 💡 Others

- [Android] Started using expo modules gradle plugin. ([#34176](https://github.com/expo/expo/pull/34176) by [@lukmccall](https://github.com/lukmccall))

## 0.13.3 - 2025-02-21

_This version does not introduce any user-facing changes._

## 0.13.2 - 2025-01-10

_This version does not introduce any user-facing changes._

## 0.13.1 — 2024-10-22

_This version does not introduce any user-facing changes._

## 0.13.0 — 2024-10-22

### 🛠 Breaking changes

- Bumped iOS and tvOS deployment target to 15.1. ([#30840](https://github.com/expo/expo/pull/30840) by [@tsapeta](https://github.com/tsapeta))

## 0.12.0 — 2024-04-18

### 💡 Others

- drop unused web `name` property. ([#27437](https://github.com/expo/expo/pull/27437) by [@EvanBacon](https://github.com/EvanBacon))
- Removed deprecated backward compatible Gradle settings. ([#28083](https://github.com/expo/expo/pull/28083) by [@kudo](https://github.com/kudo))

## 0.11.2 - 2024-01-18

_This version does not introduce any user-facing changes._

## 0.11.1 - 2024-01-10

_This version does not introduce any user-facing changes._

## 0.11.0 — 2023-11-14

### 🛠 Breaking changes

- Bumped iOS deployment target to 13.4. ([#25063](https://github.com/expo/expo/pull/25063) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- On `Android` bump `compileSdkVersion` and `targetSdkVersion` to `34`. ([#24708](https://github.com/expo/expo/pull/24708) by [@alanjhughes](https://github.com/alanjhughes))

## 0.10.0 — 2023-10-17

### 🛠 Breaking changes

- Dropped support for Android SDK 21 and 22. ([#24201](https://github.com/expo/expo/pull/24201) by [@behenate](https://github.com/behenate))

## 0.9.0 — 2023-09-15

### 🎉 New features

- Added support for Apple tvOS. ([#24329](https://github.com/expo/expo/pull/24329) by [@douglowder](https://github.com/douglowder))

## 0.8.0 — 2023-09-04

### 🎉 New features

- Added support for React Native 0.73. ([#24018](https://github.com/expo/expo/pull/24018) by [@kudo](https://github.com/kudo))

## 0.7.1 — 2023-08-02

_This version does not introduce any user-facing changes._

## 0.7.0 — 2023-07-28

_This version does not introduce any user-facing changes._

## 0.6.0 — 2023-06-21

### 🐛 Bug fixes

- Fixed Android build warnings for Gradle version 8. ([#22537](https://github.com/expo/expo/pull/22537), [#22609](https://github.com/expo/expo/pull/22609) by [@kudo](https://github.com/kudo))

## 0.5.1 — 2023-02-09

_This version does not introduce any user-facing changes._

## 0.5.0 — 2023-02-03

### 💡 Others

- On Android bump `compileSdkVersion` and `targetSdkVersion` to `33`. ([#20721](https://github.com/expo/expo/pull/20721) by [@lukmccall](https://github.com/lukmccall))

## 0.4.1 — 2022-11-02

### 💡 Others

- Removed deprecated Android `kotlin-android-extensions` plugin ([#19732](https://github.com/expo/expo/pull/19732) by [@josephyanks](https://github.com/josephyanks))

## 0.4.0 — 2022-10-25

### 🛠 Breaking changes

- Bumped iOS deployment target to 13.0 and deprecated support for iOS 12. ([#18873](https://github.com/expo/expo/pull/18873) by [@tsapeta](https://github.com/tsapeta))

## 0.3.0 — 2022-07-07

### 💡 Others

- Migrated Expo modules definitions to the new naming convention. ([#17193](https://github.com/expo/expo/pull/17193) by [@tsapeta](https://github.com/tsapeta))

## 0.2.1 — 2022-04-20

_This version does not introduce any user-facing changes._

## 0.2.0 — 2022-04-18

### 🛠 Breaking changes

- Change package name. ([#16884](https://github.com/expo/expo/pull/16884) by [@wschurman](https://github.com/wschurman))

### 🐛 Bug fixes

- Fixed import error on Web. ([#16810](https://github.com/expo/expo/pull/16810) by [@kudo](https://github.com/kudo))

### ⚠️ Notices

- On Android bump `compileSdkVersion` to `31`, `targetSdkVersion` to `31` and `Java` version to `11`. ([#16941](https://github.com/expo/expo/pull/16941) by [@bbarthec](https://github.com/bbarthec))

## 0.1.0 — 2022-03-28

_This version does not introduce any user-facing changes._
