# Changelog

## 0.19.2

### Patch Changes

- Resolve Expo CLI from the installed Expo package when bundling an Android app. ([#55590](https://github.com/expo/expo/pull/55590) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 0.19.1

### Patch Changes

- [Android] Fix the Gradle build failing with "It is too late to call `finalizeDsl`" by applying the `expo-root-project` plugin before the React Native root project plugin. ([#55462](https://github.com/expo/expo/pull/55462) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Resolve Expo CLI from the installed Expo package when bundling an Android app. ([#55463](https://github.com/expo/expo/pull/55463) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 0.19.0

### Minor Changes

- Add support for SDK 59 and React Native 0.89. ([#55226](https://github.com/expo/expo/pull/55226) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Replace glob with a filesystem path check for bridging headers. ([#52773](https://github.com/expo/expo/pull/52773) by [@kitten](https://github.com/kitten))
- Prepare the SDK 59 install to stop on a legacy iOS `sourceURL(for:)` method with migration instructions. The check runs once the SDK 59 version mapping is added. ([#52771](https://github.com/expo/expo/pull/52771) by [@vonovak](https://github.com/vonovak))
- Convert the React Native 0.88 template, which starts React Native from `SceneDelegate.swift`, to the SDK 58 layout with `ExpoAppSceneDelegate`. Stop before writing if either delegate differs from the supported template. ([#52859](https://github.com/expo/expo/pull/52859) by [@vonovak](https://github.com/vonovak))
- Resolve Expo CLI from the installed Expo package when bundling an iOS app. ([#54900](https://github.com/expo/expo/pull/54900) by [@vonovak](https://github.com/vonovak))

## 0.18.2

### Patch Changes

- Bump `semver` to `^7.7.4`. ([#50391](https://github.com/expo/expo/pull/50391) by [@hassankhan](https://github.com/hassankhan))

## 0.18.1

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 0.18.0 — 2026-09-15

### 🎉 New features

- Migrate iOS projects to the UIKit scene-based life cycle when installing SDK 58 or newer. ([#50174](https://github.com/expo/expo/pull/50174) by [@alanjhughes](https://github.com/alanjhughes))

## 0.17.0 — 2026-09-10

### 🐛 Bug fixes

- [Internal] Fix sporadic `ncc` build failures ([#49615](https://github.com/expo/expo/pull/49615) by [@kitten](https://github.com/kitten))

## 0.16.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 0.15.0 — 2026-05-20

### 💡 Others

- Bump to `@expo/spawn-async@^1.8.0` ([#45999](https://github.com/expo/expo/pull/45999) by [@kitten](https://github.com/kitten))

## 0.14.21 — 2026-05-06

_This version does not introduce any user-facing changes._

## 0.14.20 — 2026-05-06

_This version does not introduce any user-facing changes._

## 0.14.19 — 2026-05-05

### 🛠 Breaking changes

- Bumped minimum iOS/tvOS version to 16.4, macOS to 13.4. ([#43296](https://github.com/expo/expo/pull/43296) by [@tsapeta](https://github.com/tsapeta))

### 🎉 New features

- Skip pods install on non-darwin platforms. ([#44633](https://github.com/expo/expo/pull/44633) by [@radoslawrolka](https://github.com/radoslawrolka))

## 0.14.18 - 2026-04-21

_This version does not introduce any user-facing changes._

## 0.14.17 - 2026-04-09

_This version does not introduce any user-facing changes._

## 0.14.16 - 2026-04-07

_This version does not introduce any user-facing changes._

## 0.14.15 - 2026-04-02

_This version does not introduce any user-facing changes._

## 0.14.14 - 2026-04-02

_This version does not introduce any user-facing changes._

## 0.14.13 - 2026-03-19

_This version does not introduce any user-facing changes._

## 0.14.12 - 2026-03-18

_This version does not introduce any user-facing changes._

## 0.14.11 - 2026-03-11

### 🎉 New features

- Added react-native 0.83 support. ([#43855](https://github.com/expo/expo/pull/43855) by [@alanjhughes](https://github.com/alanjhughes))

## 0.14.10 - 2026-03-11

### 🐛 Bug fixes

- Add version mapping for SDK 55 and react native 0.83 ([#43682](https://github.com/expo/expo/pull/43682) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 0.14.9 — 2026-02-25

_This version does not introduce any user-facing changes._

## 0.14.8 — 2026-02-20

_This version does not introduce any user-facing changes._

## 0.14.7 — 2026-02-20

_This version does not introduce any user-facing changes._

## 0.14.6 — 2026-02-16

_This version does not introduce any user-facing changes._

## 0.14.5 — 2026-02-03

### 🐛 Bug fixes

- Allow React Native TV projects. ([#42791](https://github.com/expo/expo/pull/42791) by [@douglowder](https://github.com/douglowder))

## 0.14.4 — 2026-02-03

_This version does not introduce any user-facing changes._

## 0.14.3 — 2026-01-26

_This version does not introduce any user-facing changes._

## 0.14.2 — 2026-01-23

_This version does not introduce any user-facing changes._

## 0.14.1 — 2026-01-22

_This version does not introduce any user-facing changes._

## 0.14.0 — 2026-01-21

_This version does not introduce any user-facing changes._

## 0.13.13 - 2025-12-04

### 💡 Others

- Update to `glob@^13.0.0` ([#41079](https://github.com/expo/expo/pull/41079) by [@kitten](https://github.com/kitten))

## 0.13.12 - 2025-11-17

_This version does not introduce any user-facing changes._

## 0.13.11 - 2025-09-18

_This version does not introduce any user-facing changes._

## 0.13.10 — 2025-09-12

### 🐛 Bug fixes

- Added support for react-native 0.81 and Expo SDK 54 ([#39575](https://github.com/expo/expo/pull/39575) by [@vonovak](https://github.com/vonovak))

## 0.13.9 — 2025-09-11

_This version does not introduce any user-facing changes._

## 0.13.8 — 2025-09-10

### 💡 Others

- Remove dependency on `find-up` ([#39470](https://github.com/expo/expo/pull/39470) by [@kitten](https://github.com/kitten))

## 0.13.7 — 2025-09-02

_This version does not introduce any user-facing changes._

## 0.13.6 — 2025-08-31

_This version does not introduce any user-facing changes._

## 0.13.5 — 2025-08-27

_This version does not introduce any user-facing changes._

## 0.13.4 — 2025-08-25

_This version does not introduce any user-facing changes._

## 0.13.3 — 2025-08-21

_This version does not introduce any user-facing changes._

## 0.13.2 — 2025-08-16

_This version does not introduce any user-facing changes._

## 0.13.1 — 2025-08-15

_This version does not introduce any user-facing changes._

## 0.13.0 — 2025-08-13

_This version does not introduce any user-facing changes._

## 0.12.8 - 2025-07-03

_This version does not introduce any user-facing changes._

## 0.12.7 - 2025-07-01

### 💡 Others

- Remove "Please" from warnings and errors ([#36862](https://github.com/expo/expo/pull/36862) by [@brentvatne](https://github.com/brentvatne))

## 0.12.6 — 2025-05-06

_This version does not introduce any user-facing changes._

## 0.12.5 — 2025-05-01

_This version does not introduce any user-facing changes._

## 0.12.4 — 2025-04-30

_This version does not introduce any user-facing changes._

## 0.12.3 — 2025-04-28

### 💡 Others

- Updated `AppDelegate.swift` change for SDK 53. ([#36445](https://github.com/expo/expo/pull/36445) by [@kudo](https://github.com/kudo))

## 0.12.2 — 2025-04-28

_This version does not introduce any user-facing changes._

## 0.12.1 — 2025-04-25

_This version does not introduce any user-facing changes._

## 0.12.0 — 2025-04-21

### 🎉 New features

- Added react-native 0.77 support. ([#36204](https://github.com/expo/expo/pull/36204) by [@kudo](https://github.com/kudo))
- Added react-native 0.78 support. ([#36205](https://github.com/expo/expo/pull/36205) by [@kudo](https://github.com/kudo))
- Added react-native 0.79 support. ([#36206](https://github.com/expo/expo/pull/36206) by [@kudo](https://github.com/kudo))

## 0.11.8 — 2025-04-14

_This version does not introduce any user-facing changes._

## 0.11.7 — 2025-04-08

_This version does not introduce any user-facing changes._

## 0.11.6 - 2025-03-31

_This version does not introduce any user-facing changes._

## 0.11.5 - 2025-02-14

_This version does not introduce any user-facing changes._

## 0.11.4 - 2025-01-10

_This version does not introduce any user-facing changes._

## 0.11.3 - 2025-01-08

_This version does not introduce any user-facing changes._

## 0.11.2 — 2024-11-20

_This version does not introduce any user-facing changes._

## 0.11.1 — 2024-11-14

_This version does not introduce any user-facing changes._

## 0.11.0 — 2024-10-22

### 🛠 Breaking changes

- Bumped iOS deployment target to 15.1. ([#30840](https://github.com/expo/expo/pull/30840) by [@tsapeta](https://github.com/tsapeta))

### 🎉 New features

- Added support for Babel config files other than `babel.config.js` when upgrading plain React Native project. ([#30356](https://github.com/expo/expo/pull/30356) by [@wojtekmaj](https://github.com/wojtekmaj))
- Added react-native 0.76 support. ([#32141](https://github.com/expo/expo/pull/32141) by [@kudo](https://github.com/kudo))

### 🐛 Bug fixes

- [iOS] Fixed "Unsupported Swift Version" when running `install-expo-modules` on a RNC CLI project. ([#30414](https://github.com/expo/expo/pull/30414) by [@vonovak](https://github.com/vonovak))
- Fixed crash when `babel.config.js` was not found when upgrading plain React Native project. ([#30356](https://github.com/expo/expo/pull/30356) by [@wojtekmaj](https://github.com/wojtekmaj))

### 💡 Others

- Update `commander` dependency. ([#29603](https://github.com/expo/expo/pull/29603) by [@Simek](https://github.com/Simek))
- Update `glob@7` to `glob@10`. ([#29933](https://github.com/expo/expo/pull/29933) by [@byCedric](https://github.com/byCedric))
- Fixed the `missing required argument 'project-directory'` error when executing without specifying a project directory. ([#32054](https://github.com/expo/expo/pull/32054) by [@kudo](https://github.com/kudo))

## 0.10.2 - 2024-06-28

_This version does not introduce any user-facing changes._

## 0.10.1 - 2024-05-29

_This version does not introduce any user-facing changes._

## 0.10.0 — 2024-04-25

### 🎉 New features

- Added Expo SDK 51 and React Native 0.74 support. ([#28444](https://github.com/expo/expo/pull/28444) by [@kudo](https://github.com/kudo))

## 0.9.1 — 2024-04-24

_This version does not introduce any user-facing changes._

## 0.9.0 — 2024-04-18

### 🐛 Bug fixes

- Fixed vulnerability with update semver from 7.5.3 to 7.5.4. ([#26876](https://github.com/expo/expo/pull/26876) by [@GaelCO](https://github.com/GaelCO))

## 0.8.1 - 2024-01-10

### 🐛 Bug fixes

- Avoid installing dependencies when running `npx install-expo-modules`. ([#26075](https://github.com/expo/expo/pull/26075) by [@byCedric](https://github.com/byCedric))
- Fixed the unknown syntax error when running on a Yarn v3 project. ([#26123](https://github.com/expo/expo/pull/26123) by [@kudo](https://github.com/kudo))

## 0.8.0 — 2023-12-14

### 🎉 New features

- Added Expo SDK 50 and React Native 0.73 support. ([#25907](https://github.com/expo/expo/pull/25907) by [@kudo](https://github.com/kudo))

### 🐛 Bug fixes

- Fixed the unclear `ENOENT: no such file or directory` error when running on a CNG project. ([#25913](https://github.com/expo/expo/pull/25913) by [@kudo](https://github.com/kudo))

## 0.7.0 — 2023-12-12

### 💡 Others

- Move package from `expo/expo-cli` to `expo/expo`. ([#25533](https://github.com/expo/expo/pull/25533) by [@byCedric](https://github.com/byCedric))
- Updated `@expo/config` from `~8.0.0` to `^8.4.0`. ([#25533](https://github.com/expo/expo/pull/25533) by [@byCedric](https://github.com/byCedric))
- Updated `@expo/config-plugins` from `~6.0.0` to `^7.7.0`. ([#25533](https://github.com/expo/expo/pull/25533) by [@byCedric](https://github.com/byCedric))
- Updated `@expo/package-manager` from `0.0.56` to `^1.0.3`. ([#25533](https://github.com/expo/expo/pull/25533) by [@byCedric](https://github.com/byCedric))
