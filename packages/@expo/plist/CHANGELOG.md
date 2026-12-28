# Changelog

## 0.11.1

### Patch Changes

- Fix `build()` writing the whole underlying buffer for a typed array that views only part of it, such as a `subarray()`, instead of only the bytes it views. ([#51012](https://github.com/expo/expo/pull/51012) by [@pucedoteth](https://github.com/pucedoteth))

## 0.11.0

### Minor Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Drop the base64-js dependency. ([#52929](https://github.com/expo/expo/pull/52929) by [@kitten](https://github.com/kitten))
- Update `@xmldom/xmldom` dependency to `^0.8.15`. ([#54627](https://github.com/expo/expo/pull/54627) by [@tsapeta](https://github.com/tsapeta))

## 0.10.1

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 0.10.0 — 2026-09-16

_This version does not introduce any user-facing changes._

## 0.9.0 — 2026-09-10

_This version does not introduce any user-facing changes._

## 0.8.1 - 2026-07-15

_This version does not introduce any user-facing changes._

## 0.8.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 0.7.0 — 2026-05-20

### 🐛 Bug fixes

- Prevent prototype pollution when parsing plist files ([#45854](https://github.com/expo/expo/pull/45854) by [@kitten](https://github.com/kitten))

## 0.6.1 — 2026-05-06

_This version does not introduce any user-facing changes._

## 0.6.0 — 2026-05-05

_This version does not introduce any user-facing changes._

## 0.5.3 - 2026-05-05

_This version does not introduce any user-facing changes._

## 0.5.2 — 2026-01-26

_This version does not introduce any user-facing changes._

## 0.5.1 — 2026-01-22

_This version does not introduce any user-facing changes._

## 0.5.0 — 2026-01-21

### 💡 Others

- bump base64-js from 1.2.3 to 1.5.1 ([#41211](https://github.com/expo/expo/pull/41211) by [@hassankhan](https://github.com/hassankhan))

## 0.4.8 - 2025-12-05

_This version does not introduce any user-facing changes._

## 0.4.7 — 2025-09-11

_This version does not introduce any user-facing changes._

## 0.4.6 — 2025-09-02

_This version does not introduce any user-facing changes._

## 0.4.5 — 2025-08-31

_This version does not introduce any user-facing changes._

## 0.4.4 — 2025-08-27

_This version does not introduce any user-facing changes._

## 0.4.3 — 2025-08-25

_This version does not introduce any user-facing changes._

## 0.4.2 — 2025-08-16

_This version does not introduce any user-facing changes._

## 0.4.1 — 2025-08-15

_This version does not introduce any user-facing changes._

## 0.4.0 — 2025-08-13

_This version does not introduce any user-facing changes._

## 0.3.5 - 2025-07-03

_This version does not introduce any user-facing changes._

## 0.3.4 — 2025-04-30

_This version does not introduce any user-facing changes._

## 0.3.3 — 2025-04-25

_This version does not introduce any user-facing changes._

## 0.3.2 — 2025-04-14

_This version does not introduce any user-facing changes._

## 0.3.1 — 2025-04-09

_This version does not introduce any user-facing changes._

## 0.3.0 — 2025-04-04

### 💡 Others

- Upgrade to `xmlbuilder@^15.1.1` and `@xmldom/xmldom@^0.8.8` to dedupe dependencies. ([#35342](https://github.com/expo/expo/pull/35342) by [@byCedric](https://github.com/byCedric))

## 0.2.2 - 2025-02-14

_This version does not introduce any user-facing changes._

## 0.2.1 - 2025-01-10

_This version does not introduce any user-facing changes._

## 0.2.0 — 2024-10-22

_This version does not introduce any user-facing changes._

## 0.1.3 — 2024-04-23

_This version does not introduce any user-facing changes._

## 0.1.2 — 2024-04-18

_This version does not introduce any user-facing changes._

## 0.1.0 — 2023-12-12

### 💡 Others

- Move package from `expo/expo-cli` to `expo/expo`. ([#25743](https://github.com/expo/expo/pull/25743) by [@byCedric](https://github.com/byCedric))
