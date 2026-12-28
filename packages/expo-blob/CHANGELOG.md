# Changelog

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- [iOS] Migrate the `Blob` class to the Expo Modules API 2.0 macros, which makes creating blobs and reading their properties faster. ([#52514](https://github.com/expo/expo/pull/52514) by [@tsapeta](https://github.com/tsapeta))
- Rename the iOS module class from `ExpoBlob` to `BlobModule`, so that its name differs from the Swift module. The precompiled XCFramework failed to verify its module interface. The JavaScript name stays `ExpoBlob`. ([#52927](https://github.com/expo/expo/pull/52927) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Add a checked-in Package.swift so that the Expo SwiftPM plugin builds the module directly from it. ([#54302](https://github.com/expo/expo/pull/54302) by [@chrfalch](https://github.com/chrfalch))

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

## 56.0.3 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.2 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.1 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🛠 Breaking changes

- Bumped minimum iOS/tvOS version to 16.4, macOS to 13.4. ([#43296](https://github.com/expo/expo/pull/43296) by [@tsapeta](https://github.com/tsapeta))

## 55.0.13 - 2026-04-09

_This version does not introduce any user-facing changes._

## 55.0.12 - 2026-04-07

_This version does not introduce any user-facing changes._

## 55.0.11 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.10 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.9 - 2026-03-17

_This version does not introduce any user-facing changes._

## 55.0.8 — 2026-02-25

_This version does not introduce any user-facing changes._

## 55.0.7 — 2026-02-20

_This version does not introduce any user-facing changes._

## 55.0.6 — 2026-02-16

_This version does not introduce any user-facing changes._

## 55.0.5 — 2026-02-08

_This version does not introduce any user-facing changes._

## 55.0.4 — 2026-02-03

_This version does not introduce any user-facing changes._

## 55.0.3 — 2026-01-27

_This version does not introduce any user-facing changes._

## 55.0.2 — 2026-01-26

_This version does not introduce any user-facing changes._

## 55.0.1 — 2026-01-22

_This version does not introduce any user-facing changes._

## 55.0.0 — 2026-01-21

_This version does not introduce any user-facing changes._

## 0.1.7 - 2025-12-04

### 🐛 Bug fixes

- Fixed `Blob` export on web. ([#41195](https://github.com/expo/expo/pull/41195) by [@barthap](https://github.com/barthap))

## 0.1.6 — 2025-09-11

_This version does not introduce any user-facing changes._

## 0.1.5 — 2025-09-02

_This version does not introduce any user-facing changes._

## 0.1.4 — 2025-08-31

_This version does not introduce any user-facing changes._

## 0.1.3 — 2025-08-27

_This version does not introduce any user-facing changes._

## 0.1.2 — 2025-08-25

_This version does not introduce any user-facing changes._

## 0.1.1 — 2025-08-16

_This version does not introduce any user-facing changes._

## 0.1.0 — 2025-08-15

_This version does not introduce any user-facing changes._
