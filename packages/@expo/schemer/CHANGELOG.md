# Changelog

## 2.5.0

### Minor Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Updated dependencies. ([#52599](https://github.com/expo/expo/pull/52599), [#55229](https://github.com/expo/expo/pull/55229))
  - @expo/schema-utils@59.0.0

## 2.4.2

### Patch Changes

- Updated dependencies. ([#51635](https://github.com/expo/expo/pull/51635))
  - @expo/schema-utils@58.0.2

## 2.4.1

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762))
  - @expo/schema-utils@58.0.1

## 2.4.0 — 2026-09-10

### 🛠 Breaking changes

- Remove the `validateProperty`, `validateName`, `validateSlug`, `validateSdkVersion`, and `validateIcon` methods ([#47340](https://github.com/expo/expo/pull/47340) by [@kitten](https://github.com/kitten))
- Drop `ajv`, `ajv-formats`, and `json-schema-traverse` for `@expo/schema-utils`. This may change internal outputs, such as error messages and metadata ([#47340](https://github.com/expo/expo/pull/47340) by [@kitten](https://github.com/kitten))

### 🐛 Bug fixes

- Resolve `$ref` before validating asset fields, so assets defined through refs such as iOS assets are validated properly ([#47340](https://github.com/expo/expo/pull/47340) by [@kitten](https://github.com/kitten))

## 2.3.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 2.2.1 — 2026-05-06

_This version does not introduce any user-facing changes._

## 2.2.0 — 2026-05-05

_This version does not introduce any user-facing changes._

## 2.1.4 — 2026-01-26

_This version does not introduce any user-facing changes._

## 2.1.3 — 2026-01-22

_This version does not introduce any user-facing changes._

## 2.1.2 — 2026-01-21

_This version does not introduce any user-facing changes._

## 2.1.1 - 2025-12-05

_This version does not introduce any user-facing changes._

## 2.1.0 — 2025-09-10

### 💡 Others

- Add validation for iOS .icon directory. ([#38950](https://github.com/expo/expo/pull/38950) by [@alanjhughes](https://github.com/alanjhughes))

## 2.0.6 — 2025-09-02

_This version does not introduce any user-facing changes._

## 2.0.5 — 2025-08-31

_This version does not introduce any user-facing changes._

## 2.0.4 — 2025-08-27

_This version does not introduce any user-facing changes._

## 2.0.3 — 2025-08-25

_This version does not introduce any user-facing changes._

## 2.0.2 — 2025-08-16

_This version does not introduce any user-facing changes._

## 2.0.1 — 2025-08-15

_This version does not introduce any user-facing changes._

## 2.0.0 — 2025-08-13

_This version does not introduce any user-facing changes._

## 1.6.5 - 2025-07-03

_This version does not introduce any user-facing changes._

## 1.6.4 — 2025-04-30

_This version does not introduce any user-facing changes._

## 1.6.3 — 2025-04-25

_This version does not introduce any user-facing changes._

## 1.6.2 — 2025-04-14

_This version does not introduce any user-facing changes._

## 1.6.1 — 2025-04-09

_This version does not introduce any user-facing changes._

## 1.6.0 — 2025-04-08

_This version does not introduce any user-facing changes._

## 1.5.4 - 2025-01-10

_This version does not introduce any user-facing changes._

## 1.5.3 — 2024-10-22

_This version does not introduce any user-facing changes._

## 1.5.2 — 2024-04-23

_This version does not introduce any user-facing changes._

## 1.5.1 — 2024-04-18

_This version does not introduce any user-facing changes._

## 1.5.0 — 2023-12-12

### 💡 Others

- Move package from `expo/expo-cli` to `expo/expo`. ([#25769](https://github.com/expo/expo/pull/25769) by [@byCedric](https://github.com/byCedric))
