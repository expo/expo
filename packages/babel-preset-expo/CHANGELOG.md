# Changelog

## 59.0.7

No changes in this release.

## 59.0.6

No changes in this release.

## 59.0.5

No changes in this release.

## 59.0.4

### Patch Changes

- Fix the env-vars plugin keeping the last transformed file in memory in each Metro transform worker. ([#55558](https://github.com/expo/expo/pull/55558) by [@yhpark](https://github.com/yhpark))
- Handle `export { loader }`, `export { getData as loader }`, and `export { loader } from './file'` in Expo Router routes. Keep the exported helpers that a loader uses in loader bundles. ([#55275](https://github.com/expo/expo/pull/55275) by [@hassankhan](https://github.com/hassankhan))

## 59.0.3

No changes in this release.

## 59.0.2

### Patch Changes

- Parse Flow files with `flow-parser` instead of `hermes-parser`, which adds support for newer Flow syntax, such as variance modifiers on mapped types, when Babel runs outside Metro (for example, in Jest). ([#55596](https://github.com/expo/expo/pull/55596) by [@robhogan](https://github.com/robhogan))
- Upgrade `react-native-web` and `babel-plugin-react-native-web` to 0.22.0. ([#55516](https://github.com/expo/expo/pull/55516) by [@zoontek](https://github.com/zoontek))

## 59.0.1

### Patch Changes

- Upgrade `react-native-web` and `babel-plugin-react-native-web` to 0.22.0-rc.1. ([#55274](https://github.com/expo/expo/pull/55274) by [@zoontek](https://github.com/zoontek))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Upgrade React Native to 0.88.1. ([#52403](https://github.com/expo/expo/pull/52403) by [@intergalacticspacehighway](https://github.com/intergalacticspacehighway))
- Fix Hermes production compilation of async arrow functions with destructured rest parameters. ([#52991](https://github.com/expo/expo/pull/52991) by [@kitten](https://github.com/kitten))
- Upgrade `react-native-web` and `babel-plugin-react-native-web` to 0.22.0-rc.0 (ESM only). `expo/types` now uses `react-native-web/types`. ([#53663](https://github.com/expo/expo/pull/53663) by [@zoontek](https://github.com/zoontek))
- Register the exports of `"use server"` files as React does: register only exports that are functions, after the module body runs, and support re-exported, destructured, class, enum, namespace, and default expression exports. Namespace and type exports are no longer Server Function references, and client references support export names that are not identifiers. ([#54693](https://github.com/expo/expo/pull/54693) by [@kitten](https://github.com/kitten))
- Use project-relative paths for `use dom` component references in development, production, and transform metadata to avoid Metro cache pollution and corruption. ([#55141](https://github.com/expo/expo/pull/55141) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#52224](https://github.com/expo/expo/pull/52224), [#53258](https://github.com/expo/expo/pull/53258), [#52652](https://github.com/expo/expo/pull/52652), [#49017](https://github.com/expo/expo/pull/49017), [#53287](https://github.com/expo/expo/pull/53287), [#53866](https://github.com/expo/expo/pull/53866), [#52355](https://github.com/expo/expo/pull/52355), [#55229](https://github.com/expo/expo/pull/55229), [#54983](https://github.com/expo/expo/pull/54983), [#53701](https://github.com/expo/expo/pull/53701), [#51524](https://github.com/expo/expo/pull/51524), [#53704](https://github.com/expo/expo/pull/53704), [#53383](https://github.com/expo/expo/pull/53383), [#53233](https://github.com/expo/expo/pull/53233), [#53206](https://github.com/expo/expo/pull/53206), [#52303](https://github.com/expo/expo/pull/52303), [#52920](https://github.com/expo/expo/pull/52920), [#52921](https://github.com/expo/expo/pull/52921), [#52919](https://github.com/expo/expo/pull/52919), [#54338](https://github.com/expo/expo/pull/54338), [#52507](https://github.com/expo/expo/pull/52507))
  - expo-widgets@59.0.0

## 58.0.20

No changes in this release.

## 58.0.19

No changes in this release.

## 58.0.18

### Patch Changes

- Drop Hermes v1 transform workaround plugins. Three transforms existed to work around Hermes v1 issues, which have since been resolved in Hermes 260318099.0.x. ([#51687](https://github.com/expo/expo/pull/51687) by [@kitten](https://github.com/kitten))

## 58.0.17

No changes in this release.

## 58.0.16

No changes in this release.

## 58.0.15

### Patch Changes

- Upgrade React Native to 0.88.0. ([#51613](https://github.com/expo/expo/pull/51613) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- [Internal] Drop unused `EXPO_PROJECT_ROOT` and `EXPO_ROUTER_ABS_APP_ROOT` variables and corresponding invalidation. ([#51540](https://github.com/expo/expo/pull/51540) by [@kitten](https://github.com/kitten))

## 58.0.14

### Patch Changes

- Update to `@expo/metro@~58.0.0` (promoted to stable for SDK 58). ([#51549](https://github.com/expo/expo/pull/51549) by [@kitten](https://github.com/kitten))

## 58.0.13

No changes in this release.

## 58.0.12

### Patch Changes

- [Internal] Bump `babel-plugin-react-native-web` to `~0.21.4`. ([#51260](https://github.com/expo/expo/pull/51260) by [@zoontek](https://github.com/zoontek))
- Remapped `import.meta.url` under Jest to the module's `file://` URL. `jest-expo` now reports `bundler: 'jest'` to Babel. ([#51110](https://github.com/expo/expo/pull/51110) by [@abappi19](https://github.com/abappi19))

## 58.0.11

### Patch Changes

- [Internal] Bootstrap React Native through `react-native/setup-env` instead of `InitializeCore`. ([#50863](https://github.com/expo/expo/pull/50863) by [@huntie](https://github.com/huntie))
- [Internal] Import React Native internals from `react-native/unstable-internals-do-not-use`. ([#50860](https://github.com/expo/expo/pull/50860) by [@huntie](https://github.com/huntie))

## 58.0.10

No changes in this release.

## 58.0.9

### Patch Changes

- [Internal] Bump `babel-plugin-react-native-web` to `~0.21.3`. ([#50458](https://github.com/expo/expo/pull/50458) by [@hassankhan](https://github.com/hassankhan))

## 58.0.8

No changes in this release.

## 58.0.7

No changes in this release.

## 58.0.6

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))

## 58.0.5 — 2026-09-28

_This version does not introduce any user-facing changes._

## 58.0.4 — 2026-09-21

_This version does not introduce any user-facing changes._

## 58.0.3 — 2026-09-16

### 🐛 Bug fixes

- Record inlined `EXPO_PUBLIC_*` env vars in `cacheVary` metadata so the value is invalidating when it changes ([#47750](https://github.com/expo/expo/pull/47750) by [@kitten](https://github.com/kitten))
- Inline `EXPO_PUBLIC_USE_RN_FETCH` as `undefined` inside `node_modules` when the flag is unset to allow cache invaliation as intended ([#47750](https://github.com/expo/expo/pull/47750) by [@kitten](https://github.com/kitten))

## 58.0.2 — 2026-09-15

### 💡 Others

- Bump to `@expo/metro@58.0.0-rc.0` and `metro@0.87.1` ([#50135](https://github.com/expo/expo/pull/50135) by [@robhogan](https://github.com/robhogan))

## 58.0.1 — 2026-09-14

### 💡 Others

- Upgrade React Native to 0.88.0-rc.0 ([#49910](https://github.com/expo/expo/pull/49910) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 58.0.0 — 2026-09-10

### 🎉 New features

- Add `ios`, `android`, `macos`, `tvos` per-platform override support ([#46508](https://github.com/expo/expo/pull/46508) by [@kitten](https://github.com/kitten))

### 🐛 Bug fixes

- Escape backslashes when serializing `'widget'` functions so escape sequences like `\n` in a widget layout survive the template-literal round-trip instead of corrupting the stored function and crashing the widget with `SyntaxError: Unexpected EOF`. ([#47626](https://github.com/expo/expo/pull/47626) by [@alecmolloy](https://github.com/alecmolloy))
- Fix legacy decorators on class properties when corresponding class transforms are disabled, which the decorators plugin relies on ([#47724](https://github.com/expo/expo/pull/47724) by [@Gitarcitano](https://github.com/Gitarcitano), [@kitten](https://github.com/kitten))
- Disable `@babel/plugin-transform-object-rest-spread` in Hermes v1 and Modern Web sub-presets. The ordering dependence on `@babel/plugin-transform-destructuring` could cause computed exclusion to be missed ([#49278](https://github.com/expo/expo/pull/49278) by [@kitten](https://github.com/kitten))

### 💡 Others

- Bump to `@expo/metro@56.1.0` and `metro@0.84.6` ([#49671](https://github.com/expo/expo/pull/49671) by [@robhogan](https://github.com/robhogan))

## 57.0.5 - 2026-07-29

_This version does not introduce any user-facing changes._

## 57.0.4 - 2026-07-22

_This version does not introduce any user-facing changes._

## 57.0.3 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.2 - 2026-07-07

_This version does not introduce any user-facing changes._

## 57.0.1 - 2026-06-30

_This version does not introduce any user-facing changes._

## 57.0.0 - 2026-06-25

### 🐛 Bug fixes

- Bump `babel-plugin-syntax-hermes-parser` to `^0.36.0` to parse newer Flow syntax (e.g. `readonly` property modifiers) shipped in recent React Native versions ([#46636](https://github.com/expo/expo/pull/46636) by [@zoontek](https://github.com/zoontek))
- Inline `EXPO_PUBLIC_USE_RN_FETCH` inside `node_modules` so the `expo/fetch` opt-out works in production builds. ([#46986](https://github.com/expo/expo/pull/46986) by [@intergalacticspacehighway](https://github.com/intergalacticspacehighway))

## 56.0.15 - 2026-06-10

_This version does not introduce any user-facing changes._

## 56.0.14 - 2026-05-29

_This version does not introduce any user-facing changes._

## 56.0.13 — 2026-05-26

_This version does not introduce any user-facing changes._

## 56.0.12 — 2026-05-23

_This version does not introduce any user-facing changes._

## 56.0.11 — 2026-05-21

_This version does not introduce any user-facing changes._

## 56.0.10 — 2026-05-20

_This version does not introduce any user-facing changes._

## 56.0.9 — 2026-05-19

### 💡 Others

- Enforce `routerRoot` to be within `projectRoot` ([#45892](https://github.com/expo/expo/pull/45892) by [@kitten](https://github.com/kitten))

## 56.0.8 — 2026-05-13

_This version does not introduce any user-facing changes._

## 56.0.7 — 2026-05-13

_This version does not introduce any user-facing changes._

## 56.0.6 — 2026-05-11

### 🐛 Bug fixes

- Apply fix-up transform for Hermes v1 250829098 resolving undefined for async arrow functions with non-simple params ([#45601](https://github.com/expo/expo/pull/45601) by [@kitten](https://github.com/kitten))
- Apply fix-up transform for Hermes v1 250829098 misdeclaring classes in finally blocks ([#45601](https://github.com/expo/expo/pull/45601) by [@kitten](https://github.com/kitten))
- Apply fix-up transform for Hermes v1 250829098 mishandling super.prop accesses in computed object property methods ([#45601](https://github.com/expo/expo/pull/45601) by [@kitten](https://github.com/kitten))

## 56.0.5 — 2026-05-08

_This version does not introduce any user-facing changes._

## 56.0.4 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.3 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.2 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.1 — 2026-05-05

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🛠 Breaking changes

- Enable `import.meta` transform by default and rename option to `transformImportMeta` ([#44239](https://github.com/expo/expo/pull/44239) by [@kitten](https://github.com/kitten))
- Refactor to split Hermes v0/v1 configs and fork away from `@react-native/babel-preset` ([#45337](https://github.com/expo/expo/pull/45337) by [@kitten](https://github.com/kitten))
- Trim Hermes v1 preset to remove transforms for syntax that Hermes now supports ([#45345](https://github.com/expo/expo/pull/45345) by [@kitten](https://github.com/kitten))

### 🎉 New features

- Add support for metadata in streaming SSR ([#44731](https://github.com/expo/expo/pull/44731) by [@hassankhan](https://github.com/hassankhan))

### 🐛 Bug fixes

- Update plugin detection to resolve from project root ([#44197](https://github.com/expo/expo/pull/44197) by [@kitten](https://github.com/kitten))
- Fixed DOM Components rendering issues on Android 9 devices. ([#43156](https://github.com/expo/expo/pull/43156) by [@kudo](https://github.com/kudo))

### 💡 Others

- Remove @babel/plugin-transform-parameters require when using Hermes v1 ([#43080](https://github.com/expo/expo/pull/43080) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Delete Hermes v1 detection as it's the default ([#45263](https://github.com/expo/expo/pull/45263) by [@kitten](https://github.com/kitten))
- Added `@expo/ui/babel-plugin` when `@expo/ui` is installed. ([#45217](https://github.com/expo/expo/pull/45217) by [@kudo](https://github.com/kudo))
- Update JSX (`react-jsx`) transform to skip deprecated `react-display-name` transform, only apply pure annotations to production builds, and skip legacy source/self transforms when the automatic runtime is used ([#45351](https://github.com/expo/expo/pull/45351) by [@kitten](https://github.com/kitten))
- Apply `@babel/plugin-proposal-decorators` lazily ([#45353](https://github.com/expo/expo/pull/45353) by [@kitten](https://github.com/kitten))
- Optimize vendored `warn-on-deep-rn-imports` plugin ([#45354](https://github.com/expo/expo/pull/45354) by [@kitten](https://github.com/kitten))
- [Internal] Cache `resolveModule` results in case of Babel config reevaluations ([#45405](https://github.com/expo/expo/pull/45405) by [@kitten](https://github.com/kitten))

### ⚠️ Notices

- Added support for React Native 0.84.x. ([#43018](https://github.com/expo/expo/pull/43018) by [@chrfalch](https://github.com/chrfalch))

## 55.0.21 - 2026-05-05

_This version does not introduce any user-facing changes._

## 55.0.20 - 2026-05-04

_This version does not introduce any user-facing changes._

## 55.0.19 - 2026-05-01

_This version does not introduce any user-facing changes._

## 55.0.18 - 2026-04-21

_This version does not introduce any user-facing changes._

## 55.0.17 - 2026-04-10

_This version does not introduce any user-facing changes._

## 55.0.16 - 2026-04-07

_This version does not introduce any user-facing changes._

## 55.0.15 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.14 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.13 - 2026-03-27

_This version does not introduce any user-facing changes._

## 55.0.12 - 2026-03-18

_This version does not introduce any user-facing changes._

## 55.0.11 - 2026-03-11

_This version does not introduce any user-facing changes._

## 55.0.10 - 2026-02-27

### 🐛 Bug fixes

- Fix `"use no memo"` and `"use no forget"` default opt-out directives being ineffective in react-compiler transform ([#43521](https://github.com/expo/expo/pull/43521) by [@Titozzz](https://github.com/Titozzz), [@kitten](https://github.com/kitten))

## 55.0.9 - 2026-02-26

### 🐛 Bug fixes

- Opt `"widget"` functions for `expo-widgets` out of react-compiler ([#43451](https://github.com/expo/expo/pull/43451) by [@kitten](https://github.com/kitten))

## 55.0.8 — 2026-02-25

### 💡 Others

- Bump to `babel-plugin-syntax-hermes-parser@^0.32.0` ([#43429](https://github.com/expo/expo/pull/43429) by [@kitten](https://github.com/kitten))

## 55.0.7 — 2026-02-25

_This version does not introduce any user-facing changes._

## 55.0.6 — 2026-02-20

### 🐛 Bug fixes

- Strip loaders from server bundles ([#43212](https://github.com/expo/expo/pull/43212) by [@hassankhan](https://github.com/hassankhan))

## 55.0.5 — 2026-02-16

_This version does not introduce any user-facing changes._

## 55.0.4 — 2026-02-08

### 🎉 New features

- Add babel plugin for `expo-widgets`. ([#42941](https://github.com/expo/expo/pull/42941) by [@jakex7](https://github.com/jakex7))

## 55.0.3 — 2026-02-03

### 💡 Others

- Add missing support for inlining environment variables as optional member expressions ([#42752](https://github.com/expo/expo/pull/42752) by [@kitten](https://github.com/kitten))

## 55.0.2 — 2026-01-26

_This version does not introduce any user-facing changes._

## 55.0.1 — 2026-01-22

_This version does not introduce any user-facing changes._

## 55.0.0 — 2026-01-21

### 🎉 New features

- Improve performance of Expo Router babel plugins. ([#41693](https://github.com/expo/expo/pull/41693) by [@EvanBacon](https://github.com/EvanBacon))
- Ensure `loader()` functions are stripped from client bundles ([#40670](https://github.com/expo/expo/pull/40670) by [@hassankhan](https://github.com/hassankhan))
- Add support for server data loaders in server export mode ([#41934](https://github.com/expo/expo/pull/41934) by [@hassankhan](https://github.com/hassankhan))

### 🐛 Bug fixes

- Resolve app root for each file to support bun monorepos. ([#42315](https://github.com/expo/expo/pull/42315) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Bump to `@expo/metro@54.2.0` and `metro@0.83.3` ([#41142](https://github.com/expo/expo/pull/41142) by [@kitten](https://github.com/kitten))

### ⚠️ Notices

- Added support for React Native 0.82.x. ([#39678](https://github.com/expo/expo/pull/39678) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Added support for React Native 0.83.x. ([#41564](https://github.com/expo/expo/pull/41564) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 54.0.8 - 2025-12-05

_This version does not introduce any user-facing changes._

## 54.0.7 - 2025-11-07

### 🐛 Bug fixes

- Ensure React Fast Refresh is disabled in `jest-expo` and other non-Expo environments ([#40774](https://github.com/expo/expo/pull/40774) by [@kitten](https://github.com/kitten))

### 💡 Others

- Add `enableReactFastRefresh` option to allow force-disabling `react-refresh` ([#40774](https://github.com/expo/expo/pull/40774) by [@kitten](https://github.com/kitten))

## 54.0.6 - 2025-10-21

_This version does not introduce any user-facing changes._

## 54.0.5 - 2025-10-20

### 💡 Others

- Bump to `@expo/metro@54.1.0` and `metro@0.83.2` ([#39826](https://github.com/expo/expo/pull/39826) by [@kitten](https://github.com/kitten))

## 54.0.4 - 2025-10-09

### 💡 Others

- Update to `babel-plugin-react-compiler@^1.0.0` ([#40281](https://github.com/expo/expo/pull/40281) by [@kitten](https://github.com/kitten))

## 54.0.3 - 2025-09-22

### 💡 Others

- Remove unused module check. ([#39822](https://github.com/expo/expo/pull/39822) by [@EvanBacon](https://github.com/EvanBacon))

## 54.0.2 - 2025-09-18

_This version does not introduce any user-facing changes._

## 54.0.1 — 2025-09-12

### 🐛 Bug fixes

- Realign `babel-plugin-syntax-hermes-parser@^0.29.1` with `react-native@0.81.4`. ([#39600](https://github.com/expo/expo/pull/39600) by [@byCedric](https://github.com/byCedric))

## 54.0.0 — 2025-09-10

_This version does not introduce any user-facing changes._

## 14.0.6 — 2025-09-02

_This version does not introduce any user-facing changes._

## 14.0.5 — 2025-08-31

_This version does not introduce any user-facing changes._

## 14.0.4 — 2025-08-27

### 💡 Others

- Set default `@babel/runtime` minimum version to the project's installed version, if any (as determined by `@expo/metro-config`), or `^7.20.0` ([#39040](https://github.com/expo/expo/pull/39040) by [@kitten](https://github.com/kitten))

## 14.0.3 — 2025-08-25

_This version does not introduce any user-facing changes._

## 14.0.2 — 2025-08-16

_This version does not introduce any user-facing changes._

## 14.0.1 — 2025-08-15

_This version does not introduce any user-facing changes._

## 14.0.0 — 2025-08-13

### 🎉 New features

- Add support for `@babel/plugin-transform-class-static-block` on web and native. ([#37495](https://github.com/expo/expo/pull/37495) by [@EvanBacon](https://github.com/EvanBacon))
- Add `worklets` option to enable/disable Worklets Babel plugin ([#36783](https://github.com/expo/expo/pull/36783) by [@tjzel](https://github.com/tjzel))

### 🐛 Bug fixes

- Define default `@babel/runtime` minimum version as `^7.20.0` by default ([#38790](https://github.com/expo/expo/pull/38790) by [@kitten](https://github.com/kitten))

### 💡 Others

- Upgrade react-compiler to `19.1.0-rc.2`. ([#38309](https://github.com/expo/expo/pull/38309) by [@EvanBacon](https://github.com/EvanBacon))
- Add fork of `@babel/transform-export-namespace-from` to preserve location of the transformed import/export statements ([#38042](https://github.com/expo/expo/pull/38042) by [@krystofwoldrich](https://github.com/krystofwoldrich))
- Remove Babel value-imports instead only relying on types and the `@babel/core` instance passed to the preset and plugins ([#38171](https://github.com/expo/expo/pull/38171) by [@kitten](https://github.com/kitten))
- Updated test snapshot. ([#38430](https://github.com/expo/expo/pull/38430) by [@kudo](https://github.com/kudo))
- Replace `react-refresh` dependency with peer dependency fulfilled by `expo` ([#38562](https://github.com/expo/expo/pull/38562) by [@kitten](https://github.com/kitten))
- Add optional reverse peer dependency on `expo` (for inline-manifest plugin) ([#38600](https://github.com/expo/expo/pull/38600) by [@kitten](https://github.com/kitten))

### ⚠️ Notices

- Added support for React Native 0.80.x. ([#37400](https://github.com/expo/expo/pull/37400) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 📚 3rd party library updates

- Bumped `react-native-web` and `babel-plugin-react-native-web` to 0.21.0. ([#38425](https://github.com/expo/expo/pull/38425) by [@kudo](https://github.com/kudo))

## 13.2.3 - 2025-07-03

_This version does not introduce any user-facing changes._

## 13.2.2 - 2025-07-02

_This version does not introduce any user-facing changes._

## 13.2.1 - 2025-06-18

_This version does not introduce any user-facing changes._

## 13.2.0 - 2025-06-04

### 🎉 New features

- Pass `disableDeepImportWarnings` option to the `@react-native/babel-preset` ([#36362](https://github.com/expo/expo/pull/36362) by [@coado](https://github.com/coado))

### 🐛 Bug fixes

- Disable `minifyTypeofWindow` for Web to prevent breaking Web Worker targets ([#36773](https://github.com/expo/expo/pull/36773) by [@kitten](https://github.com/kitten))

### 💡 Others

- Remove "Please" from warnings and errors ([#36862](https://github.com/expo/expo/pull/36862) by [@brentvatne](https://github.com/brentvatne))

## 13.1.11 — 2025-05-01

_This version does not introduce any user-facing changes._

## 13.1.10 — 2025-04-30

_This version does not introduce any user-facing changes._

## 13.1.9 — 2025-04-30

### 🐛 Bug fixes

- Force disable `enableBabelRuntime` for when (new) Babel caller `type` input is `'script'` ([#36463](https://github.com/expo/expo/pull/36463) by [@kitten](https://github.com/kitten))

## 13.1.8 — 2025-04-28

### 🎉 New features

- Always enable `import.meta` polyfill for server bundles. ([#36380](https://github.com/expo/expo/pull/36380) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Remove absolute paths from server components output. ([#35276](https://github.com/expo/expo/pull/35276) by [@EvanBacon](https://github.com/EvanBacon))

## 13.1.7 — 2025-04-25

_This version does not introduce any user-facing changes._

## 13.1.6 — 2025-04-23

### 🎉 New features

- Add hot reloading for environment variables. ([#36189](https://github.com/expo/expo/pull/36189) by [@EvanBacon](https://github.com/EvanBacon))

## 13.1.5 — 2025-04-21

_This version does not introduce any user-facing changes._

## 13.1.4 — 2025-04-14

_This version does not introduce any user-facing changes._

## 13.1.3 — 2025-04-11

### 💡 Others

- Throwing an error if people having `import.meta` in code but not enabled `unstable_transformImportMeta`. ([#36074](https://github.com/expo/expo/pull/36074) by [@kudo](https://github.com/kudo))

## 13.1.2 — 2025-04-11

### 🎉 New features

- Update React Compiler support for React 19. ([#36081](https://github.com/expo/expo/pull/36081) by [@EvanBacon](https://github.com/EvanBacon))

## 13.1.1 — 2025-04-09

_This version does not introduce any user-facing changes._

## 13.1.0 — 2025-04-08

### 🎉 New features

- Use `registerClientReference` for client components and assert unsupported syntax. ([#35957](https://github.com/expo/expo/pull/35957) by [@EvanBacon](https://github.com/EvanBacon))

## 13.0.0 — 2025-04-04

### 🛠 Breaking changes

- upgrade RN to 0.78 ([#35050](https://github.com/expo/expo/pull/35050) by [@vonovak](https://github.com/vonovak))

### 🎉 New features

- Add add support for TypeScript exports in React Server Actions. ([#35859](https://github.com/expo/expo/pull/35859) by [@EvanBacon](https://github.com/EvanBacon))
- Add `decorators` option to configure the `@babel/plugin-proposal-decorators` plugin. ([#34647](https://github.com/expo/expo/pull/34647) by [@EvanBacon](https://github.com/EvanBacon))
- Add `babel-plugin-syntax-hermes-parser` to the server preset for native RSC. ([#34213](https://github.com/expo/expo/pull/34213) by [@EvanBacon](https://github.com/EvanBacon))
- Add `displayName` to DOM components for better debugging. ([#33369](https://github.com/expo/expo/pull/33369) by [@EvanBacon](https://github.com/EvanBacon))
- Added `import.meta` transform plugin. ([#34756](https://github.com/expo/expo/pull/34756) by [@kudo](https://github.com/kudo))

### 🐛 Bug fixes

- Fix namespace type export stripping. ([#35859](https://github.com/expo/expo/pull/35859) by [@EvanBacon](https://github.com/EvanBacon))
- Add all missing dependencies for package resolution with NPM. ([#34628](https://github.com/expo/expo/pull/34628) by [@EvanBacon](https://github.com/EvanBacon))

## 12.0.10 - 2025-03-31

_This version does not introduce any user-facing changes._

## 12.0.9 - 2025-02-20

### 🐛 Bug fixes

- Fixed EAS Update support for DOM Components. ([#35042](https://github.com/expo/expo/pull/35042) by [@kudo](https://github.com/kudo))

## 12.0.8 - 2025-02-14

_This version does not introduce any user-facing changes._

## 12.0.7 - 2025-02-06

_This version does not introduce any user-facing changes._

## 12.0.5 - 2025-01-08

### 🐛 Bug fixes

- Fix server action scope position during extraction. ([#33933](https://github.com/expo/expo/pull/33933) by [@EvanBacon](https://github.com/EvanBacon))

## 12.0.4 - 2024-12-10

### 🐛 Bug fixes

- Test for UNIX paths when removing console polyfill from RSC client output. ([#33397](https://github.com/expo/expo/pull/33397) by [@byCedric](https://github.com/byCedric))
- Add support for `TSInterfaceDeclaration` in server component plugin. ([#33121](https://github.com/expo/expo/pull/33121) by [@EvanBacon](https://github.com/EvanBacon))

## 12.0.3 - 2024-11-29

_This version does not introduce any user-facing changes._

## 12.0.2 — 2024-11-22

_This version does not introduce any user-facing changes._

## 12.0.1 — 2024-11-14

_This version does not introduce any user-facing changes._

## 12.0.0 — 2024-11-11

_This version does not introduce any user-facing changes._

## 12.0.0-preview.6 — 2024-11-07

### 🎉 New features

- Support hoisting for inlined server actions. ([#32633](https://github.com/expo/expo/pull/32633) by [@EvanBacon](https://github.com/EvanBacon))

## 12.0.0-preview.5 — 2024-11-04

### 💡 Others

- Added EAS Updates support for DOM Components. ([#32502](https://github.com/expo/expo/pull/32502) by [@kudo](https://github.com/kudo))

## 12.0.0-preview.4 — 2024-10-31

### 🐛 Bug fixes

- Don't assert `client-only` in SSR bundles. ([#32479](https://github.com/expo/expo/pull/32479) by [@EvanBacon](https://github.com/EvanBacon))

## 12.0.0-preview.3 — 2024-10-30

### 🎉 New features

- Add support for server actions that use `export default`. ([#32458](https://github.com/expo/expo/pull/32458) by [@EvanBacon](https://github.com/EvanBacon))

## 12.0.0-preview.2 — 2024-10-29

### 🎉 New features

- Assert that layout routes and API routes cannot be DOM components. ([#32422](https://github.com/expo/expo/pull/32422) by [@EvanBacon](https://github.com/EvanBacon))

## 12.0.0-preview.1 — 2024-10-24

_This version does not introduce any user-facing changes._

## 12.0.0-preview.0 — 2024-10-22

### 🎉 New features

- Add experimental support for React Server Actions in Expo Router. ([#31959](https://github.com/expo/expo/pull/31959) by [@EvanBacon](https://github.com/EvanBacon))
- Add support for inlining constants for native server environments. ([#30586](https://github.com/expo/expo/pull/30586) by [@EvanBacon](https://github.com/EvanBacon))
- Add basic support for using DOM Components in React Server Components projects. ([#31080](https://github.com/expo/expo/pull/31080) by [@EvanBacon](https://github.com/EvanBacon))
- Add initial version of DOM Components and expose `expoDomComponentReference` on metadata. ([#30938](https://github.com/expo/expo/pull/30938) by [@EvanBacon](https://github.com/EvanBacon))
- Add `hasCjsExports` metadata for tracking static exports. ([#30111](https://github.com/expo/expo/pull/30111) by [@EvanBacon](https://github.com/EvanBacon))
- Add `process.env.EXPO_SERVER` for detecting when the JS was bundled for a server or react server environment. ([#30147](https://github.com/expo/expo/pull/30147) by [@EvanBacon](https://github.com/EvanBacon))
- Update React Compiler version to latest. ([#29635](https://github.com/expo/expo/pull/29635) by [@reichhartd](https://github.com/reichhartd))

### 🐛 Bug fixes

- Fix React compiler support. ([#32187](https://github.com/expo/expo/pull/32187) by [@EvanBacon](https://github.com/EvanBacon))
- Mock out js console polyfill for server environments. ([#32028](https://github.com/expo/expo/pull/32028) by [@EvanBacon](https://github.com/EvanBacon))
- Remove `@babel/plugin-transform-parameters` plugin when bundling for server environments that target native. ([#30147](https://github.com/expo/expo/pull/30147) by [@EvanBacon](https://github.com/EvanBacon))
- Fixed `ReferenceError: Property 'React' doesn't exist.` crash when a DOM component includes `import React from 'react';`. ([#31469](https://github.com/expo/expo/pull/31469) by [@kudo](https://github.com/kudo))

### 💡 Others

- Bump `react-native-web` patch ([#32105](https://github.com/expo/expo/pull/32105) by [@EvanBacon](https://github.com/EvanBacon))
- Remove web hydration flag injection. ([#31267](https://github.com/expo/expo/pull/31267) by [@EvanBacon](https://github.com/EvanBacon))
- Remove `"use dom"` injection on web. ([#31259](https://github.com/expo/expo/pull/31259) by [@EvanBacon](https://github.com/EvanBacon))
- Inline the generated DOM component entry function for DOM bundles. ([#31182](https://github.com/expo/expo/pull/31182) by [@EvanBacon](https://github.com/EvanBacon))
- Make `babel-plugin-react-compiler` an optional peer dependency. ([#30960](https://github.com/expo/expo/pull/30960) by [@EvanBacon](https://github.com/EvanBacon))
- Changed the react client reference collection property to be a string. ([#29646](https://github.com/expo/expo/pull/29646) by [@EvanBacon](https://github.com/EvanBacon))
- Fixed DOM components bundling issues for Android emulators and release builds. ([#30974](https://github.com/expo/expo/pull/30974) by [@kudo](https://github.com/kudo))
- Allows type exports in DOM components. ([#31855](https://github.com/expo/expo/pull/31855) by [@kudo](https://github.com/kudo))

### ⚠️ Notices

- Added support for React Native 0.75.x. ([#30034](https://github.com/expo/expo/pull/30034), [#30828](https://github.com/expo/expo/pull/30828), [#31015](https://github.com/expo/expo/pull/31015) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Added support for React Native 0.76.x. ([#31552](https://github.com/expo/expo/pull/31552) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 11.0.14 - 2024-08-14

### 🐛 Bug fixes

- Fix JSC builds. ([#30763](https://github.com/expo/expo/pull/30763) by [@EvanBacon](https://github.com/EvanBacon))

## 11.0.12 - 2024-07-03

_This version does not introduce any user-facing changes._

## 11.0.11 - 2024-06-27

_This version does not introduce any user-facing changes._

## 11.0.10 - 2024-06-13

_This version does not introduce any user-facing changes._

## 11.0.9 - 2024-06-10

### 🎉 New features

- Add experimental React Compiler support. ([#29168](https://github.com/expo/expo/pull/29168) by [@EvanBacon](https://github.com/EvanBacon))
- Add support for `export * from` to `use client` plugin. ([#29426](https://github.com/expo/expo/pull/29426) by [@EvanBacon](https://github.com/EvanBacon))

## 11.0.8 - 2024-06-06

_This version does not introduce any user-facing changes._

## 11.0.7 - 2024-06-05

### 💡 Others

- Pin @react-native subpackage versions to 0.74.83. ([#29441](https://github.com/expo/expo/pull/29441) by [@kudo](https://github.com/kudo))

## 11.0.6 — 2024-05-13

### 🐛 Bug fixes

- Fix replacement of `__DEV__` in export statement. ([#28786](https://github.com/expo/expo/pull/28786) by [@EvanBacon](https://github.com/EvanBacon))

## 11.0.5 — 2024-05-02

_This version does not introduce any user-facing changes._

## 11.0.4 — 2024-05-01

_This version does not introduce any user-facing changes._

## 11.0.3 — 2024-05-01

### 💡 Others

- Align versions of fast refresh. ([#28550](https://github.com/expo/expo/pull/28550) by [@EvanBacon](https://github.com/EvanBacon))

## 11.0.2 — 2024-04-23

_This version does not introduce any user-facing changes._

## 11.0.1 — 2024-04-22

_This version does not introduce any user-facing changes._

## 11.0.0 — 2024-04-18

### 🛠 Breaking changes

- Remove all unused babel plugins on web and SSR. ([#27907](https://github.com/expo/expo/pull/27907) by [@EvanBacon](https://github.com/EvanBacon))

### 🎉 New features

- Add faster `Platform.select` transform. ([#27533](https://github.com/expo/expo/pull/27533) by [@EvanBacon](https://github.com/EvanBacon))
- Minify `typeof window` in server and web contexts. ([#27530](https://github.com/expo/expo/pull/27530) by [@EvanBacon](https://github.com/EvanBacon))
- Add support for using `process.env.EXPO_OS` to detect the platform without platform shaking imports. ([#27509](https://github.com/expo/expo/pull/27509) by [@EvanBacon](https://github.com/EvanBacon))
- Add basic `react-server` support. ([#27264](https://github.com/expo/expo/pull/27264) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Fix bug preventing reassignment of globals. ([#27533](https://github.com/expo/expo/pull/27533) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Add more tests for obscure syntax used in Expo apps. ([#27709](https://github.com/expo/expo/pull/27709) by [@EvanBacon](https://github.com/EvanBacon))
- Relax forbidden React server API errors to better support shared components. ([#27878](https://github.com/expo/expo/pull/27878) by [@EvanBacon](https://github.com/EvanBacon))
- Reset env in tests. ([#27950](https://github.com/expo/expo/pull/27950) by [@EvanBacon](https://github.com/EvanBacon))
- Add Hermes language support tests. ([#27900](https://github.com/expo/expo/pull/27900) by [@EvanBacon](https://github.com/EvanBacon))
- Remove unused peer dependency on `@babel/preset-env`. ([#27705](https://github.com/expo/expo/pull/27705) by [@EvanBacon](https://github.com/EvanBacon))
- Disable color in snapshot tests in CI. ([#27301](https://github.com/expo/expo/pull/27301) by [@EvanBacon](https://github.com/EvanBacon))
- Add additional tests for undefined platform minification behavior. ([#27515](https://github.com/expo/expo/pull/27515) by [@EvanBacon](https://github.com/EvanBacon))
- Upgrade `babel-plugin-react-native-web` for latest `react-native-web` aliases. ([#27214](https://github.com/expo/expo/pull/27214) by [@EvanBacon](https://github.com/EvanBacon))
- Directly resolve plugins. ([#27041](https://github.com/expo/expo/pull/27041) by [@EvanBacon](https://github.com/EvanBacon))
- Simplify react server code injection by using more expensive template code. ([#27879](https://github.com/expo/expo/pull/27879) by [@EvanBacon](https://github.com/EvanBacon))
- Update unversioned expo config types. ([#28220](https://github.com/expo/expo/pull/28220) by [@wschurman](https://github.com/wschurman))

## 10.0.1 - 2023-12-19

### 💡 Others

- Change `@babel/plugin-proposal-object-rest-spread` to `@babel/plugin-transform-object-rest-spread`. ([#26035](https://github.com/expo/expo/pull/26035) by [@EvanBacon](https://github.com/EvanBacon))

## 10.0.0 — 2023-12-12

### 🛠 Breaking changes

- Move `babel-plugin-module-resolver` alias for `react-native-vector-icons` to `@expo/vector-icons` to individual implementations in Metro (via `@expo/cli`) and `jest-expo`. ([#25512](https://github.com/expo/expo/pull/25512) by [@EvanBacon](https://github.com/EvanBacon))

### 🎉 New features

- Support caller option `supportsStaticESM` to disable cjs transforms. ([#25833](https://github.com/expo/expo/pull/25833) by [@EvanBacon](https://github.com/EvanBacon))
- Inject async routes using caller. ([#25627](https://github.com/expo/expo/pull/25627) by [@EvanBacon](https://github.com/EvanBacon))
- Use babel caller to determine the `expo-router` root directory. ([#25658](https://github.com/expo/expo/pull/25658) by [@EvanBacon](https://github.com/EvanBacon))
- Moved `react-refresh` babel plugin from Metro/Webpack to `babel-preset-expo`. ([#25461](https://github.com/expo/expo/pull/25461) by [@EvanBacon](https://github.com/EvanBacon))
- Added support for React Native 0.73.0. ([#24971](https://github.com/expo/expo/pull/24971), [#25453](https://github.com/expo/expo/pull/25453) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Prevent enabling `react-refresh` in server environments. ([#25461](https://github.com/expo/expo/pull/25461) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Replace `@expo/babel-preset-cli` with `expo-module-scripts`. ([#25425](https://github.com/expo/expo/pull/25425) by [@byCedric](https://github.com/byCedric))
- Update reanimated test snapshots. ([#25644](https://github.com/expo/expo/pull/25644) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 9.9.0 — 2023-11-14

### 🛠 Breaking changes

- Remove support for `native.useTransformReactJSXExperimental` and `web.useTransformReactJSXExperimental` option in favor of `jsxRuntime: 'classic'`. React support can no longer be removed. ([#25125](https://github.com/expo/expo/pull/25125) by [@EvanBacon](https://github.com/EvanBacon))

### 🎉 New features

- Rename `basePath` to `baseUrl` and expose to bundles with `process.env.EXPO_BASE_URL`. ([#25305](https://github.com/expo/expo/pull/25305) by [@EvanBacon](https://github.com/EvanBacon))
- Add `Platform.OS` shaking without needing to enable experimental ESM transforms. ([#25171](https://github.com/expo/expo/pull/25171) by [@EvanBacon](https://github.com/EvanBacon))
- Inline environment variables in production before the serializer to support source maps. ([#25239](https://github.com/expo/expo/pull/25239) by [@EvanBacon](https://github.com/EvanBacon))
- Support all options in top-level object and in `native` and `web` sub-objects. ([#25172](https://github.com/expo/expo/pull/25172) by [@EvanBacon](https://github.com/EvanBacon))
- Use the standard `@babel/preset-react` for all React transformations. ([#25125](https://github.com/expo/expo/pull/25125) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Only inline platforms when explicitly bundling for production. ([#25275](https://github.com/expo/expo/pull/25275) by [@EvanBacon](https://github.com/EvanBacon))
- Fix jsx dev transform with React components that are defined in the function parameters. ([#25235](https://github.com/expo/expo/pull/25235) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Drop unused `native.withDevTools` and `web.withDevTools` options. ([#25125](https://github.com/expo/expo/pull/25125) by [@EvanBacon](https://github.com/EvanBacon))
- Migrate from `@babel/plugin-proposal-export-namespace-from` to `@babel/plugin-transform-export-namespace-from`. ([#25127](https://github.com/expo/expo/pull/25127) by [@EvanBacon](https://github.com/EvanBacon))
- Update reanimated tests. ([#25126](https://github.com/expo/expo/pull/25126) by [@EvanBacon](https://github.com/EvanBacon))

## 9.8.0 — 2023-10-17

### 🎉 New features

- Automatically optimize transformations based on Hermes usage. ([#24672](https://github.com/expo/expo/pull/24672) by [@EvanBacon](https://github.com/EvanBacon))
- Enable `expo-router` Babel features when available. ([#24779](https://github.com/expo/expo/pull/24779) by [@EvanBacon](https://github.com/EvanBacon))

## 9.7.0 — 2023-09-15

### 🛠 Breaking changes

- Remove experimental native Webpack support. ([#24328](https://github.com/expo/expo/pull/24328) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Drop warning for invalid property `useTransformReactJsxExperimental`. ([#24328](https://github.com/expo/expo/pull/24328) by [@EvanBacon](https://github.com/EvanBacon))
- Re-write in TypeScript. ([#24328](https://github.com/expo/expo/pull/24328) by [@EvanBacon](https://github.com/EvanBacon))

## 9.6.2 — 2023-09-04

_This version does not introduce any user-facing changes._

## 9.6.1 — 2023-08-02

### 🎉 New features

- Automatically add `react-native-reanimated/plugin` when available. ([#23798](https://github.com/expo/expo/pull/23798) by [@EvanBacon](https://github.com/EvanBacon))

## 9.6.0 — 2023-07-28

### 📚 3rd party library updates

- Update `metro-react-native-babel-preset` to 0.76.7. ([#23517](https://github.com/expo/expo/pull/23517) by [@SimenB](https://github.com/SimenB), [#23693](https://github.com/expo/expo/pull/23693) by [@kudo](https://github.com/kudo))

## 9.5.0 — 2023-06-21

### 🎉 New features

- Add `@babel/plugin-proposal-export-namespace-from`. ([#22899](https://github.com/expo/expo/pull/22899) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Bump `babel-plugin-module-resolver` dev dependency. ([#22871](https://github.com/expo/expo/pull/22871) by [@EvanBacon](https://github.com/EvanBacon))

## 9.4.1 — 2023-06-13

### 📚 3rd party library updates

- Update `metro-react-native-babel-preset` to 0.76.5. ([#22588](https://github.com/expo/expo/pull/22588) by [@kudo](https://github.com/kudo))

## 9.4.0 — 2023-05-08

_This version does not introduce any user-facing changes._

## 9.3.2 - 2023-04-03

### 📚 3rd party library updates

- Update `metro-react-native-babel-preset` to 0.73.9. ([#21909](https://github.com/expo/expo/pull/21909) by [@kudo](https://github.com/kudo))

## 9.3.0 — 2023-02-03

### 🐛 Bug fixes

- Added support for React Native 0.71.x. ([#20799](https://github.com/expo/expo/pull/20799) [#20832](https://github.com/expo/expo/pull/20832) by [@kudo](https://github.com/kudo))

## 9.2.2 — 2022-11-03

_This version does not introduce any user-facing changes._

## 9.2.1 — 2022-10-06

### ⚠️ Notices

- Added support for React Native 0.70.x. ([#19261](https://github.com/expo/expo/pull/19261) by [@kudo](https://github.com/kudo))

## 9.2.0 — 2022-07-07

### 💡 Others

- Preserve `import/export` syntax on Webpack only. ([#17713](https://github.com/expo/expo/pull/17713) by [@EvanBacon](https://github.com/EvanBacon))

### 📚 3rd party library updates

- Updates `metro-react-native-babel-preset` for react-native 0.69. ([#18006](https://github.com/expo/expo/pull/18006) by [@kudo](https://github.com/kudo))

## 9.1.0 — 2022-04-18

### 📚 3rd party library updates

- Upgrade to react-native 0.66. ([#15914](https://github.com/expo/expo/pull/15914) by [@kudo](https://github.com/kudo))

## 9.0.2 — 2021-12-15

### 🐛 Bug fixes

- Fix support for node12. ([#15545](https://github.com/expo/expo/pull/15545) by [@lapz](https://github.com/lapz))

## 9.0.1 — 2021-12-08

_This version does not introduce any user-facing changes._

## 9.0.0 — 2021-12-03

### 🛠 Breaking changes

- Changed default value of `jsxRuntime` to `automatic` ([#14995](https://github.com/expo/expo/pull/14995) by [@EvanBacon](https://github.com/EvanBacon))

### 🎉 New features

- Added option `jsxImportSource` to allow passing in a custom importSource ([#15275](https://github.com/expo/expo/pull/15275) by [@kbrandwijk](https://github.com/kbrandwijk))
