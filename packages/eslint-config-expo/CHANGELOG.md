# Changelog

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Limit the `eslint` peer dependency to versions below 10. `eslint-plugin-react` and `eslint-plugin-import` do not support ESLint 10 yet. ([#53661](https://github.com/expo/expo/pull/53661) by [@Prince-5785](https://github.com/Prince-5785))
- Updated dependencies. ([#55229](https://github.com/expo/expo/pull/55229))
  - eslint-plugin-expo@1.3.0

## 58.0.4

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762))
  - eslint-plugin-expo@1.2.1

## 58.0.3 — 2026-09-28

_This version does not introduce any user-facing changes._

## 58.0.2 — 2026-09-21

_This version does not introduce any user-facing changes._

## 58.0.1 — 2026-09-14

### 💡 Others

- Upgrade React Native to 0.88.0-rc.0 ([#49910](https://github.com/expo/expo/pull/49910) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 58.0.0 — 2026-09-10

_This version does not introduce any user-facing changes._

## 57.0.1 - 2026-07-29

_This version does not introduce any user-facing changes._

## 57.0.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 56.0.4 — 2026-05-13

### 💡 Others

- Bump to `eslint-plugin-react-hooks@^7.0.0` ([#43820](https://github.com/expo/expo/pull/43820) by [@hassankhan](https://github.com/hassankhan))

## 56.0.3 — 2026-05-13

_This version does not introduce any user-facing changes._

## 56.0.2 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.1 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🐛 Bug fixes

- Disable `no-useless-return` for TypeScript files ([#45031](https://github.com/expo/expo/pull/45031) by [@kitten](https://github.com/kitten))

## 55.0.0 — 2026-01-21

### 💡 Others

- Fixed check-packages error on Windows. ([#41194](https://github.com/expo/expo/pull/41194) by [@kudo](https://github.com/kudo))

## 10.0.0 — 2025-08-13

### 🎉 New features

- Add lint rules for Expo DOM Components and the "use dom" directive. ([#36263](https://github.com/expo/expo/pull/36263) by [@EvanBacon](https://github.com/EvanBacon))

## 9.2.0 — 2025-04-30

### 🎉 New features

- Add `no-var` rule to disallow `var`. ([#36488](https://github.com/expo/expo/pull/36488) by [@kadikraman](https://github.com/kadikraman))

## 9.1.1 — 2025-04-25

_This version does not introduce any user-facing changes._

## 9.1.0 — 2025-04-23

### 🎉 New features

- Disallow `require()` for source files and continue to allow for assets. ([#36346](https://github.com/expo/expo/pull/36346) by [@EvanBacon](https://github.com/EvanBacon))

## 9.0.3 — 2025-04-22

### 🎉 New features

- use `react/recommended` plugin. ([#36265](https://github.com/expo/expo/pull/36265) by [@EvanBacon](https://github.com/EvanBacon))

## 9.0.2 — 2025-04-11

### 🐛 Bug fixes

- Define browser globals correctly for flat config. ([#34371](https://github.com/expo/expo/pull/36101) by [@kadikraman](https://github.com/kadikraman))

## 9.0.1 — 2025-04-08

### 🐛 Bug fixes

- Wrap exported config in `defineConfig`. ([#34371](https://github.com/expo/expo/pull/34371) by [@kadikraman](https://github.com/kadikraman))

## 9.0.0 — 2025-04-04

### 🎉 New features

- Support flat config. ([#34653](https://github.com/expo/expo/pull/34653) by [@kadikraman](https://github.com/kadikraman))

### 💡 Others

- Update `@typescript-eslint` dependencies for better compatibility with TypeScript. ([#33849](https://github.com/expo/expo/pull/33849) by [@Simek](https://github.com/Simek))
- Update `eslint-plugin-react-hooks` dependency to new major version. ([#33849](https://github.com/expo/expo/pull/33849) by [@Simek](https://github.com/Simek))

## 8.0.1 — 2024-10-22

### 🐛 Bug fixes

- Enable node globals for `metro.config.js` ([#32203](https://github.com/expo/expo/pull/32203) by [@kadikraman](https://github.com/kadikraman))

## 8.0.0 — 2024-10-22

### 🛠 Breaking changes

- Update `@typescript-eslint` dependencies to new major version, migrate rule set. ([#31571](https://github.com/expo/expo/pull/31571) by [@Simek](https://github.com/Simek))

## 7.1.2 — 2024-04-24

_This version does not introduce any user-facing changes._

## 7.1.1 — 2024-04-22

_This version does not introduce any user-facing changes._

## 7.1.0 — 2024-04-18

### 🎉 New features

- Opt into explicit rules from `eslint-plugin-react`. ([#28032](https://github.com/expo/expo/pull/28032) by [@kadikraman](https://github.com/kadikraman))

## 7.0.0 — 2024-04-03

### 🛠 Breaking changes

Create a minimal ESLint config for Expo projects.
