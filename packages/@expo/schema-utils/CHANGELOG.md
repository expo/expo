# Changelog

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- [Internal] Add a custom `url` format for WHATWG URL validation in Expo CLI. ([#52599](https://github.com/expo/expo/pull/52599) by [@kitten](https://github.com/kitten))

## 58.0.2

### Patch Changes

- Fix `visit` reporting every `oneOf` and `anyOf` branch, and both `then` and `else`, whatever the value. It now visits only the branches that apply to the value, and a matching `if` itself. A boolean `if` selects `then` or `else`. A branch that cannot be evaluated, such as one with an unsupported `format`, is still visited. ([#51635](https://github.com/expo/expo/pull/51635) by [@brentvatne](https://github.com/brentvatne))

## 58.0.1

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 58.0.0 — 2026-09-10

### 🎉 New features

- Add `visit` to walk a value against a JSON schema ([#47340](https://github.com/expo/expo/pull/47340) by [@kitten](https://github.com/kitten))

## 57.0.2 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 56.0.1 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

_This version does not introduce any user-facing changes._

## 55.0.4 - 2026-05-05

_This version does not introduce any user-facing changes._

## 55.0.3 - 2026-04-07

### 🐛 Bug fixes

- Update types to accept `$id` and change `exclusiveMinimum`/`exclusiveMaximum` to accept `number` for Draft 06 spec ([#44510](https://github.com/expo/expo/pull/44510) by [@Nedunchezhiyan-M](https://github.com/Nedunchezhiyan-M))

## 55.0.2 — 2026-01-26

_This version does not introduce any user-facing changes._

## 55.0.1 — 2026-01-22

_This version does not introduce any user-facing changes._

## 55.0.0 — 2026-01-21

### 💡 Others

- Add `JSONSchema` generic to carry shadow type for validated schema ([#42215](https://github.com/expo/expo/pull/42215) by [@kitten](https://github.com/kitten))

## 0.1.8 - 2025-12-04

_This version does not introduce any user-facing changes._

## 0.1.7 — 2025-09-11

_This version does not introduce any user-facing changes._

## 0.1.6 — 2025-09-02

_This version does not introduce any user-facing changes._

## 0.1.5 — 2025-08-31

_This version does not introduce any user-facing changes._

## 0.1.4 — 2025-08-27

_This version does not introduce any user-facing changes._

## 0.1.3 — 2025-08-25

_This version does not introduce any user-facing changes._

## 0.1.2 — 2025-08-16

_This version does not introduce any user-facing changes._

## 0.1.1 — 2025-08-15

_This version does not introduce any user-facing changes._

## 0.1.0 — 2025-08-15

_This version does not introduce any user-facing changes._
