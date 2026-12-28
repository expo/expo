# Changelog

## 59.0.1

### Patch Changes

- [Android] Explain the likely cause and next step for each Play Age Signals error code, for example when Google Play did not install the app or the Play Store needs an update. The error `code` is still the numeric Play Age Signals code. ([#55727](https://github.com/expo/expo/pull/55727) by [@behenate](https://github.com/behenate))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- [Android] Migrate to the Expo Modules API 2.0. ([#53005](https://github.com/expo/expo/pull/53005) by [@lukmccall](https://github.com/lukmccall))
- [Android][Internal] Keep the age signals request helpers as top-level functions so the unit tests call the module code. ([#53081](https://github.com/expo/expo/pull/53081) by [@vonovak](https://github.com/vonovak))
- [iOS] Build from a checked-in Package.swift that the Expo SwiftPM plugin uses when the module is built from source. ([#53103](https://github.com/expo/expo/pull/53103) by [@chrfalch](https://github.com/chrfalch))

## 58.0.2

### Patch Changes

- Bump precompiled artifacts due to ABI breakage in expo-modules-jsi@58.0.6. ([#50881](https://github.com/expo/expo/pull/50881) by [@kitten](https://github.com/kitten))

## 58.0.1

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 58.0.0 — 2026-09-10

### 🛠 Breaking changes

- [Android] Upgraded `com.google.android.play:age-signals` to `0.0.4`. Adds `ageRangeSource`, `significantChangeStatus`, `significantChangeApprovalDate` and `requestAgeSignalsAccessAsync`. Removed `userStatus`. ([#48487](https://github.com/expo/expo/pull/48487) by [@vonovak](https://github.com/vonovak))

### 🎉 New features

- [Android] Add `setFakeAgeSignals` to fake age signals from JS, through Google Play's `FakeAgeSignalsManager`. ([#48909](https://github.com/expo/expo/pull/48909) by [@kmadden84](https://github.com/kmadden84))

### 🐛 Bug fixes

- [iOS] Report `ageRangeDeclaration: 'confirmed'` for the six system-verified cases that iOS 26.2 added and iOS 26.5 deprecated, instead of reporting them as `'selfDeclared'`. ([#48486](https://github.com/expo/expo/pull/48486) by [@vonovak](https://github.com/vonovak))

## 57.0.2 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.1 - 2026-07-07

### 🐛 Bug fixes

- [iOS] Add support for `AgeRangeService.AgeRangeDeclaration.confirmed` and fix the runtime crash it caused. ([#47475](https://github.com/expo/expo/pull/47475) by [@kudo](https://github.com/kudo))

## 57.0.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 56.0.5 — 2026-05-26

### 🎉 New features

- [iOS] Add `showSignificantUpdateAcknowledgmentAsync` and `getRequiredRegulatoryFeaturesAsync` to expose Apple's significant app change acknowledgment flow and required regulatory features (iOS 26.4+). ([#43519](https://github.com/expo/expo/pull/43519) by [@vonovak](https://github.com/vonovak))

## 56.0.4 — 2026-05-15

### 🎉 New features

- [iOS] Add `isEligibleForAgeFeaturesAsync` to expose Apple's `AgeRangeService.isEligibleForAgeFeatures` (iOS 26.2+). Resolves with `null` on unsupported OS versions, other platforms, or errors. ([#45525](https://github.com/expo/expo/pull/45525) by [@frankcalise](https://github.com/frankcalise))

## 56.0.3 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.2 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.1 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🛠 Breaking changes

- Bumped minimum iOS/tvOS version to 16.4, macOS to 13.4. ([#43296](https://github.com/expo/expo/pull/43296) by [@tsapeta](https://github.com/tsapeta))

### 💡 Others

- [iOS] Marked `AgeRangeModule` as `@unchecked Sendable` for Swift 6 strict-concurrency compatibility. ([#44337](https://github.com/expo/expo/pull/44337) by [@tsapeta](https://github.com/tsapeta))

## 0.2.16 - 2026-04-09

_This version does not introduce any user-facing changes._

## 0.2.15 - 2026-04-07

_This version does not introduce any user-facing changes._

## 0.2.14 - 2026-04-02

_This version does not introduce any user-facing changes._

## 0.2.13 - 2026-04-02

### 🐛 Bug fixes

- Updated remaining `AgeRangeResponse` fields to allow null values to match native API behavior. ([#44393](https://github.com/expo/expo/pull/44393) by [@vonovak](https://github.com/vonovak))
- Update AgeRangeResponse to allow null values ([#44310](https://github.com/expo/expo/pull/44310) by [@joshbuchea](https://github.com/joshbuchea))

## 0.2.12 - 2026-03-17

_This version does not introduce any user-facing changes._

## 0.2.11 - 2026-02-27

### 🎉 New features

- bump android dependency, expose new `DECLARED` user status ([#43345](https://github.com/expo/expo/pull/43345) by [@vonovak](https://github.com/vonovak))

## 0.2.10 — 2026-02-25

_This version does not introduce any user-facing changes._

## 0.2.9 — 2026-02-20

_This version does not introduce any user-facing changes._

## 0.2.8 — 2026-02-16

_This version does not introduce any user-facing changes._

## 0.2.7 — 2026-02-08

_This version does not introduce any user-facing changes._

## 0.2.6 — 2026-02-03

_This version does not introduce any user-facing changes._

## 0.2.5 — 2026-01-27

_This version does not introduce any user-facing changes._

## 0.2.4 — 2026-01-26

_This version does not introduce any user-facing changes._

## 0.2.3 — 2026-01-22

_This version does not introduce any user-facing changes._

## 0.2.2 — 2026-01-21

_This version does not introduce any user-facing changes._

## 0.2.0 — 2025-12-16

### 🎉 New features

- [android] bump com.google.android.play:age-signals dependency to 0.0.2 ([#41568](https://github.com/expo/expo/pull/41568) by [@vonovak](https://github.com/vonovak))

## 0.1.0 — 2025-12-04

- add docs for `mostRecentApprovalDate` field ([#41425](https://github.com/expo/expo/pull/41425) by [@vonovak](https://github.com/vonovak))
