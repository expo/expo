# Changelog

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Fix the React Navigation codemod skipping supported imports in files that also contain unsupported imports. ([#48941](https://github.com/expo/expo/pull/48941) by [@ahmdshrif](https://github.com/ahmdshrif))
- Fix `sdk-56-expo-router-react-navigation-replace` silently skipping named re-exports (`export { A } from '@react-navigation/...'`), which are now rewritten like named imports. Re-export styles that cannot be rewritten (`export *`, `export * as ns from`, `export v from`, `export { default as X } from`), `jest` module calls (`mock`, `doMock`, `unmock`, `setMock`, `requireActual`, `requireMock`, `createMockFromModule`), and inline `import("...")` types outside call type arguments referencing `@react-navigation/*` modules are reported for manual migration. ([#48942](https://github.com/expo/expo/pull/48942) by [@ahmdshrif](https://github.com/ahmdshrif))

## 58.0.1

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 58.0.0 — 2026-09-10

### 🛠 Breaking changes

- Raise minimum Node.js version to `^22.13.0` ([#47202](https://github.com/expo/expo/pull/47202) by [@kitten](https://github.com/kitten))

## 57.0.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 56.0.4 — 2026-05-15

### 💡 Others

- Fixed unit test failure on Windows. ([#45777](https://github.com/expo/expo/pull/45777) by [@kudo](https://github.com/kudo))

## 56.0.3 — 2026-05-11

### 🎉 New features

- Warn when no paths are specified ([#45411](https://github.com/expo/expo/pull/45411) by [@Ubax](https://github.com/Ubax))

## 56.0.2 — 2026-05-08

### 🎉 New features

- Improve the visiblity of errors for native-stack and drawer imports ([#45546](https://github.com/expo/expo/pull/45546) by [@Ubax](https://github.com/Ubax))

## 56.0.1 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🎉 New features

- Initial version of `expo-codemod` with the `sdk-56-expo-router-react-navigation-replace` transform for migrating React Navigation imports to Expo Router. ([#45324](https://github.com/expo/expo/pull/45324) by [@Ubax](https://github.com/Ubax))
