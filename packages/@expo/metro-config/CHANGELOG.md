# Changelog

## 59.0.7

### Patch Changes

- When using Noxcturnal, exclude screen-only dependencies from Expo Router loader bundles and loader-only dependencies from client bundles. ([#55899](https://github.com/expo/expo/pull/55899) by [@hassankhan](https://github.com/hassankhan))
- Updated dependencies. ([#56069](https://github.com/expo/expo/pull/56069))
  - @expo/require-utils@59.0.1
  - @expo/config@59.0.5

## 59.0.6

### Patch Changes

- [Internal] Pass Babel's own source maps to the minifier, and drop the `@jridgewell/gen-mapping` dependency. ([#55672](https://github.com/expo/expo/pull/55672) by [@robhogan](https://github.com/robhogan))
- Updated dependencies.
  - @expo/config@59.0.4

## 59.0.5

### Patch Changes

- Fix `inlineRequires` not deferring default and namespace imports when live bindings are enabled. ([#55806](https://github.com/expo/expo/pull/55806) by [@kitten](https://github.com/kitten))
- Support `serializer.unstable_inlineDependencyMap` with `transformer.unstable_dependencyMapReservedName`. The serializer now writes dependency module IDs into each module, as Metro's serializer does. ([#55568](https://github.com/expo/expo/pull/55568) by [@vzaidman](https://github.com/vzaidman))
- Resolve `useAppState` and `useVerticalBarEdgeIOS` imports directly to their React Native Web modules when using the experimental Noxcturnal transformer. ([#55788](https://github.com/expo/expo/pull/55788) by [@zoontek](https://github.com/zoontek))

## 59.0.4

### Patch Changes

- Recover when composing source maps whose later map has segments pointing at a source index outside its `sources`. ([#52466](https://github.com/expo/expo/pull/52466) by [@juliusmarminge](https://github.com/juliusmarminge))
- Handle `export { loader }`, `export { getData as loader }`, and `export { loader } from './file'` in Expo Router routes. Keep the exported helpers that a loader uses in loader bundles. ([#55275](https://github.com/expo/expo/pull/55275) by [@hassankhan](https://github.com/hassankhan))
- Updated dependencies.
  - @expo/config@59.0.3

## 59.0.3

### Patch Changes

- Updated dependencies.
  - @expo/config@59.0.2

## 59.0.2

### Patch Changes

- Update Noxcturnal to 0.2.3 to fix a native abort on class static blocks that write to a read-only binding. ([#55598](https://github.com/expo/expo/pull/55598) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- [Internal] Parse widget functions with `flow-parser` in the experimental noxcturnal `expo-widgets` plugin and remove the `hermes-parser` dependency. ([#54847](https://github.com/expo/expo/pull/54847) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix `hermesc` rejecting bundles built with the `unstable_staticHermesOptimizedRequire` custom transform option. The serializer now writes each module's ID into its Static Hermes module factory. ([#55567](https://github.com/expo/expo/pull/55567) by [@vzaidman](https://github.com/vzaidman))
- Updated dependencies.
  - @expo/config@59.0.1

## 59.0.1

### Patch Changes

- Upgrade Metro to 0.88.2 (`@expo/metro@~58.1.1`). See the [Metro 0.88.2 release notes](https://github.com/react/metro/releases/tag/v0.88.2). ([#55219](https://github.com/expo/expo/pull/55219) by [@robhogan](https://github.com/robhogan))

## 59.0.0

### Major Changes

- Use Metro 0.88's package resolution defaults. `resolver.unstable_resolveExportsFromPackageRoot` and `resolver.unstable_applyBrowserSpecAfterExports` are no longer set to `false`, so an import of a package subpath, such as `swr/infinite`, reads `"exports"` from the package's root `package.json` even when the subpath has a `package.json` of its own, and an object-valued `"browser"` or `"react-native"` field redirects the file that `"exports"` resolves to, not the requested subpath. On native, this moves `react-dom/server`, `msw/native` (msw 2) and `nanoid/async` (nanoid 3) to builds that need Node.js. To keep the previous resolution, set both options to `false` in `metro.config.js`. ([#55195](https://github.com/expo/expo/pull/55195) by [@robhogan](https://github.com/robhogan))
- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Upgrade React Native to 0.88.1. ([#52403](https://github.com/expo/expo/pull/52403) by [@intergalacticspacehighway](https://github.com/intergalacticspacehighway))
- [Internal] Record `reactServerExportNames` serializer metadata and pass this on to `resolveClientEntry` for RSC rendering. ([#54754](https://github.com/expo/expo/pull/54754) by [@kitten](https://github.com/kitten))
- Fix corruption of unrelated string literals in native exports containing DOM components by resolving HTML filenames before Hermes compilation. Defer Hermes compilation only for chunks that reference DOM components. ([#52752](https://github.com/expo/expo/pull/52752) by [@kitten](https://github.com/kitten))
- Replace glob with Node glob and tinyglobby for workspace package discovery. ([#52777](https://github.com/expo/expo/pull/52777) by [@kitten](https://github.com/kitten))
- Upgrade Metro to 0.88.1 (`@expo/metro@~58.1.0`). Expo's default Metro config sets `transformer.unstable_shareTransformResults: false`, since Metro's new shared transform results don't work with Expo's CSS and tree shaking yet. It also sets `resolver.unstable_resolveExportsFromPackageRoot` and `resolver.unstable_applyBrowserSpecAfterExports` to `false`, which opts out of Metro 0.88's breaking changes to package resolution. Custom resolvers still get `context.redirectModulePath` and `context.doesFileExist`, `resolver.emptyModulePath` stays a file path, and a config that uses `expo/metro-config` still works under `react-native start` with React Native's Metro 0.87. ([#54404](https://github.com/expo/expo/pull/54404) by [@robhogan](https://github.com/robhogan))
- Fix Hermes production compilation of async arrow functions with destructured rest parameters. ([#52991](https://github.com/expo/expo/pull/52991) by [@kitten](https://github.com/kitten))
- Fix invalid CSS transformer output when (unstable) graph optimization is enabled. ([#52126](https://github.com/expo/expo/pull/52126) by [@kitten](https://github.com/kitten))
- Avoid a deprecation warning when displaying CSS code frames. ([#52523](https://github.com/expo/expo/pull/52523) by [@LuisPeixoto](https://github.com/LuisPeixoto))
- Resolve virtual dotenv context paths correctly when Metro passes project-relative filenames. ([#54409](https://github.com/expo/expo/pull/54409) by [@kitten](https://github.com/kitten))
- Fix production folding of `Platform.OS` and `Platform.select` through named, default, and namespace imports in the Rust transformer, including `expo` re-exports and React Native subpaths. Preserve import side effects when folding removes all uses of an imported value. ([#53565](https://github.com/expo/expo/pull/53565) by [@kitten](https://github.com/kitten))
- Improve source maps for exported API routes, server rendering, React Server Components, and native bundles. Fix missing maps and incorrect source paths, and consistently honor options to omit source code from maps. ([#52948](https://github.com/expo/expo/pull/52948) by [@kitten](https://github.com/kitten))
- Override and default-disable Terser's `compress.arrows` when minifying Hermes bundles to prevent Hermes workarounds from being transformed away. ([#55046](https://github.com/expo/expo/pull/55046) by [@kitten](https://github.com/kitten))
- Omit module debug names consistently in production native transforms while preserving optional dependency diagnostics.

  Preserve source-based dependency calls when module wrapping is disabled.

  ([#53054](https://github.com/expo/expo/pull/53054) by [@kitten](https://github.com/kitten))

- Fix production folding of Platform.OS and Platform.select imports from React Native, React Native Web, and Expo Modules Core. Preserve statement boundaries and safely remove losing branches and their dependencies. ([#53052](https://github.com/expo/expo/pull/53052) by [@kitten](https://github.com/kitten))
- Bump to `noxcturnal@^0.1.13` ([#53274](https://github.com/expo/expo/pull/53274) by [@kitten](https://github.com/kitten))
- Use granular chunking for web exports that have async imports inside web workers. The file of a web worker includes the modules that the worker imports asynchronously. ([#54031](https://github.com/expo/expo/pull/54031) by [@hassankhan](https://github.com/hassankhan))
- Fix async imports inside web workers for web exports that use legacy chunking. ([#54031](https://github.com/expo/expo/pull/54031) by [@hassankhan](https://github.com/hassankhan))
- Narrow `watcher.additionalExts` to `.env` files, so other files ending in `.local` or `.development` are no longer crawled and watched. ([#54675](https://github.com/expo/expo/pull/54675) by [@robhogan](https://github.com/robhogan))
- Parse Flow files with `flow-parser` to match React Native and Metro. This adds support for newer Flow syntax, such as `-readonly` mapped types. ([#54841](https://github.com/expo/expo/pull/54841) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- `getDefaultConfig` includes Metro's default `serializer.getRunModuleStatement` again. It calls `__r` with `transformer.globalPrefix`, as the `require` polyfill of React Native 0.89's Metro defines it. ([#55197](https://github.com/expo/expo/pull/55197) by [@robhogan](https://github.com/robhogan))
- Fix `new SharedWorker(new URL(...))` creating a dedicated `Worker` instead of a `SharedWorker` on web. ([#53392](https://github.com/expo/expo/pull/53392) by [@Gabrola](https://github.com/Gabrola))
- [Internal] `getDefaultConfig` sets `resolver.useWatchman` to `false` in place of `null`. ([#53731](https://github.com/expo/expo/pull/53731) by [@robhogan](https://github.com/robhogan))
- Update to `noxcturnal@^0.1.11` ([#52406](https://github.com/expo/expo/pull/52406) by [@kitten](https://github.com/kitten))
- Fix original source locations for dependency errors and deep React Native import warnings while reducing unnecessary source analysis in Noxcturnal. ([#54637](https://github.com/expo/expo/pull/54637) by [@kitten](https://github.com/kitten))
- Support `inlineRequires` for ESM imports in Noxcturnal while preserving import timing, interop, and live bindings. ([#54643](https://github.com/expo/expo/pull/54643) by [@kitten](https://github.com/kitten))
- Fix CommonJS `inlineRequires` in Noxcturnal, including same-declaration aliases and Metro 0.88.1 object destructuring. ([#54642](https://github.com/expo/expo/pull/54642) by [@kitten](https://github.com/kitten))
- Fix quoted module names, imported calls, helper name collisions, unwrapped dependencies, and server dynamic dependency handling in Noxcturnal. ([#54640](https://github.com/expo/expo/pull/54640) by [@kitten](https://github.com/kitten))
- Use consistent native module options and compiler-injected require calls in Noxcturnal while preserving Babel for custom configurations, custom transformers, React Native codegen, and worklets. ([#54644](https://github.com/expo/expo/pull/54644) by [@kitten](https://github.com/kitten))
- Update Noxcturnal to version 0.2.0. ([#54633](https://github.com/expo/expo/pull/54633) by [@kitten](https://github.com/kitten))
- Update Noxcturnal to 0.2.1 to reduce repeated parsing and retained analysis data. ([#54687](https://github.com/expo/expo/pull/54687) by [@kitten](https://github.com/kitten))
- Update Noxcturnal to 0.2.2 to fix parsing of dotfile module names. ([#54710](https://github.com/expo/expo/pull/54710) by [@kitten](https://github.com/kitten))
- Drop modules imported only inside `if (__DEV__)` from production bundles when the Noxcturnal transformer runs with minification disabled. Minified Noxcturnal output also removes comments. ([#52290](https://github.com/expo/expo/pull/52290) by [@kitten](https://github.com/kitten))
- Record the export names of `"use server"` files under the `reactServerExportNames` metadata key in Noxcturnal, as `babel-preset-expo` does. ([#54693](https://github.com/expo/expo/pull/54693) by [@kitten](https://github.com/kitten))
- [Internal] Use semantic import binding facts for native Platform transforms instead of replaying import visitors. ([#54650](https://github.com/expo/expo/pull/54650) by [@kitten](https://github.com/kitten))
- Preserve externally provided public environment variables while hot reloading dotenv values in development. ([#54258](https://github.com/expo/expo/pull/54258) by [@kitten](https://github.com/kitten))
- Reduce Noxcturnal visitor overhead by filtering matching nodes before they reach JavaScript. ([#52406](https://github.com/expo/expo/pull/52406) by [@kitten](https://github.com/kitten))
- Upgrade `react-native-web` and `babel-plugin-react-native-web` to 0.22.0-rc.0 (ESM only). `expo/types` now uses `react-native-web/types`. ([#53663](https://github.com/expo/expo/pull/53663) by [@zoontek](https://github.com/zoontek))
- Compile `"use server"` and `"use client"` files natively in Noxcturnal, with the same results as Babel: register only exports that are functions, after the module body runs, and support re-exported, destructured, class, enum, namespace, and default expression exports. Files with both directives, and restricted `server-only` and `client-only` imports, now fail with the same errors as Babel. ([#54694](https://github.com/expo/expo/pull/54694) by [@kitten](https://github.com/kitten))
- Use @expo/env instead of getenv to read environment variables. ([#52934](https://github.com/expo/expo/pull/52934) by [@kitten](https://github.com/kitten))
- Scope React Server Function middleware in the dev-server to React Server `"use server"` target functions or files. Other RSC requests are now rejected. ([#54753](https://github.com/expo/expo/pull/54753) by [@kitten](https://github.com/kitten))
- Update to `noxcturnal@^0.1.10` ([#52307](https://github.com/expo/expo/pull/52307) by [@kitten](https://github.com/kitten))
- Fix quoted export names when rewriting React Native exports for web. ([#54651](https://github.com/expo/expo/pull/54651) by [@kitten](https://github.com/kitten))
- Use project-relative paths for `use dom` component references in development, production, and transform metadata to avoid Metro cache pollution and corruption. ([#55141](https://github.com/expo/expo/pull/55141) by [@kitten](https://github.com/kitten))
- Fix serialized widget JSX runtime references when generated helper names collide with authored bindings. ([#54654](https://github.com/expo/expo/pull/54654) by [@kitten](https://github.com/kitten))
- Bump to `noxcturnal@^0.1.14` ([#53578](https://github.com/expo/expo/pull/53578) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#52102](https://github.com/expo/expo/pull/52102), [#52602](https://github.com/expo/expo/pull/52602), [#50575](https://github.com/expo/expo/pull/50575), [#52781](https://github.com/expo/expo/pull/52781), [#52688](https://github.com/expo/expo/pull/52688), [#52831](https://github.com/expo/expo/pull/52831), [#52932](https://github.com/expo/expo/pull/52932), [#52934](https://github.com/expo/expo/pull/52934), [#55229](https://github.com/expo/expo/pull/55229))
  - @expo/require-utils@59.0.0
  - @expo/config@59.0.0
  - @expo/env@2.7.0
  - @expo/platforms@59.0.0
  - @expo/json-file@11.3.0

## 58.0.17

### Patch Changes

- Updated dependencies. ([`4a6ae65`](https://github.com/expo/expo/commit/4a6ae6527e2e46e2b0cbc5af1151a82e30c844d4))
  - @expo/config@58.0.8

## 58.0.16

### Patch Changes

- Bump to `noxcturnal@^0.1.7` ([#51937](https://github.com/expo/expo/pull/51937) by [@kitten](https://github.com/kitten))
- Update to `noxcturnal@^0.1.8` ([#52008](https://github.com/expo/expo/pull/52008) by [@kitten](https://github.com/kitten))
- Fix Babel transforms using the process `BABEL_ENV` instead of the bundle's mode. ([#51872](https://github.com/expo/expo/pull/51872) by [@ramonclaudio](https://github.com/ramonclaudio))
- Resolve project-relative filenames against the app root in Noxcturnal plugins for React Server references, server actions, DOM components, Router export detection, and Router environment values. Preserve project-relative module IDs. ([#51932](https://github.com/expo/expo/pull/51932) by [@kitten](https://github.com/kitten))
- Pass the app root to Noxcturnal so diagnostic filenames resolve correctly when Metro runs from a workspace root. ([#51937](https://github.com/expo/expo/pull/51937) by [@kitten](https://github.com/kitten))
- Add asset transformer through noxcturnal for `experiments.noxcturnalTransformWorker` ([#51714](https://github.com/expo/expo/pull/51714) by [@kitten](https://github.com/kitten))
- Switch default React Compiler panic threshold for Noxcturnal to `none` to match `babel-plugin-react-compiler`. ([#51913](https://github.com/expo/expo/pull/51913) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#51946](https://github.com/expo/expo/pull/51946))
  - @expo/env@2.5.3
  - @expo/config@58.0.7

## 58.0.15

### Patch Changes

- Update to `noxcturnal@^0.1.4` for `experiments.noxcturnalTransformWorker`. This updates Flow erasure support, React Compiler transforms, and internal dependencies, and improves performance slightly. ([#51712](https://github.com/expo/expo/pull/51712) by [@kitten](https://github.com/kitten))
- Avoid unnecessary noxcturnal bailout for modules with a `use client` directive for client bundles. ([#51663](https://github.com/expo/expo/pull/51663) by [@kitten](https://github.com/kitten))
- Drop Hermes v1 transform workaround plugins. Three transforms existed to work around Hermes v1 issues, which have since been resolved in Hermes 260318099.0.x. ([#51687](https://github.com/expo/expo/pull/51687) by [@kitten](https://github.com/kitten))

## 58.0.14

### Patch Changes

- Upgrade React Native to 0.88.0. ([#51613](https://github.com/expo/expo/pull/51613) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- [Internal] Drop unused `EXPO_PROJECT_ROOT` and `EXPO_ROUTER_ABS_APP_ROOT` variables and corresponding invalidation. ([#51540](https://github.com/expo/expo/pull/51540) by [@kitten](https://github.com/kitten))

## 58.0.13

### Patch Changes

- Update to `@expo/metro@~58.0.0` (promoted to stable for SDK 58). ([#51549](https://github.com/expo/expo/pull/51549) by [@kitten](https://github.com/kitten))
- Fix edge-cases in root dependency resolution for `expo-router`, `react-native/setup-env`, and `expo/build/winter` runtime resolution. ([#51536](https://github.com/expo/expo/pull/51536) by [@kitten](https://github.com/kitten))
- Refactor package version cache key resolution and resolve `react-native-worklets` version optionally through `react-native-reanimated`. ([#51526](https://github.com/expo/expo/pull/51526) by [@kitten](https://github.com/kitten))
- Bump to `2g@1.0.0` and provide process metadata, such as `port` for commands like `expo start`. ([#51338](https://github.com/expo/expo/pull/51338) by [@kitten](https://github.com/kitten))
- Update to `2g@^1.0.1` ([#51517](https://github.com/expo/expo/pull/51517) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#51535](https://github.com/expo/expo/pull/51535))
  - @expo/require-utils@58.0.4
  - @expo/config@58.0.6

## 58.0.12

### Patch Changes

- [web] Add experimental granular bundle splitting for production exports with async routes. ([#50536](https://github.com/expo/expo/pull/50536) by [@hassankhan](https://github.com/hassankhan))
- Updated dependencies. ([#51321](https://github.com/expo/expo/pull/51321))
  - @expo/env@2.5.2
  - @expo/config@58.0.5

## 58.0.11

### Patch Changes

- Add @expo/platforms and consume it across tooling. ([#49418](https://github.com/expo/expo/pull/49418) by [@douglowder](https://github.com/douglowder))
- Updated dependencies. ([#49418](https://github.com/expo/expo/pull/49418))
  - @expo/platforms@58.0.1
  - @expo/config@58.0.4

## 58.0.10

### Patch Changes

- [Internal] Bootstrap React Native through `react-native/setup-env` instead of `InitializeCore`. ([#50863](https://github.com/expo/expo/pull/50863) by [@huntie](https://github.com/huntie))
- [Internal] Import React Native internals from `react-native/unstable-internals-do-not-use`. ([#50860](https://github.com/expo/expo/pull/50860) by [@huntie](https://github.com/huntie))
- [Internal] Resolve the `setup-env` run-before-main module with `@expo/require-utils`. ([#51177](https://github.com/expo/expo/pull/51177) by [@huntie](https://github.com/huntie))

## 58.0.9

### Patch Changes

- [Internal] Remove `INTERNAL_CALLSITES_REGEX` entries that no longer match any stack frame. ([#50989](https://github.com/expo/expo/pull/50989) by [@ramonclaudio](https://github.com/ramonclaudio))
- Updated dependencies. ([#51076](https://github.com/expo/expo/pull/51076), [#51080](https://github.com/expo/expo/pull/51080), [#51089](https://github.com/expo/expo/pull/51089))
  - @expo/require-utils@58.0.3
  - @expo/config@58.0.3

## 58.0.8

### Patch Changes

- Preserve bundled, external, and inline stylesheet order across static and server rendering. ([#50016](https://github.com/expo/expo/pull/50016) by [@hassankhan](https://github.com/hassankhan))
- Stop collapsing every `node_modules` stack frame, so errors thrown inside a library point to where they were thrown. ([#50973](https://github.com/expo/expo/pull/50973) by [@ramonclaudio](https://github.com/ramonclaudio))
- Updated dependencies. ([#50391](https://github.com/expo/expo/pull/50391))
  - @expo/config@58.0.2

## 58.0.7

### Patch Changes

- Keep `EXPO_ROUTER_IMPORT_MODE` synchronous in server bundles when async routes are enabled, matching `babel-preset-expo`. ([#50867](https://github.com/expo/expo/pull/50867) by [@hassankhan](https://github.com/hassankhan))

## 58.0.6

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762))
  - @expo/config@58.0.1
  - @expo/env@2.5.1
  - @expo/json-file@11.2.1
  - @expo/require-utils@58.0.2

## 58.0.5 — 2026-09-28

_This version does not introduce any user-facing changes._

## 58.0.4 — 2026-09-21

### 🐛 Bug fixes

- Fix `Worker chunk not found` assertion when serving a web worker from a lazy development bundle with `web.output` set to `static` or `server` ([#50244](https://github.com/expo/expo/pull/50244) by [@tahakocal](https://github.com/tahakocal))
- Keep the synchronous Expo Router import mode for native production bundles in the Noxcturnal transformer, matching `babel-preset-expo`. ([#50319](https://github.com/expo/expo/pull/50319) by [@hassankhan](https://github.com/hassankhan))

## 58.0.3 — 2026-09-16

### 🐛 Bug fixes

- Add `VaryingCacheStore` and embed `expoCacheVary` fingerprints into transform results so a cache output never holds on to stale values inline ([#47750](https://github.com/expo/expo/pull/47750) by [@kitten](https://github.com/kitten))

## 58.0.2 — 2026-09-15

### 🎉 New features

- Add support for separate restored and output Metro transform cache directories. ([#50023](https://github.com/expo/expo/pull/50023) by [@sjchmiela](https://github.com/sjchmiela))

### 💡 Others

- Bump to `@expo/metro@58.0.0-rc.0` and `metro@0.87.1` ([#50135](https://github.com/expo/expo/pull/50135) by [@robhogan](https://github.com/robhogan))
- Use Metro's compact source maps in place of Expo's packed source map format. ([#50135](https://github.com/expo/expo/pull/50135) by [@robhogan](https://github.com/robhogan))

## 58.0.1 — 2026-09-14

### 💡 Others

- Upgrade React Native to 0.88.0-rc.0 ([#49910](https://github.com/expo/expo/pull/49910) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 58.0.0 — 2026-09-10

### 🎉 New features

- Add `experiments.noxcturnalTransformWorker` with native transformer experiment ([#48443](https://github.com/expo/expo/pull/48443) by [@kitten](https://github.com/kitten))

### 🐛 Bug fixes

- Depend on `@react-native/js-polyfills` directly for `getPolyfills` instead of the `react-native/rn-get-polyfills` subpath removed in React Native 0.88. ([#48034](https://github.com/expo/expo/pull/48034) by [@alanjhughes](https://github.com/alanjhughes))
- Fix source line counts after environment serializer plugins modify virtual modules ([#48835](https://github.com/expo/expo/pull/48835) by [@kitten](https://github.com/kitten))
- Seal web worker chunks to prevent common chunk splitting from applying to them ([#49227](https://github.com/expo/expo/pull/49227) by [@kitten](https://github.com/kitten))
- Skip the `default` key in the `_interopNamespace` live-bindings helper, so a namespace import of a CommonJS module with an own `default` export no longer throws `Cannot assign to property 'default' which has only a getter` ([#49930](https://github.com/expo/expo/pull/49930) by [@expo-bot](https://github.com/expo-bot))

### 💡 Others

- [Internal] Deduplicate find-up `package.json` search utilities ([#47127](https://github.com/expo/expo/pull/47127) by [@kitten](https://github.com/kitten))
- [Internal] Declare Expo's Metro type extensions explicitly. ([#49670](https://github.com/expo/expo/pull/49670) by [@robhogan](https://github.com/robhogan))
- Add `woff` and `woff2` to default list of `assetExts` ([#47565](https://github.com/expo/expo/pull/47565) by [@kitten](https://github.com/kitten))
- [Internal] Migrate an initial set of events to `2g` ([#47655](https://github.com/expo/expo/pull/47655) by [@kitten](https://github.com/kitten))
- Expand `skipCache` flag to data and support `prewarm` custom transform option ([#48836](https://github.com/expo/expo/pull/48836) by [@kitten](https://github.com/kitten))
- Bump to `@expo/metro@56.0.2` and `metro@0.84.5` ([#49161](https://github.com/expo/expo/pull/49161) by [@kitten](https://github.com/kitten))
- Point Metro's `assetRegistryPath` at `react-native/asset-registry`, which replaces the `@react-native/assets-registry` package as of React Native 0.87. ([#47729](https://github.com/expo/expo/pull/47729) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Bump to `@expo/metro@56.1.0` and `metro@0.84.6` ([#49671](https://github.com/expo/expo/pull/49671) by [@robhogan](https://github.com/robhogan))
- Don't rename require in tests/snapshots. ([#50039](https://github.com/expo/expo/pull/50039) by [@robhogan](https://github.com/robhogan))
- Don't rename require in transform worker tests. ([#50143](https://github.com/expo/expo/pull/50143) by [@robhogan](https://github.com/robhogan))

## 57.0.7 - 2026-07-22

_This version does not introduce any user-facing changes._

## 57.0.6 - 2026-07-17

### 🐛 Bug fixes

- Fix `composeSourceMaps` crashing on Hermes source-map segments with a negative original position ([#47752](https://github.com/expo/expo/pull/47752) by [@kitten](https://github.com/kitten))

## 57.0.5 - 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.4 - 2026-07-15

### 🐛 Bug fixes

- Fix `resolver.useWatchman: true` not re-enabling watchman as intended ([#47662](https://github.com/expo/expo/issues/47662) by [@isaka1022](https://github.com/isaka1022))

## 57.0.3 - 2026-07-03

_This version does not introduce any user-facing changes._

## 57.0.2 - 2026-06-30

### 🐛 Bug fixes

- Treat dynamic imports with rejection handlers as optional dependencies, ported from [react/metro#1697](https://github.com/react/metro/pull/1697) ([#47334](https://github.com/expo/expo/pull/47334) by [@kitten](https://github.com/kitten))

## 57.0.1 - 2026-06-27

### 💡 Others

- Add misc. OOT platforms as base `react-native` paths for module configs like `getPolyfills` ([#46344](https://github.com/expo/expo/pull/46344) by [@kitten](https://github.com/kitten))

## 57.0.0 - 2026-06-25

### 🐛 Bug fixes

- Bump `hermes-parser` to `^0.36.0` to parse newer Flow syntax (e.g. `readonly` property modifiers) shipped in recent React Native versions ([#46636](https://github.com/expo/expo/pull/46636) by [@zoontek](https://github.com/zoontek))

### 💡 Others

- [Internal] Pass through the `media` query of `css-external` assets in metadata ([#46984](https://github.com/expo/expo/pull/46984) by [@hassankhan](https://github.com/hassankhan))

## 56.0.14 - 2026-06-10

### 🐛 Bug fixes

- Fix stack frame collapsing for Windows paths. ([#46645](https://github.com/expo/expo/pull/46645) by [@krystofwoldrich](https://github.com/krystofwoldrich))

### 💡 Others

- Vendor `msgpackr` dependency to remove `msgpackr-extract` postinstall warning ([#46676](https://github.com/expo/expo/pull/46676) by [@kitten](https://github.com/kitten))

## 56.0.13 — 2026-05-26

### 🐛 Bug fixes

- Improve `BinaryFileStore`'s concurrency handling ([#46171](https://github.com/expo/expo/pull/46171) by [@kitten](https://github.com/kitten))

## 56.0.12 — 2026-05-23

### 🎉 New features

- Add `loadUserConfig`, abstracting Expo's loading of Metro configs ([#46155](https://github.com/expo/expo/pull/46155) by [@kitten](https://github.com/kitten))

### 💡 Others

- Switch Metro config resolution to `@expo/require-utils`, aligning with `@expo/config` and `@expo/config-plugins` ([#46155](https://github.com/expo/expo/pull/46155) by [@kitten](https://github.com/kitten))
- Drop support for loading Metro configs outside the server root, from yaml files, and from `package.json:metro` outside the project root ([#46155](https://github.com/expo/expo/pull/46155) by [@kitten](https://github.com/kitten))
- [Internal] Remove `@expo/metro-config/exports` ([#46164](https://github.com/expo/expo/pull/46164) by [@kitten](https://github.com/kitten))

## 56.0.11 — 2026-05-20

### 🐛 Bug fixes

- Add missing HTML attribute escaping for inserted asset URLs ([#45848](https://github.com/expo/expo/pull/45848) by [@kitten](https://github.com/kitten))
- Derive chunk renaming from intrinsic hash of topological transitive async chunks ([#46003](https://github.com/expo/expo/pull/46003) by [@kitten](https://github.com/kitten))

### 💡 Others

- Bump to `@expo/spawn-async@^1.8.0` ([#45999](https://github.com/expo/expo/pull/45999) by [@kitten](https://github.com/kitten))

## 56.0.10 — 2026-05-19

_This version does not introduce any user-facing changes._

## 56.0.9 — 2026-05-15

### 💡 Others

- Switch to msgpackr-backed binary file store ([#45656](https://github.com/expo/expo/pull/45656) by [@kitten](https://github.com/kitten))

## 56.0.8 — 2026-05-13

### 💡 Others

- Skip Babel transform for CSS's JS mount module ([#45657](https://github.com/expo/expo/pull/45657) by [@kitten](https://github.com/kitten))

## 56.0.7 — 2026-05-13

### 💡 Others

- Bump to `picomatch@^4.0.4` ([#45698](https://github.com/expo/expo/pull/45698) by [@kitten](https://github.com/kitten))

## 56.0.6 — 2026-05-11

### 🛠 Breaking changes

- Replace source-map representation used internally, and source-map format returned by transformer, reducing peak and retained memory usage ([#45594](https://github.com/expo/expo/pull/45594) by [@kitten](https://github.com/kitten))

### 💡 Others

- Bump to `postcss@^8.5.14` ([#45626](https://github.com/expo/expo/pull/45626) by [@kitten](https://github.com/kitten))

## 56.0.5 — 2026-05-08

### 💡 Others

- Thread `excludeSource` through to source map serialization ([#45507](https://github.com/expo/expo/pull/45507) by [@kitten](https://github.com/kitten))
- Rename cache then asynchronously delete to remove `--clear` penalty ([#45553](https://github.com/expo/expo/pull/45553) by [@kitten](https://github.com/kitten))

## 56.0.4 — 2026-05-07

### 💡 Others

- Drop obsolete `EXPO_USE_EXOTIC` flag warning ([#45494](https://github.com/expo/expo/pull/45494) by [@kitten](https://github.com/kitten))
- Fall back to our own Babel cache key with custom Babel transformer ([#45495](https://github.com/expo/expo/pull/45495) by [@kitten](https://github.com/kitten))

## 56.0.3 — 2026-05-06

_This version does not introduce any user-facing changes._

## 56.0.2 — 2026-05-06

### 💡 Others

- Update `blockList` pattern to exclude `.expo/web/cache`, `<root>/ios/Pods`, `<root>/android/app/build`, and `<root>/android/.gradle` ([#45418](https://github.com/expo/expo/pull/45418) by [@kitten](https://github.com/kitten))

## 56.0.1 — 2026-05-05

_This version does not introduce any user-facing changes._

## 56.0.0 — 2026-05-05

### 🎉 New features

- Add Hermes V1 detection ([#43080](https://github.com/expo/expo/pull/43080) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Respect `enableBabelRCLookup` in `loadBabelConfig` to skip Babel config file discovery ([#44841](https://github.com/expo/expo/pull/44841) by [@zoontek](https://github.com/zoontek))
- Fix mangled async chunk filenames for catch-all routes ([#43547](https://github.com/expo/expo/pull/43547) by [@hassankhan](https://github.com/hassankhan))
- Fixed DOM Components rendering issues on Android 9 devices. ([#43156](https://github.com/expo/expo/pull/43156) by [@kudo](https://github.com/kudo))

### 💡 Others

- Delete Hermes v1 detection as it's the default ([#45263](https://github.com/expo/expo/pull/45263) by [@kitten](https://github.com/kitten))
- Add more stringent Babel config detection that disables redundant Babel config/rc file crawling, and support more Babel config filenames by default ([#45254](https://github.com/expo/expo/pull/45254) by [@kitten](https://github.com/kitten))
- Use Babel config path hint to Expo Metro transformer and add `loadPartialConfigSync` cache key to invalidate Babel transform cache more granularly ([#45260](https://github.com/expo/expo/pull/45260) by [@kitten](https://github.com/kitten))
- Skip `generateImportNames` traversal/phase when live bindings import/export support is enabled ([#45349](https://github.com/expo/expo/pull/45349) by [@kitten](https://github.com/kitten))
- Bump to `@expo/metro@56.0.0` and `metro@0.84.4` ([#45404](https://github.com/expo/expo/pull/45404) by [@kitten](https://github.com/kitten))

## 55.0.20 - 2026-05-05

_This version does not introduce any user-facing changes._

## 55.0.19 - 2026-05-04

### 🐛 Bug fixes

- Fix `BABEL_ENV` being incorrectly restored ([#45348](https://github.com/expo/expo/pull/45348) by [@kitten](https://github.com/kitten))

## 55.0.16 - 2026-04-13

_This version does not introduce any user-facing changes._

## 55.0.15 - 2026-04-09

### 💡 Others

- Remove outdated `watcher.unstable_workerThreads` option ([#44591](https://github.com/expo/expo/pull/44591) by [@kitten](https://github.com/kitten))

## 55.0.14 - 2026-04-07

_This version does not introduce any user-facing changes._

## 55.0.13 - 2026-04-02

_This version does not introduce any user-facing changes._

## 55.0.11 - 2026-03-19

_This version does not introduce any user-facing changes._

## 55.0.10 - 2026-03-17

_This version does not introduce any user-facing changes._

## 55.0.9 — 2026-02-25

### 💡 Others

- Bump to `babel-plugin-syntax-hermes-parser@^0.32.0` ([#43429](https://github.com/expo/expo/pull/43429) by [@kitten](https://github.com/kitten))

## 55.0.8 — 2026-02-25

### 🐛 Bug fixes

- Fix basename matching for `picomatch` in side-effect matcher ([#43395](https://github.com/expo/expo/pull/43395) by [@kitten](https://github.com/kitten))

### 💡 Others

- Revert: Set default `resolver.useWatchman: undefined` value (enables it by default, as before) ([#43251](https://github.com/expo/expo/pull/43251) by [@kitten](https://github.com/kitten))
- Replace `minimatch` with `picomatch` ([#43323](https://github.com/expo/expo/pull/43323) by [@kitten](https://github.com/kitten))

## 55.0.7 — 2026-02-20

### 💡 Others

- Set default `resolver.useWatchman: undefined` value (enables it by default, as before) ([#43251](https://github.com/expo/expo/pull/43251) by [@kitten](https://github.com/kitten))

## 55.0.6 — 2026-02-16

_This version does not introduce any user-facing changes._

## 55.0.5 — 2026-02-08

### 💡 Others

- Switch to `@expo/env`'s `parseEnv` helper ([#42763](https://github.com/expo/expo/pull/42763) by [@kitten](https://github.com/kitten))

## 55.0.4 — 2026-02-03

_This version does not introduce any user-facing changes._

## 55.0.3 — 2026-01-26

_This version does not introduce any user-facing changes._

## 55.0.2 — 2026-01-23

_This version does not introduce any user-facing changes._

## 55.0.1 — 2026-01-22

### 🐛 Bug fixes

- Fix AST serialization for tree shaking with react compiler. ([#42445](https://github.com/expo/expo/pull/42445) by [@EvanBacon](https://github.com/EvanBacon))

## 55.0.0 — 2026-01-21

### 🎉 New features

- Enable unstable worker threads for transformer by default ([#41714](https://github.com/expo/expo/pull/41714) by [@EvanBacon](https://github.com/EvanBacon))
- Add `toString()` to image assets on web (excluding RSC) for easier asset resolution. ([#40895](https://github.com/expo/expo/pull/40895) by [@EvanBacon](https://github.com/EvanBacon))
- Ensure `loader()` functions are stripped from client bundles ([#40670](https://github.com/expo/expo/pull/40670) by [@hassankhan](https://github.com/hassankhan))
- Add support for server data loaders in server export mode ([#41934](https://github.com/expo/expo/pull/41934) by [@hassankhan](https://github.com/hassankhan))

### 🐛 Bug fixes

- Fix output typings to remove unreachable transitive dependencies from them ([#41676](https://github.com/expo/expo/pull/41676) by [@kitten](https://github.com/kitten))
- Fix `minifierPath` resolution for cache key generation for strict isolated installations ([#41686](https://github.com/expo/expo/pull/41686) by [@kitten](https://github.com/kitten))
- Avoid module ID collision between loader and render bundles ([#42245](https://github.com/expo/expo/pull/42245) by [@hassankhan](https://github.com/hassankhan))
- Use `unstable_createWorker` helper to instantiate `Worker`s, allowing worker support to bypass CORP/COEP errors ([#42340](https://github.com/expo/expo/pull/42340) by [@kitten](https://github.com/kitten))

### 💡 Others

- Defer loading metro export sources on basic config loading. ([#42053](https://github.com/expo/expo/pull/42053) by [@EvanBacon](https://github.com/EvanBacon))
- Bump to `@expo/metro@54.2.0` and `metro@0.83.3` ([#41142](https://github.com/expo/expo/pull/41142) by [@kitten](https://github.com/kitten))
- Suppress `browserslist` output ([#42071](https://github.com/expo/expo/pull/42071) by [@hassankhan](https://github.com/hassankhan))
- Remove unused `LoadOptions` type export ([#42082](https://github.com/expo/expo/pull/42082) by [@kitten](https://github.com/kitten))

## 54.0.10 - 2025-12-04

### 💡 Others

- Update to `glob@^13.0.0` ([#41079](https://github.com/expo/expo/pull/41079) by [@kitten](https://github.com/kitten))

## 54.0.9 - 2025-11-07

_This version does not introduce any user-facing changes._

## 54.0.8 - 2025-10-28

### 🐛 Bug fixes

- Fix `transformer.asyncRequireModulePath` polluting cache with absolute path in transform output ([#40584](https://github.com/expo/expo/pull/40584) by [@kitten](https://github.com/kitten))

## 54.0.7 - 2025-10-20

### 💡 Others

- Bump to `@expo/metro@54.1.0` and `metro@0.83.2` ([#39826](https://github.com/expo/expo/pull/39826) by [@kitten](https://github.com/kitten))

## 54.0.5 - 2025-09-22

### 🐛 Bug fixes

- Prevent fast refresh on generated type declarations changes ([#39835](https://github.com/expo/expo/pull/39835) by [@krystofwoldrich](https://github.com/krystofwoldrich))

## 54.0.4 - 2025-09-18

### 💡 Others

- Bump to `@expo/metro@~54.0.0` ([#39800](https://github.com/expo/expo/pull/39800) by [@kitten](https://github.com/kitten))
- Rename to `@expo/server` to `expo-server` ([#40087](https://github.com/expo/expo/pull/40087) by [@kitten](https://github.com/kitten))

## 54.0.3 — 2025-09-12

### 💡 Others

- Add fallback resolution for `@expo/metro-runtime` pre-module ([#39603](https://github.com/expo/expo/pull/39603) by [@kitten](https://github.com/kitten))

## 54.0.2 — 2025-09-11

### 🛠 Breaking changes

- Increase strictness of namespace imports ([#39545](https://github.com/expo/expo/pull/39545) by [@kitten](https://github.com/kitten))

## 54.0.1 — 2025-09-10

### 🐛 Bug fixes

- Add worklets version to transform key ([#39541](https://github.com/expo/expo/pull/39541) by [@brentvatne](https://github.com/brentvatne))

## 54.0.0 — 2025-09-10

### 🎉 New features

- Updated `lightningcss` to `^1.30.1` ([#39506](https://github.com/expo/expo/pull/39506) by [@marklawlor](https://github.com/marklawlor))

### 🐛 Bug fixes

- Collapse `InternalBytecode.js` stack frames ([#39490](https://github.com/expo/expo/pull/39490) by [@kitten](https://github.com/kitten))

## 0.21.11 — 2025-09-08

### 🐛 Bug fixes

- Collapse `unknown` and `<anonymous>` stack frames ([#39407](https://github.com/expo/expo/pull/39407) by [@kitten](https://github.com/kitten))
- Prevent unclear errors from being thrown when loading config ([#39384](https://github.com/expo/expo/pull/39384) by [@kitten](https://github.com/kitten))
- Fix expansion of `ExportAllDeclaration` during tree-shaking not ignoring `default` export specifier and duplicating existing specifiers ([#39420](https://github.com/expo/expo/pull/39420) by [@kitten](https://github.com/kitten))

## 0.21.10 — 2025-09-04

### 🐛 Bug fixes

- Add null-bound call expression `(0, x.y)` around rebound member accesses generated by Import Export Plugin ([#39362](https://github.com/expo/expo/pull/39362) by [@kitten](https://github.com/kitten))

## 0.21.9 — 2025-09-03

### 💡 Others

- Revamp Import Export Plugin for higher compliance, reliable removal of double-requires, and tracing of unused imports. This also fixes an edge case for colliding export names and reexport-all order ([#39282](https://github.com/expo/expo/pull/39282) by [@kitten](https://github.com/kitten))
- Move unused elimination from Import Export Plugin into Tree Shaking Plugin. Elimination should only be executed when tree shaking is enabled. ([#39351](https://github.com/expo/expo/pull/39351) by [@krystofwoldrich](https://github.com/krystofwoldrich))
- Merge renameTopLevelModuleVariables into importExportLiveBindings plugin ([#39321](https://github.com/expo/expo/pull/39321) by [@krystofwoldrich](https://github.com/krystofwoldrich))

## 0.21.8 — 2025-09-02

_This version does not introduce any user-facing changes._

## 0.21.7 — 2025-08-31

_This version does not introduce any user-facing changes._

## 0.21.6 — 2025-08-27

### 💡 Others

- Set default `enableBabelRuntime` minimum Babel runtime version to the project's installed version, if any ([#39040](https://github.com/expo/expo/pull/39040) by [@kitten](https://github.com/kitten))

## 0.21.5 — 2025-08-25

### 💡 Others

- Refactor Import Export Plugin for better live bindings support ([#39083](https://github.com/expo/expo/pull/39083) by [@krystofwoldrich](https://github.com/krystofwoldrich))

## 0.21.4 — 2025-08-21

### 🐛 Bug fixes

- Fix live binding of default exports ([#38976](https://github.com/expo/expo/pull/38976) by [@krystofwoldrich](https://github.com/krystofwoldrich))

### 💡 Others

- Add supervisor transformer that loads a custom configured transformer, annotates initialization errors, and enforces a single Metro version ([#38961](https://github.com/expo/expo/pull/38961) by [@kitten](https://github.com/kitten))

## 0.21.3 — 2025-08-19

### 🐛 Bug fixes

- Fix live binding export deduplication failing to trigger ([#38951](https://github.com/expo/expo/pull/38951) by [@kitten](https://github.com/kitten))
- Fix undeclared namespace when exporting default imports ([#38975](https://github.com/expo/expo/pull/38975) by [@krystofwoldrich](https://github.com/krystofwoldrich))

## 0.21.2 — 2025-08-16

### 🐛 Bug fixes

- Export all expression should not overwrite named exports of a module when import export plugin with live bindings is used (default) ([#38894](https://github.com/expo/expo/pull/38894) by [@krystofwoldrich](https://github.com/krystofwoldrich))

## 0.21.1 — 2025-08-15

_This version does not introduce any user-facing changes._

## 0.21.0 — 2025-08-13

### 🎉 New features

- Add internal support for exporting native assets for hosting. ([#38265](https://github.com/expo/expo/pull/38265) by [@EvanBacon](https://github.com/EvanBacon))
- Add `browserslist` and automatic vendor prefixing support ([#37489](https://github.com/expo/expo/pull/37489) by [@EvanBacon](https://github.com/EvanBacon))
- Fork Import Export Plugin from `metro` and enhance its syntax support (`experimentalImportSupport` now supports export namespace from, export destructed named object, live bindings by default and more) ([#38135](https://github.com/expo/expo/pull/38135) by [@krystofwoldrich](https://github.com/krystofwoldrich))
- Enable ESM Import Export Support by default ([#38298](https://github.com/expo/expo/pull/38298)) by [@krystofwoldrich](https://github.com/krystofwoldrich))
- Allow running server middleware with `+middleware.ts` ([#38330](https://github.com/expo/expo/pull/38330) by [@hassankhan](https://github.com/hassankhan))
- Create `metro-runtime` and `common` chunks when bundle splitting is enabled ([#38339](https://github.com/expo/expo/pull/38339) by [@krystofwoldrich](https://github.com/krystofwoldrich))

### 🐛 Bug fixes

- Fix caching across devices. ([#38476](https://github.com/expo/expo/pull/38476) by [@EvanBacon](https://github.com/EvanBacon))
- Ensure react-native projects without Expo code-loading can use async routes. ([#38587](https://github.com/expo/expo/pull/38587) by [@EvanBacon](https://github.com/EvanBacon))
- Fix Fast Refresh on web by calling `module.hot.accept()` in the transformer. ([#37767](https://github.com/expo/expo/pull/37767) by [@hirbod](https://github.com/hirbod))
- Fix failing build with tree shaking due to missing import location ([#37916](https://github.com/expo/expo/pull/37916) by [@krystofwoldrich](https://github.com/krystofwoldrich))

### 💡 Others

- Improve debug logs and types of `import-export-plugin` ([#38203](https://github.com/expo/expo/pull/38203) by [@krystofwoldrich](https://github.com/krystofwoldrich))
- Fix Babel dependencies by removing reliance on `@babel/parser`, `@babel/types`, and `@babel/template`, and adding missing `@babel/code-frame` dependency ([#38171](https://github.com/expo/expo/pull/38171) by [@kitten](https://github.com/kitten))
- Switch Metro imports to `@expo/metro` wrapper package ([#38166](https://github.com/expo/expo/pull/38166) by [@kitten](https://github.com/kitten))
- Fix `@react-native/js-polyfills`, `hermes-parser`, and `babel-preset-expo` (fallback) dependency resolution for isolated dependencies ([#38535](https://github.com/expo/expo/pull/38535) by [@kitten](https://github.com/kitten))
- Resolve `react-native` from project root when looking up Hermes compiler ([#38547](https://github.com/expo/expo/pull/38547) by [@kitten](https://github.com/kitten))
- Import `getDefaultConfig` and `mergeConfig` from pinned `metro-config` version ([#38682](https://github.com/expo/expo/pull/38682) by [@kitten](https://github.com/kitten))

## 0.20.17 - 2025-07-03

_This version does not introduce any user-facing changes._

## 0.20.16 - 2025-07-02

### 🐛 Bug fixes

- Fix require path of assets with RSC client references ([#37663](https://github.com/expo/expo/pull/37663) by [@byCedric](https://github.com/byCedric))

## 0.20.15 - 2025-06-18

### 🐛 Bug fixes

- Fix tree shaking overlapping exports ([#36717](https://github.com/expo/expo/pull/36717) by [@EvanBacon](https://github.com/EvanBacon))
- Update to `getenv@2.0.0` to support upper case boolean environment variables ([#36688](https://github.com/expo/expo/pull/36688) by [@stephenlacy](https://github.com/stephenlacy))

### 💡 Others

- Remove flipper hack support from types. ([#37532](https://github.com/expo/expo/pull/37532) by [@EvanBacon](https://github.com/EvanBacon))
- Remove "Please" from warnings and errors ([#36862](https://github.com/expo/expo/pull/36862) by [@brentvatne](https://github.com/brentvatne))

## 0.20.14 — 2025-05-06

### 🐛 Bug fixes

- Fix issue with HMR env vars in development not being readable in development. ([#36652](https://github.com/expo/expo/pull/36652) by [@EvanBacon](https://github.com/EvanBacon))

## 0.20.13 — 2025-05-03

### 🐛 Bug fixes

- Avoid mixing up ESM imports with non-ESM imports when collecting dependencies of single line files. ([#36594](https://github.com/expo/expo/pull/36594) by [@byCedric](https://github.com/byCedric))

## 0.20.12 — 2025-05-01

### 🐛 Bug fixes

- Fix env vars when no .env files are defined. ([#36513](https://github.com/expo/expo/pull/36513) by [@EvanBacon](https://github.com/EvanBacon))

## 0.20.11 — 2025-04-30

_This version does not introduce any user-facing changes._

## 0.20.10 — 2025-04-30

### 💡 Others

- Pass `metroSourceType` from Babel transformer options via Babel caller ([#36463](https://github.com/expo/expo/pull/36463) by [@kitten](https://github.com/kitten))

## 0.20.9 — 2025-04-28

_This version does not introduce any user-facing changes._

## 0.20.8 — 2025-04-28

### 🐛 Bug fixes

- Remove absolute paths from server components output. ([#35276](https://github.com/expo/expo/pull/35276) by [@EvanBacon](https://github.com/EvanBacon))
- Fix importing polyfills. ([#36406](https://github.com/expo/expo/pull/36406) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Move virtual rsc entry to expo ([#36408](https://github.com/expo/expo/pull/36408) by [@EvanBacon](https://github.com/EvanBacon))
- Shim web streams API when bundling for native client environments. ([#36407](https://github.com/expo/expo/pull/36407) by [@EvanBacon](https://github.com/EvanBacon))

## 0.20.7 — 2025-04-25

_This version does not introduce any user-facing changes._

## 0.20.6 — 2025-04-23

### 🎉 New features

- Add hot reloading for environment variables. ([#36189](https://github.com/expo/expo/pull/36189) by [@EvanBacon](https://github.com/EvanBacon))

## 0.20.5 — 2025-04-21

### 🐛 Bug fixes

- Add `exporting` config option for serializer to generate correct entry bundle file name. ([#35563](https://github.com/expo/expo/pull/35563) by [@byCedric](https://github.com/byCedric))

### 💡 Others

- Collapse more unused stacks. ([#36272](https://github.com/expo/expo/pull/36272) by [@EvanBacon](https://github.com/EvanBacon))

## 0.20.4 — 2025-04-14

_This version does not introduce any user-facing changes._

## 0.20.3 — 2025-04-11

### 🐛 Bug fixes

- Fix `withSerializerPlugins` maintaining original Metro config reference - receiving serializer customization changes. ([#36099](https://github.com/expo/expo/pull/36099) by [@byCedric](https://github.com/byCedric))

## 0.20.2 — 2025-04-09

_This version does not introduce any user-facing changes._

## 0.20.1 — 2025-04-08

### 💡 Others

- Update RSC tests. ([#35957](https://github.com/expo/expo/pull/35957) by [@EvanBacon](https://github.com/EvanBacon))
- Add backup stack trace ([#35913](https://github.com/expo/expo/pull/35913) by [@EvanBacon](https://github.com/EvanBacon))

## 0.20.0 — 2025-04-04

### 🎉 New features

- Add support for `Worker` and `require.unstable_resolveWorker()`. ([#34938](https://github.com/expo/expo/pull/34938) by [@EvanBacon](https://github.com/EvanBacon))
- Include import hints for all optional imports. ([#35239](https://github.com/expo/expo/pull/35239) by [@EvanBacon](https://github.com/EvanBacon))
- Add support for `postcss.config.mjs`. ([#34840](https://github.com/expo/expo/pull/34840) by [@EvanBacon](https://github.com/EvanBacon))
- Fork `asyncRequireModulePath` to support adding custom require types (Workers) in the future. ([#35110](https://github.com/expo/expo/pull/35110) by [@EvanBacon](https://github.com/EvanBacon))
- Add support for `require.resolveWeak` with tree shaking. ([#34988](https://github.com/expo/expo/pull/34988) by [@EvanBacon](https://github.com/EvanBacon))
- Remove need for `expo-asset/tools/hashAssetFiles` and add legacy support for projects that still have it. ([#34208](https://github.com/expo/expo/pull/34208) by [@EvanBacon](https://github.com/EvanBacon))
- Add support for `/* webpackIgnore: true */` magic comment in code splitting. ([#33366](https://github.com/expo/expo/pull/33366) by [@EvanBacon](https://github.com/EvanBacon))
- Add support for new unstable `isESMImport` resolution. ([#35306](https://github.com/expo/expo/pull/35306) by [@byCedric](https://github.com/byCedric))

### 🐛 Bug fixes

- Remove empty files during bundle splitting. ([#35277](https://github.com/expo/expo/pull/35277) by [@EvanBacon](https://github.com/EvanBacon))
- Prevent bumping specificity of hot-reloaded CSS style tags. ([#35123](https://github.com/expo/expo/pull/35123) by [@kitten](https://github.com/kitten))
- Unwrap PostCSS when imported ESM through require on Node 22/23. ([#35268](https://github.com/expo/expo/pull/35268) by [@byCedric](https://github.com/byCedric))
- Remove hardcoded `require` and `import` condition names to support improved Metro ESM resolution. ([#35520](https://github.com/expo/expo/pull/35520) by [@byCedric](https://github.com/byCedric))

### 💡 Others

- Fix internal monorepo types on Metro require. ([#35859](https://github.com/expo/expo/pull/35859) by [@EvanBacon](https://github.com/EvanBacon))
- Drop `fs-extra` in favor of `fs`. ([#35036](https://github.com/expo/expo/pull/35036) by [@kitten](https://github.com/kitten))
- Upgrade to `minimatch@9` ([#35313](https://github.com/expo/expo/pull/35313) by [@kitten](https://github.com/kitten))

### ⚠️ Notices

- Added support for React Native 0.76.x. ([#31552](https://github.com/expo/expo/pull/31552) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 0.19.12 - 2025-03-11

### 🐛 Bug fixes

- Fix tree shaking multiple exports in the same variable declaration. ([#35330](https://github.com/expo/expo/pull/35330) by [@EvanBacon](https://github.com/EvanBacon))
- Fixed DOM Components support for updates. ([#35280](https://github.com/expo/expo/pull/35280), [#35290](https://github.com/expo/expo/pull/35290) by [@kudo](https://github.com/kudo))

## 0.19.11 - 2025-02-19

_This version does not introduce any user-facing changes._

## 0.19.10 - 2025-02-14

_This version does not introduce any user-facing changes._

## 0.19.9 - 2025-01-10

_This version does not introduce any user-facing changes._

## 0.19.8 - 2024-12-16

### 🐛 Bug fixes

- Make exported sourcemap paths relative on Windows. ([#33503](https://github.com/expo/expo/pull/33503) by [@byCedric](https://github.com/byCedric))

## 0.19.7 - 2024-12-10

_This version does not introduce any user-facing changes._

## 0.19.6 - 2024-12-05

### 🐛 Bug fixes

- Exclude `beforeAssetSerializationPlugins.preModules` from `stableChunkSource` ([#33344](https://github.com/expo/expo/pull/33344) by [@krystofwoldrich](https://github.com/krystofwoldrich))
- Use POSIX-formatted relative module paths to stabilize module IDs across platforms. ([#33393](https://github.com/expo/expo/pull/33393) by [@byCedric](https://github.com/byCedric))
- Use POSIX-formatted filenames when transforming CSS modules for consistent class names. ([#33394](https://github.com/expo/expo/pull/33394) by [@byCedric](https://github.com/byCedric))
- Use POSIX-formatted relative CSS asset paths for URL consistency across platforms. ([#33395](https://github.com/expo/expo/pull/33395) by [@byCedric](https://github.com/byCedric))
- Use POSIX-formatted check to handle virtual RSC module with correctly escaped client boundary paths across platforms. ([#33396](https://github.com/expo/expo/pull/33396) by [@byCedric](https://github.com/byCedric))

## 0.19.5 - 2024-11-29

### 🐛 Bug fixes

- Fixed DOM Components support on Windows. ([#33114](https://github.com/expo/expo/pull/33114) by [@kudo](https://github.com/kudo))

## 0.19.4 — 2024-11-14

_This version does not introduce any user-facing changes._

## 0.19.3 — 2024-11-13

### 🐛 Bug fixes

- Fix Expo Router root path on Windows. ([#32792](https://github.com/expo/expo/pull/32792) by [@marklawlor](https://github.com/marklawlor))

## 0.19.2 — 2024-11-13

### 🎉 New features

- Add scoped module IDs for Metro SSR. ([#32737](https://github.com/expo/expo/pull/32737) by [@EvanBacon](https://github.com/EvanBacon))

## 0.19.1 — 2024-11-12

### 🐛 Bug fixes

- Fixed `npx expo export` to support Hermes bytecode bundling. ([#32770](https://github.com/expo/expo/pull/32770) by [@kudo](https://github.com/kudo))

## 0.19.0 — 2024-11-10

### 💡 Others

- Remove clientBoundaries warning. ([#32735](https://github.com/expo/expo/pull/32735) by [@EvanBacon](https://github.com/EvanBacon))

## 0.19.0-preview.3 — 2024-11-04

_This version does not introduce any user-facing changes._

## 0.19.0-preview.2 — 2024-10-25

### 🐛 Bug fixes

- Fix CSS `url()` support for DOM IDs, public files, and data URIs. ([#32332](https://github.com/expo/expo/pull/32332) by [@EvanBacon](https://github.com/EvanBacon))
- Disable `hermesParser` and conditionally enable for files with `@flow` pragma. ([#32325](https://github.com/expo/expo/pull/32325) by [@EvanBacon](https://github.com/EvanBacon))

## 0.19.0-preview.1 — 2024-10-22

### 💡 Others

- Fixed check-package test errors. ([#32232](https://github.com/expo/expo/pull/32232) by [@kudo](https://github.com/kudo))

## 0.19.0-preview.0 — 2024-10-22

### 🛠 Breaking changes

- Emit assets as strings instead of numeric lookups when bundling for web and server environments. ([#31955](https://github.com/expo/expo/pull/31955) by [@EvanBacon](https://github.com/EvanBacon))

### 🎉 New features

- Add experimental support for React Server Actions in Expo Router. ([#31959](https://github.com/expo/expo/pull/31959) by [@EvanBacon](https://github.com/EvanBacon))
- add support for magic import comments to opt dynamic imports out of the dependency graph. ([#31868](https://github.com/expo/expo/pull/31868) by [@EvanBacon](https://github.com/EvanBacon))
- add support for css imports from other css files ([#31574](https://github.com/expo/expo/pull/31574) by [@EvanBacon](https://github.com/EvanBacon))
- Add virtual entry generation for DOM components on web. ([#31259](https://github.com/expo/expo/pull/31259) by [@EvanBacon](https://github.com/EvanBacon))
- Pass `isDOM` to the Babel caller for changing behavior during DOM component bundling. ([#31182](https://github.com/expo/expo/pull/31182) by [@EvanBacon](https://github.com/EvanBacon))
- Add support for CSS in server components. ([#31073](https://github.com/expo/expo/pull/31073) by [@EvanBacon](https://github.com/EvanBacon))
- Add initial version of DOM Components and expose `expoDomComponentReference` on metadata. ([#30938](https://github.com/expo/expo/pull/30938) by [@EvanBacon](https://github.com/EvanBacon))
- Implement `require.unstable_importMaybeSync` and use it in JSResource. ([#30703](https://github.com/expo/expo/pull/30703) by [@EvanBacon](https://github.com/EvanBacon))
- Add experimental support for bundling split native chunks in production. ([#30334](https://github.com/expo/expo/pull/30334) by [@EvanBacon](https://github.com/EvanBacon))
- Added experimental support for tree shaking. ([#30111](https://github.com/expo/expo/pull/30111) by [@EvanBacon](https://github.com/EvanBacon))
- Add experimental support for transforming a virtual client boundary. ([#30534](https://github.com/expo/expo/pull/30534) by [@EvanBacon](https://github.com/EvanBacon))
- Added experimental support for production graph optimizations. ([#30417](https://github.com/expo/expo/pull/30417) by [@EvanBacon](https://github.com/EvanBacon))
- Add detection for CJS module exports for tree shaking. ([#30348](https://github.com/expo/expo/pull/30348) by [@EvanBacon](https://github.com/EvanBacon))
- Added `EXPO_USE_METRO_REQUIRE` to enable stable string module IDs. ([#30176](https://github.com/expo/expo/pull/30176) by [@EvanBacon](https://github.com/EvanBacon))
- Allow dynamic import/require statements in server bundles. ([#30175](https://github.com/expo/expo/pull/30175) by [@EvanBacon](https://github.com/EvanBacon))
- Added support for bundling assets in React Server mode. ([#29646](https://github.com/expo/expo/pull/29646) by [@EvanBacon](https://github.com/EvanBacon))
- Disable require rename. ([#29619](https://github.com/expo/expo/pull/29619) by [@EvanBacon](https://github.com/EvanBacon))
- Add experimental React Compiler support. ([#29168](https://github.com/expo/expo/pull/29168) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Fix cache sharing across Expo Go and dev client. ([#31566](https://github.com/expo/expo/pull/31566) by [@EvanBacon](https://github.com/EvanBacon))
- Fix bundle split HBC paths for server manifest. ([#31491](https://github.com/expo/expo/pull/31491) by [@EvanBacon](https://github.com/EvanBacon))
- Support global CSS in tree shaking. ([#31304](https://github.com/expo/expo/pull/31304) by [@EvanBacon](https://github.com/EvanBacon))
- Update source map URL when config mutates modules. ([#30980](https://github.com/expo/expo/pull/30980) by [@EvanBacon](https://github.com/EvanBacon))
- Terminate module source maps with a null mapping [upstream](https://github.com/facebook/metro/commit/96c6b893eb77b5929b6050d7189905232ddf6d6d). ([#30701](https://github.com/expo/expo/pull/30701) by [@EvanBacon](https://github.com/EvanBacon))
- Fix Typescript type export. ([#22410](https://github.com/expo/expo/pull/22410) by [@dcposch](https://github.com/dcposch])
- Account for the entire dependency tree when creating module name hashes. ([#30512](https://github.com/expo/expo/pull/30512) by [@EvanBacon](https://github.com/EvanBacon))
- Improve missing module errors. ([#30354](https://github.com/expo/expo/pull/30354) by [@EvanBacon](https://github.com/EvanBacon))
- Fix support for defining variables named `module`, `require`, `global`, and `exports` with `experimentalImportSupport`. ([#30348](https://github.com/expo/expo/pull/30348) by [@EvanBacon](https://github.com/EvanBacon))
- Support showing the hidden entry file in chrome dev tools. ([#30113](https://github.com/expo/expo/pull/30113) by [@EvanBacon](https://github.com/EvanBacon))
- Align source map behavior with community exports. ([#29811](https://github.com/expo/expo/pull/29811) by [@EvanBacon](https://github.com/EvanBacon))
- Fix source map generation in development. ([#29463](https://github.com/expo/expo/pull/29463) by [@EvanBacon](https://github.com/EvanBacon))
- Invalidate Metro cache for monorepos with identical Expo projects. ([#29733](https://github.com/expo/expo/pull/29733) by [@byCedric](https://github.com/byCedric))
- Fix `TypeError: (0 , sourceMapString_1.default) is not a function` bug due to an incompatibiliy with `metro@0.80.10`'s `sourceMapString` module. ([#30905](https://github.com/expo/expo/pull/30905) by [@kitten](https://github.com/kitten))
- Detect workspace root for monorepos using pnpm. ([#31124](https://github.com/expo/expo/pull/31124) by [@byCedric](https://github.com/byCedric))
- Automatically configure `watchFolders` for monorepos using pnpm. ([#31973](https://github.com/expo/expo/pull/31973) by [@byCedric](https://github.com/byCedric))

### 💡 Others

- Block all `node_modules` stacks in LogBox ([#31485](https://github.com/expo/expo/pull/31485) by [@EvanBacon](https://github.com/EvanBacon))
- Fix tree shaking error. ([#30585](https://github.com/expo/expo/pull/30585) by [@EvanBacon](https://github.com/EvanBacon))
- Fork collectDependencies to support customizations for tree shaking and RSC. ([#30140](https://github.com/expo/expo/pull/30140) by [@EvanBacon](https://github.com/EvanBacon))
- Rework mini-metro tests to support full transformation. ([#29980](https://github.com/expo/expo/pull/29980) by [@EvanBacon](https://github.com/EvanBacon))
- Downgrade routerRoot warning to a debug log. ([#29812](https://github.com/expo/expo/pull/29812) by [@EvanBacon](https://github.com/EvanBacon))
- Upgrade `glob@7` to `glob@10`. ([#29929](https://github.com/expo/expo/pull/29929) by [@byCedric](https://github.com/byCedric))

### ⚠️ Notices

- Added support for React Native 0.76.x. ([#31552](https://github.com/expo/expo/pull/31552) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 0.18.4 — 2024-05-16

_This version does not introduce any user-facing changes._

## 0.18.3 — 2024-04-25

_This version does not introduce any user-facing changes._

## 0.18.2 — 2024-04-23

_This version does not introduce any user-facing changes._

## 0.18.1 — 2024-04-19

_This version does not introduce any user-facing changes._

## 0.18.0 — 2024-04-18

### 🛠 Breaking changes

- Fully remove "exotic" transformer (`@expo/metro-config/transformer`) in favor of the default Expo transformer. ([#27855](https://github.com/expo/expo/pull/27855) by [@EvanBacon](https://github.com/EvanBacon))

### 🎉 New features

- Add basic `react-server` support. ([#27264](https://github.com/expo/expo/pull/27264) by [@EvanBacon](https://github.com/EvanBacon))
- Add support for splitting on `require.resolveWeak` syntax. ([#27014](https://github.com/expo/expo/pull/27014) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Fix serializer creating async imports to the main entrypoint, which could cause an infinite loop of loading the entrypoint bundle. ([#28016](https://github.com/expo/expo/pull/28016) by [@kitten](https://github.com/kitten))

### 💡 Others

- Add unstable environment variable to disable bundle splitting. ([#27932](https://github.com/expo/expo/pull/27932) by [@EvanBacon](https://github.com/EvanBacon))
- Use `typeof window` checks for removing server code. ([#27514](https://github.com/expo/expo/pull/27514) by [@EvanBacon](https://github.com/EvanBacon))
- Uncomment all Metro tests. ([#26610](https://github.com/expo/expo/pull/26610) by [@EvanBacon](https://github.com/EvanBacon))
- Add `db` to the default `resolver.assetExts` to support `expo-sqlite`. ([#28290](https://github.com/expo/expo/pull/28290) by [@kudo](https://github.com/kudo))

## 0.17.6 - 2024-03-07

_This version does not introduce any user-facing changes._

## 0.17.5 - 2024-02-27

### 🎉 New features

- Add `--no-bytecode` flag to `expo export` to disable generating Hermes bytecode for use with debugging tools. ([#26985](https://github.com/expo/expo/pull/26985) by [@EvanBacon](https://github.com/EvanBacon))

## 0.17.4 - 2024-02-06

### 💡 Others

- Add more node modules to collapsed stack regex. ([#26812](https://github.com/expo/expo/pull/26812) by [@EvanBacon](https://github.com/EvanBacon))
- Remove lazy loading in build process for easier development. ([#26559](https://github.com/expo/expo/pull/26559) by [@EvanBacon](https://github.com/EvanBacon))

## 0.17.3 - 2024-01-18

### 🐛 Bug fixes

- Pin `sucrase@3.34.0` to avoid yarn v1 incompatibilities with `@isaacs/cliui` module aliases ([#26459](https://github.com/expo/expo/pull/26459) by [@byCedric](https://github.com/byCedric))

## 0.17.2 - 2024-01-15

### 💡 Others

- Bump `postcss` to 8.4.32. ([#26385](https://github.com/expo/expo/pull/26385) by [@EvanBacon](https://github.com/EvanBacon))

## 0.17.1 - 2023-12-19

### 🎉 New features

- Add plugin callbacks that run before each code asset is serialized. ([#25859](https://github.com/expo/expo/pull/25859) by [@quinlanj](https://github.com/quinlanj))

### 🐛 Bug fixes

- Fix matching async chunks with special characters in the file names. ([#26008](https://github.com/expo/expo/pull/26008) by [@EvanBacon](https://github.com/EvanBacon))
- Add missing `glob` dependency. ([#26020](https://github.com/expo/expo/pull/26020) by [@byCedric](https://github.com/byCedric))
- Add missing `@expo/spawn-async` dependency. ([#26021](https://github.com/expo/expo/pull/26021) by [@byCedric](https://github.com/byCedric))
- Add missing `fs-extra` dependency. ([#26022](https://github.com/expo/expo/pull/26022) by [@byCedric](https://github.com/byCedric))

### 💡 Others

- Improve bundle splitting by reducing duplicate dependencies. ([#26010](https://github.com/expo/expo/pull/26010) by [@EvanBacon](https://github.com/EvanBacon))

## 0.17.0 — 2023-12-15

### 🎉 New features

- Add `debugId` annotations automatically. ([#25935](https://github.com/expo/expo/pull/25935) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Unpin minor upgrades for `@babel/generator` to `^7.20.5`. ([#25872](https://github.com/expo/expo/pull/25872) by [@kitten](https://github.com/kitten))
- Remove extraneous Babel pass. ([#25930](https://github.com/expo/expo/pull/25930) by [@kitten](https://github.com/kitten))

## 0.16.1 — 2023-12-13

### 🛠 Breaking changes

- Remove `loadAsync` method and prevent loading default config twice. ([#25861](https://github.com/expo/expo/pull/25861) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Fix bundle splitting and async routes. ([#25901](https://github.com/expo/expo/pull/25901) by [@EvanBacon](https://github.com/EvanBacon))

## 0.16.0 — 2023-12-12

### 🛠 Breaking changes

- Moved `react-refresh` babel plugin from Metro to `babel-preset-expo`. ([#25461](https://github.com/expo/expo/pull/25461) by [@EvanBacon](https://github.com/EvanBacon))

### 🎉 New features

- Fork entire `metro-transform-worker` and remove redundant steps. ([#25833](https://github.com/expo/expo/pull/25833) by [@EvanBacon](https://github.com/EvanBacon))
- Eagerly load async chunks with async web routes. ([#25627](https://github.com/expo/expo/pull/25627) by [@EvanBacon](https://github.com/EvanBacon))
- Add custom Expo Router root directory support with full cache invalidation on server reset. ([#25658](https://github.com/expo/expo/pull/25658) by [@EvanBacon](https://github.com/EvanBacon))
- Added support for React Native 0.73.0. ([#24971](https://github.com/expo/expo/pull/24971), [#25453](https://github.com/expo/expo/pull/25453) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fix common chunk loading order. ([#25831](https://github.com/expo/expo/pull/25831) by [@EvanBacon](https://github.com/EvanBacon))
- Infer missing transform options for redirected requests from react native clients without `expo-dev-client`. ([#25686](https://github.com/expo/expo/pull/25686) by [@EvanBacon](https://github.com/EvanBacon))
- Add missing dependency. ([#25446](https://github.com/expo/expo/pull/25446) by [@douglowder](https://github.com/douglowder))
- Resolve all module references from the default `metro-config`. ([#25804](https://github.com/expo/expo/pull/25804) by [@byCedric](https://github.com/byCedric))

### 💡 Others

- Revert enabling inline requires by default. ([#25680](https://github.com/expo/expo/pull/25680) by [@EvanBacon](https://github.com/EvanBacon))
- Replace `@expo/babel-preset-cli` with `expo-module-scripts`. ([#25421](https://github.com/expo/expo/pull/25421) by [@byCedric](https://github.com/byCedric))

## 0.15.0 — 2023-11-14

### 🛠 Breaking changes

- Pass assets and artifacts back from static serializer. This cannot be used with older versions of Expo CLI. ([#25312](https://github.com/expo/expo/pull/25312) by [@EvanBacon](https://github.com/EvanBacon))
- Drop support for running arbitrary Metro packages. ([#25197](https://github.com/expo/expo/pull/25197) by [@EvanBacon](https://github.com/EvanBacon))
- Enable `inlineRequires` by default. ([#25089](https://github.com/expo/expo/pull/25089) by [@EvanBacon](https://github.com/EvanBacon))

### 🎉 New features

- Use multi-bundle output serializer for all exports. ([#25369](https://github.com/expo/expo/pull/25369) by [@EvanBacon](https://github.com/EvanBacon))
- Add support for Tailwind with PostCSS. ([#25339](https://github.com/expo/expo/pull/25339) by [@EvanBacon](https://github.com/EvanBacon))
- Expose new FileStore superclass with `@expo/metro-config/file-store`. ([#25339](https://github.com/expo/expo/pull/25339) by [@EvanBacon](https://github.com/EvanBacon))
- Rename `basePath` to `baseUrl` and expose to bundles with `process.env.EXPO_BASE_URL`. ([#25305](https://github.com/expo/expo/pull/25305) by [@EvanBacon](https://github.com/EvanBacon))
- Pass `isDev` to the Babel caller. ([#25125](https://github.com/expo/expo/pull/25125) by [@EvanBacon](https://github.com/EvanBacon))
- Ignore stack traces from whatwg modules. ([#24941](https://github.com/expo/expo/pull/24941) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Disable bundle splitting on native platforms. ([#25366](https://github.com/expo/expo/pull/25366) by [@EvanBacon](https://github.com/EvanBacon))
- Ensure the `react-native` exports condition is not used on web. ([#25260](https://github.com/expo/expo/pull/25260) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Collapse re-export of `react-native/Libraries/Image/AssetRegistry` to `@react-native/assets-registry/registry`. ([#25265](https://github.com/expo/expo/pull/25265) by [@EvanBacon](https://github.com/EvanBacon))
- Improve source map generation for static web. ([#25245](https://github.com/expo/expo/pull/25245) by [@EvanBacon](https://github.com/EvanBacon))
- Improve types. ([#25257](https://github.com/expo/expo/pull/25257) by [@EvanBacon](https://github.com/EvanBacon))
- Move environment variables production inlining to `babel-preset-expo` to support source maps. ([#25239](https://github.com/expo/expo/pull/25239) by [@EvanBacon](https://github.com/EvanBacon))
- Update tests. ([#25149](https://github.com/expo/expo/pull/25149) by [@EvanBacon](https://github.com/EvanBacon))
- Unrevert `URL` support. ([#25005](https://github.com/expo/expo/pull/25005) by [@EvanBacon](https://github.com/EvanBacon))
- Revert `URL` support. ([#25006](https://github.com/expo/expo/pull/25006) by [@EvanBacon](https://github.com/EvanBacon))
- "Exotic mode", `EXPO_USE_EXOTIC`, and `EXPO_USE_FB_SOURCES` have been deprecated and no longer enable any experimental functionality. ([#24927](https://github.com/expo/expo/pull/24927) by [@EvanBacon](https://github.com/EvanBacon))

## 0.14.0 — 2023-10-17

### 🛠 Breaking changes

- `isCSSEnabled` now defaults to `true` ([#24489](https://github.com/expo/expo/pull/24489) by [@marklawlor](https://github.com/marklawlor))

### 🎉 New features

- Pass `projectRoot` to the Babel caller. ([#24779](https://github.com/expo/expo/pull/24779) by [@EvanBacon](https://github.com/EvanBacon))
- Automatically optimize transformations based on Hermes usage. ([#24672](https://github.com/expo/expo/pull/24672) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Transpile for Node 18 (LTS). ([#24471](https://github.com/expo/expo/pull/24471) by [@EvanBacon](https://github.com/EvanBacon))

## 0.13.1 — 2023-09-15

### 🎉 New features

- Shim server files in client environments. ([#24429](https://github.com/expo/expo/pull/24429) by [@EvanBacon](https://github.com/EvanBacon))

## 0.13.0 — 2023-09-15

### 🎉 New features

- Add `basePath` support. ([#23911](https://github.com/expo/expo/pull/23911) by [@EvanBacon](https://github.com/EvanBacon))
- Replace `metroTarget: 'client' | 'node'` with `isServer: boolean` in the Babel caller. ([#24410](https://github.com/expo/expo/pull/24410) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Fix exporting paths on Windows machines. ([#24382](https://github.com/expo/expo/pull/24382) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Move `process.env` polyfill strip to `expo/metro-config`. ([#24455](https://github.com/expo/expo/pull/24455) by [@EvanBacon](https://github.com/EvanBacon))
- Fix build. ([#24309](https://github.com/expo/expo/pull/24309) by [@EvanBacon](https://github.com/EvanBacon))

## 0.12.0 — 2023-09-04

### 🎉 New features

- Add source map support with static Metro web exports. ([#24213](https://github.com/expo/expo/pull/24213) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Use stable hashing for static CSS asset names. ([#23890](https://github.com/expo/expo/pull/23890) by [@EvanBacon](https://github.com/EvanBacon))

## 0.11.1 — 2023-08-02

### 🛠 Breaking changes

- Add support for `.mjs` extensions in Expo Metro. ([#23528](https://github.com/expo/expo/pull/23528) by [@EvanBacon](https://github.com/EvanBacon))

### 🎉 New features

- Automatically invalidate cache when `react-native-reanimated` version changes or is added. ([#23798](https://github.com/expo/expo/pull/23798) by [@EvanBacon](https://github.com/EvanBacon))

## 0.11.0 — 2023-07-28

### 🛠 Breaking changes

- Use custom Babel transformer by default. ([#23607](https://github.com/expo/expo/pull/23607) by [@EvanBacon](https://github.com/EvanBacon))

### 🎉 New features

- Expose default Babel transformer with `@expo/metro-config/babel-transformer`. ([#23607](https://github.com/expo/expo/pull/23607) by [@EvanBacon](https://github.com/EvanBacon))
- Expose `metroTarget: 'client' | 'node'` to the Babel caller. ([#23607](https://github.com/expo/expo/pull/23607) by [@EvanBacon](https://github.com/EvanBacon))

## 0.10.7 - 2023-07-21

### 🐛 Bug fixes

- Add missing `unstable_styles` export on native for CSS Modules. ([#23260](https://github.com/expo/expo/pull/23260) by [@EvanBacon](https://github.com/EvanBacon))
- Keep other URL components in place when rewriting full URLs for virtual entrypoints. ([#23546](https://github.com/expo/expo/pull/23546) by [@byCedric](https://github.com/byCedric))

## 0.10.6 - 2023-07-02

_This version does not introduce any user-facing changes._

## 0.10.5 - 2023-06-30

_This version does not introduce any user-facing changes._

## 0.10.4 - 2023-06-29

### 🎉 New features

- Silence dotenv file watching warnings. ([#23169](https://github.com/expo/expo/pull/23169) by [@EvanBacon](https://github.com/EvanBacon))

## 0.10.3 — 2023-06-27

### 🐛 Bug fixes

- Fix css modules syntax. ([#23086](https://github.com/expo/expo/pull/23086) by [@EvanBacon](https://github.com/EvanBacon))

## 0.10.2 — 2023-06-24

### 🎉 New features

- Ignore `@expo/metro-runtime` in stacks. ([#22738](https://github.com/expo/expo/pull/22738) by [@EvanBacon](https://github.com/EvanBacon))

## 0.10.1 — 2023-06-22

### 🐛 Bug fixes

- Re-arrange the `Libraries/Core/InitializeCore` import. ([#23049](https://github.com/expo/expo/pull/23049) by [@EvanBacon](https://github.com/EvanBacon))

## 0.10.0 — 2023-06-21

### 🛠 Breaking changes

- CSS Modules now export web-compatible styles by default and `unstable_styles` for `react-native-web` style objects. ([#23002](https://github.com/expo/expo/pull/23002) by [@EvanBacon](https://github.com/EvanBacon))

### 🎉 New features

- Strip `app/+html` files from client bundles. ([#22881](https://github.com/expo/expo/pull/22881) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Fix metro type issues. ([#22867](https://github.com/expo/expo/pull/22867) by [@EvanBacon](https://github.com/EvanBacon))
- Fix metro JSC urls. ([#22929](https://github.com/expo/expo/pull/22929) by [@EvanBacon](https://github.com/EvanBacon))

## 0.9.0 — 2023-06-13

### 🎉 New features

- Ensure `@expo/metro-runtime` is shifted to be imported first when installed. ([#22628](https://github.com/expo/expo/pull/22628) by [@EvanBacon](https://github.com/EvanBacon))
- Added support for React Native 0.72. ([#22588](https://github.com/expo/expo/pull/22588) by [@kudo](https://github.com/kudo))

## 0.8.0 — 2023-05-08

### 🛠 Breaking changes

- Add custom `server.rewriteRequestUrl` which is required for custom entry points in development builds that don't use `expo-dev-client`. This must now be extended in local projects that need to use `server.rewriteRequestUrl`. ([#21643](https://github.com/expo/expo/pull/21643) by [@EvanBacon](https://github.com/EvanBacon))
- Import Metro dependencies directly from where ever the `expo/metro-config` package is being initialized. ([#21330](https://github.com/expo/expo/pull/21330) by [@EvanBacon](https://github.com/EvanBacon))
- Drop `@unimodules` namespace from Exotic transformer. ([#21330](https://github.com/expo/expo/pull/21330) by [@EvanBacon](https://github.com/EvanBacon))
- `expo-asset` is no longer optional. ([#21330](https://github.com/expo/expo/pull/21330) by [@EvanBacon](https://github.com/EvanBacon))

### 🎉 New features

- Add resource serializer for static CSS extraction in development. ([#22325](https://github.com/expo/expo/pull/22325) by [@EvanBacon](https://github.com/EvanBacon))
- Support custom entry files for development builds that don't use `expo-dev-client`. ([#21643](https://github.com/expo/expo/pull/21643) by [@EvanBacon](https://github.com/EvanBacon))
- Export `MetroConfig` type. ([#21330](https://github.com/expo/expo/pull/21330) by [@EvanBacon](https://github.com/EvanBacon))
- Add support for inlining environment variables using the `EXPO_PUBLIC_` prefix. ([#21983](https://github.com/expo/expo/pull/21983) by [@EvanBacon](https://github.com/EvanBacon))
- Add support for loading environment variables from `.env` files. ([#21983](https://github.com/expo/expo/pull/21983) by [@EvanBacon](https://github.com/EvanBacon))
- Add CSS support on web and shims on native, requires `transformerPath` not be overwritten. ([#21941](https://github.com/expo/expo/pull/21941) by [@EvanBacon](https://github.com/EvanBacon))
- Add CSS Module support on web and shims on native, requires `transformerPath` not be overwritten. ([#21941](https://github.com/expo/expo/pull/21941) by [@EvanBacon](https://github.com/EvanBacon))
- Add PostCSS support on web, configurable with `postcss.config.js` and `postcss.config.json`, when `isCSSEnabled` is `true`. ([#22032](https://github.com/expo/expo/pull/22032) by [@EvanBacon](https://github.com/EvanBacon))
- Add partial SASS/SCSS support on web, enabled when `isCSSEnabled` is `true`. ([#22031](https://github.com/expo/expo/pull/22031) by [@EvanBacon](https://github.com/EvanBacon))
- Add `cjs` extension to `resolver.sourceExts` (without platform extension support). ([#22076](https://github.com/expo/expo/pull/22076) by [@EvanBacon](https://github.com/EvanBacon))
- Enable `EXPO_USE_METRO_WORKSPACE_ROOT` by default and replace with `EXPO_NO_METRO_WORKSPACE_ROOT`. ([#30621](https://github.com/expo/expo/pull/30621) by [@byCedric](https://github.com/byCedric))

### 🐛 Bug fixes

- Escape backticks in runtime CSS scripts. ([#22040](https://github.com/expo/expo/pull/22040) by [@EvanBacon](https://github.com/EvanBacon))
- Escape octal characters in runtime CSS scripts. ([#22054](https://github.com/expo/expo/pull/22054) by [@EvanBacon](https://github.com/EvanBacon))
- Allow environment variables to be mutable in development. ([#22072](https://github.com/expo/expo/pull/22072) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Drop `testing` and `native` from `resolver.platforms`. ([#21330](https://github.com/expo/expo/pull/21330) by [@EvanBacon](https://github.com/EvanBacon))

## 0.7.0 — 2023-02-14

### 🎉 New features

- Add `EXPO_USE_METRO_WORKSPACE_ROOT` to enable using the workspace root for serving files. ([#21088](https://github.com/expo/expo/pull/21088) by [@EvanBacon](https://github.com/EvanBacon))

## 0.6.0 — 2023-02-03

### 🎉 New features

- Ignore `react-dom` traces. ([#21005](https://github.com/expo/expo/pull/21005) by [@EvanBacon](https://github.com/EvanBacon))
- Add `avif` and `heic` to the default `resolver.assetExts` to support `expo-image`. ([#20893](https://github.com/expo/expo/pull/20893) by [@EvanBacon](https://github.com/EvanBacon))

### 🐛 Bug fixes

- Fix Exotic support for Expo SDK 47 projects. ([#20827](https://github.com/expo/expo/pull/20827) by [@EvanBacon](https://github.com/EvanBacon))

### 💡 Others

- Remove `@expo/json-file`. ([#20720](https://github.com/expo/expo/pull/20720) by [@EvanBacon](https://github.com/EvanBacon))
