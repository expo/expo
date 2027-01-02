# Changelog

## 0.13.2

### Patch Changes

- Updated dependencies. ([#56069](https://github.com/expo/expo/pull/56069))
  - @expo/require-utils@59.0.1

## 0.13.1

### Patch Changes

- Fix detection of the `sharp` instance installed with `sharp-cli`, so image generation uses `sharp` instead of always falling back to Jimp. ([#52693](https://github.com/expo/expo/pull/52693) by [@velascoamo-guillermo](https://github.com/velascoamo-guillermo))

## 0.13.0

### Minor Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Drop the getenv dependency. ([#52932](https://github.com/expo/expo/pull/52932) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#52102](https://github.com/expo/expo/pull/52102), [#52831](https://github.com/expo/expo/pull/52831), [#55229](https://github.com/expo/expo/pull/55229))
  - @expo/require-utils@59.0.0

## 0.12.5

### Patch Changes

- Updated dependencies. ([#51535](https://github.com/expo/expo/pull/51535))
  - @expo/require-utils@58.0.4

## 0.12.4

### Patch Changes

- Updated dependencies. ([#51076](https://github.com/expo/expo/pull/51076), [#51080](https://github.com/expo/expo/pull/51080), [#51089](https://github.com/expo/expo/pull/51089))
  - @expo/require-utils@58.0.3

## 0.12.3

### Patch Changes

- Bump `semver` to `^7.7.4`. ([#50391](https://github.com/expo/expo/pull/50391) by [@hassankhan](https://github.com/hassankhan))

## 0.12.2

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762))
  - @expo/require-utils@58.0.2

## 0.12.1 — 2026-09-21

### 🐛 Bug fixes

- Fix `Invalid mimeType` error for images with uppercase file extensions, such as `icon.PNG`. ([#50298](https://github.com/expo/expo/pull/50298) by [@tahakocal](https://github.com/tahakocal))

## 0.12.0 — 2026-09-10

_This version does not introduce any user-facing changes._

## 0.11.4 - 2026-07-22

_This version does not introduce any user-facing changes._

## 0.11.3 - 2026-07-15

_This version does not introduce any user-facing changes._

## 0.11.2 - 2026-07-15

_This version does not introduce any user-facing changes._

## 0.11.1 - 2026-07-03

_This version does not introduce any user-facing changes._

## 0.11.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 0.10.1 — 2026-05-23

_This version does not introduce any user-facing changes._

## 0.10.0 — 2026-05-20

### 💡 Others

- Bump to `@expo/spawn-async@^1.8.0` ([#45999](https://github.com/expo/expo/pull/45999) by [@kitten](https://github.com/kitten))

## 0.9.3 — 2026-05-15

_This version does not introduce any user-facing changes._

## 0.9.2 — 2026-05-08

_This version does not introduce any user-facing changes._

## 0.9.1 — 2026-05-06

_This version does not introduce any user-facing changes._

## 0.9.0 — 2026-05-05

_This version does not introduce any user-facing changes._

## 0.8.14 - 2026-05-05

_This version does not introduce any user-facing changes._

## 0.8.13 - 2026-04-09

### 💡 Others

- Use `@expo/require-utils` for sharp resolution ([#44236](https://github.com/expo/expo/pull/44236) by [@kitten](https://github.com/kitten))

## 0.8.12 — 2026-02-03

_This version does not introduce any user-facing changes._

## 0.8.11 — 2026-01-26

### 💡 Others

- Drop `unique-string` and `temp-dir` dependencies ([#42480](https://github.com/expo/expo/pull/42480) by [@kitten](https://github.com/kitten))
- Improve global resolution for `sharp-cli` resolution ([#42513](https://github.com/expo/expo/pull/42513) by [@kitten](https://github.com/kitten))

## 0.8.10 — 2026-01-22

_This version does not introduce any user-facing changes._

## 0.8.9 — 2026-01-21

_This version does not introduce any user-facing changes._

## 0.8.8 - 2025-12-05

_This version does not introduce any user-facing changes._

## 0.8.7 — 2025-09-10

_This version does not introduce any user-facing changes._

## 0.8.6 — 2025-09-02

_This version does not introduce any user-facing changes._

## 0.8.5 — 2025-08-31

_This version does not introduce any user-facing changes._

## 0.8.4 — 2025-08-27

_This version does not introduce any user-facing changes._

## 0.8.3 — 2025-08-25

_This version does not introduce any user-facing changes._

## 0.8.2 — 2025-08-16

_This version does not introduce any user-facing changes._

## 0.8.1 — 2025-08-15

_This version does not introduce any user-facing changes._

## 0.8.0 — 2025-08-13

### 🐛 Bug fixes

- Update to `sharp-cli@5.2.0` to support P3 colors in `sharp@0.34.2`. ([#38740](https://github.com/expo/expo/pull/38740) by [@byCedric](https://github.com/byCedric))

## 0.7.6 - 2025-07-03

_This version does not introduce any user-facing changes._

## 0.7.5 - 2025-07-01

### 🐛 Bug fixes

- Update to `getenv@2.0.0` to support upper case boolean environment variables ([#36688](https://github.com/expo/expo/pull/36688) by [@stephenlacy](https://github.com/stephenlacy))

### 💡 Others

- Remove "Please" from warnings and errors ([#36862](https://github.com/expo/expo/pull/36862) by [@brentvatne](https://github.com/brentvatne))

## 0.7.4 — 2025-04-30

_This version does not introduce any user-facing changes._

## 0.7.3 — 2025-04-25

_This version does not introduce any user-facing changes._

## 0.7.2 — 2025-04-14

_This version does not introduce any user-facing changes._

## 0.7.1 — 2025-04-09

_This version does not introduce any user-facing changes._

## 0.7.0 — 2025-04-04

### 💡 Others

- Drop `fs-extra` in favor of `fs`. ([#35036](https://github.com/expo/expo/pull/35036) by [@kitten](https://github.com/kitten))

## 0.6.5 - 2025-02-14

_This version does not introduce any user-facing changes._

## 0.6.4 - 2025-01-10

_This version does not introduce any user-facing changes._

## 0.6.3 — 2024-11-07

_This version does not introduce any user-facing changes._

## 0.6.2 — 2024-11-05

_This version does not introduce any user-facing changes._

## 0.6.1 — 2024-10-31

_This version does not introduce any user-facing changes._

## 0.6.0 — 2024-10-22

### 🎉 New features

- Properly support dark/tinted icon variant generation on Apple platforms. ([#30247](https://github.com/expo/expo/pull/30247) by [@fobos531](https://github.com/fobos531))

### 💡 Others

- Drop `node-fetch` in favor of Node built-in `fetch` for Node 22 support. ([#30554](https://github.com/expo/expo/pull/30554) by [@byCedric](https://github.com/byCedric))
- Drop `tempy` in favor of equivalent code to avoid transitive, deprecated `rimraf` dependency. ([#30832](https://github.com/expo/expo/pull/30832) by [@kitten](https://github.com/kitten))

## 0.5.1 — 2024-04-23

_This version does not introduce any user-facing changes._

## 0.5.0 — 2024-04-18

### 🎉 New features

- Expose `createSquareAsync` to generate a square image from a color. ([#27774](https://github.com/expo/expo/pull/27774) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Fixed vulnerability with update semver from 7.5.3 to 7.5.4. ([#26876](https://github.com/expo/expo/pull/26876) by [@GaelCO](https://github.com/GaelCO))

## 0.4.1 - 2023-12-19

### 💡 Others

- Remove `mime` package. ([#26005](https://github.com/expo/expo/pull/26005) by [@EvanBacon](https://github.com/EvanBacon))

## 0.4.0 — 2023-12-12

### 💡 Others

- Move package from `expo/expo-cli` to `expo/expo`. ([#25556](https://github.com/expo/expo/pull/25556) by [@byCedric](https://github.com/byCedric))
