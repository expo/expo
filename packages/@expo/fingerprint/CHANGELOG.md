# Changelog

## 0.23.1

### Patch Changes

- Add `react-native-skia` 2.15.7, the new name of `@shopify/react-native-skia`, to the bundled native modules, and add an `expo-doctor` check that asks projects on the old name to migrate. ([#55901](https://github.com/expo/expo/pull/55901) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 0.23.0

### Minor Changes

- Sort sources, directory entries, and autolinking arrays by code point instead of the system locale, so the fingerprint is the same on every machine. Fingerprints change once on upgrade for most projects. ([#53968](https://github.com/expo/expo/pull/53968) by [@expo-tuft](https://github.com/apps/expo-tuft))

### Patch Changes

- Drop the `glob` dependency and update `minimatch` to `^10.2.6`. ([#53091](https://github.com/expo/expo/pull/53091) by [@kitten](https://github.com/kitten))
- Fix all Android Expo module sources being left out of the fingerprint when a module declares a gradle plugin that is resolved from Maven without a `sourceDir`, such as the one in `expo-widgets`. Native changes to Expo modules change the Android fingerprint again. ([#52153](https://github.com/expo/expo/pull/52153) by [@wildseansy](https://github.com/wildseansy))
- Keep the modules that an app config requires from a linked dependency, such as a config plugin from a workspace package in a monorepo, in the fingerprint. Fingerprints change once on upgrade for projects that require such modules. ([#52371](https://github.com/expo/expo/pull/52371) by [@expo-tuft](https://github.com/apps/expo-tuft))
- Use @expo/env instead of getenv to read environment variables. ([#52934](https://github.com/expo/expo/pull/52934) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#52688](https://github.com/expo/expo/pull/52688), [#52934](https://github.com/expo/expo/pull/52934))
  - @expo/env@2.7.0

## 0.21.6

### Patch Changes

- Include the ES modules that an ES module config or config plugin imports in the fingerprint on Node.js 22.15 and later. Older Node versions still omit them, so the fingerprint of such a project differs between Node versions. On Node.js 22.15 and later, it changes once on upgrade. ([#51504](https://github.com/expo/expo/pull/51504) by [@YevheniiKotyrlo](https://github.com/YevheniiKotyrlo))
- Updated dependencies. ([#51946](https://github.com/expo/expo/pull/51946))
  - @expo/env@2.5.3

## 0.21.5

### Patch Changes

- Updated dependencies. ([#51321](https://github.com/expo/expo/pull/51321))
  - @expo/env@2.5.2

## 0.21.4

### Patch Changes

- Fix the Expo config being silently left out of the fingerprint on Node 22.18+ when `app.config.ts` imports a `.ts` file. The module capture hook now forwards every `Module._compile` argument, so Node can still strip types from the imported file. ([#51168](https://github.com/expo/expo/pull/51168) by [@oikalyptus](https://github.com/oikalyptus))

## 0.21.3

### Patch Changes

- Bump `semver` to `^7.7.4`. ([#50391](https://github.com/expo/expo/pull/50391) by [@hassankhan](https://github.com/hassankhan))

## 0.21.2

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762))
  - @expo/env@2.5.1

## 0.21.1 — 2026-09-15

### 🛠 Breaking changes

- Hash autolinked packages that live in a virtual store, such as pnpm's `node_modules/.pnpm`. Nested `node_modules` folders inside a package are still skipped. Fingerprints change once on upgrade for isolated installs. ([#48704](https://github.com/expo/expo/pull/48704) by [@kudo](https://github.com/kudo))
- Normalized the resolved autolinking config before hashing (dependency maps become sorted arrays). Fingerprints change once on upgrade for every preset, including `strict`. `balanced` and `relaxed` also strip path fields, including `scriptPhases[].path`. ([#48661](https://github.com/expo/expo/pull/48661) by [@kudo](https://github.com/kudo))

### 🎉 New features

- Added `SourceSkips.AutolinkingConfigPaths` to omit filesystem path fields from the resolved `expo-modules-autolinking` and `react-native-config` configs. Linked module names and `scriptPhases` names still hash. `scriptPhases[].path` and path overrides from the project's **react-native.config.js**, such as `sourceDir`, are omitted. ([#48661](https://github.com/expo/expo/pull/48661) by [@kudo](https://github.com/kudo))

## 0.21.0 — 2026-09-10

### 🛠 Breaking changes

- Extended `SourceSkips.ExpoConfigVersions` to also strip the platform-specific version overrides `ios.version` and `android.version` (which take precedence over the top-level `version`). Projects already setting this flag will see their fingerprint hash change after upgrading.
- Hashed the built-in `react-native` source by its `package.json` name+version instead of the whole `package.json`, so fingerprints change once on upgrade. ([#47667](https://github.com/expo/expo/pull/47667) by [@kudo](https://github.com/kudo))
- Changed the default preset to `balanced`, which changes the default fingerprint once on upgrade. Use `preset: 'strict'` to keep the previous behavior. ([#47668](https://github.com/expo/expo/pull/47668) by [@kudo](https://github.com/kudo))
- Skipped `eas.json` and `.easignore` in the `balanced` and `relaxed` presets, which changes the default fingerprint once on upgrade for projects that have either file. ([#48586](https://github.com/expo/expo/pull/48586) by [@kudo](https://github.com/kudo))

### 🎉 New features

- Added a `package` source type that hashes a dependency by its `package.json` name and version. ([#47667](https://github.com/expo/expo/pull/47667) by [@kudo](https://github.com/kudo))
- Added fingerprint presets (`strict`, `balanced`, `relaxed`), selectable via `preset` in **fingerprint.config.js** or the `--preset` CLI flag. ([#47668](https://github.com/expo/expo/pull/47668) by [@kudo](https://github.com/kudo))
- Added `SourceSkips.EasJson` and `SourceSkips.Easignore` to exclude `eas.json` and `.easignore` from fingerprints. ([#48586](https://github.com/expo/expo/pull/48586) by [@kudo](https://github.com/kudo))
- Hash the font file an `expo-font` Android family declares once for all of its definitions, as done with variable fonts. ([#48737](https://github.com/expo/expo/pull/48737) by [@vonovak](https://github.com/vonovak))

### 🐛 Bug fixes

- Resolve the git root from the project root instead of the process working directory during project workflow detection, so fingerprinting a project (for example a git worktree) while the working directory is inside another repository no longer flips the workflow from `managed` to `generic` and silently changes the hash. ([#49435](https://github.com/expo/expo/pull/49435) by [@janicduplessis](https://github.com/janicduplessis))
- Set development mode before loading Expo config and `.env` files. ([#48839](https://github.com/expo/expo/pull/48839) by [@ramonclaudio](https://github.com/ramonclaudio))
- Fixed ignore patterns (built-in and `.fingerprintignore`) not matching on Windows, which made fingerprints differ between Windows machines and EAS builds ("Runtime version mismatch"). ([#46816](https://github.com/expo/expo/pull/46816) by [@blurbyte](https://github.com/blurbyte))

### 💡 Others

- Hoisted the ignore-path Minimatch build out of the per-module filter in `ExpoConfigLoader`, avoiding O(modules × patterns) Minimatch constructions during config load. Byte-identical fingerprint hash. ([#48367](https://github.com/expo/expo/pull/48367) by [@alfonsocj](https://github.com/alfonsocj))
- Reworked config-plugin module capture with a `Module.prototype._compile` hook. ([#47666](https://github.com/expo/expo/pull/47666) by [@kudo](https://github.com/kudo))
- Derived config-plugin modules by diffing a plugins-skipped config load, which drops most config-loading framework modules automatically and shrinks the hand-maintained allowlist. ([#47678](https://github.com/expo/expo/pull/47678) by [@kudo](https://github.com/kudo))

## 0.20.6 - 2026-07-22

_This version does not introduce any user-facing changes._

## 0.20.5 - 2026-07-15

_This version does not introduce any user-facing changes._

## 0.20.4 - 2026-07-15

_This version does not introduce any user-facing changes._

## 0.20.3 - 2026-07-07

### 💡 Others

- Added more default `getConfig` exclusion packages. ([#47503](https://github.com/expo/expo/pull/47503) by [@kudo](https://github.com/kudo))

## 0.20.2 - 2026-07-03

_This version does not introduce any user-facing changes._

## 0.20.1 - 2026-06-30

_This version does not introduce any user-facing changes._

## 0.20.0 - 2026-06-25

_This version does not introduce any user-facing changes._

## 0.19.4 - 2026-06-05

### 🐛 Bug fixes

- Fixed unstable fingerprint for iOS precompiled modules. ([#46466](https://github.com/expo/expo/pull/46466) by [@kudo](https://github.com/kudo))

## 0.19.3 — 2026-05-26

### 🐛 Bug fixes

- Fixed unstable fingerprint on Windows. ([#46196](https://github.com/expo/expo/pull/46196) by [@kudo](https://github.com/kudo))
- Fixed unstable fingerprint from `expo-modules-jsi`. ([#46187](https://github.com/expo/expo/pull/46187), [#46201](https://github.com/expo/expo/pull/46201) by [@kudo](https://github.com/kudo))

### 💡 Others

- Updated E2E test to use SDK 56 templates. ([#46194](https://github.com/expo/expo/pull/46194) by [@kudo](https://github.com/kudo))

## 0.19.2 — 2026-05-23

_This version does not introduce any user-facing changes._

## 0.19.1 — 2026-05-21

### 🐛 Bug fixes

- Prevent ENOENT on virtual Node module paths in `ExpoConfigLoader` and check whether module paths correspond to files on disk ([#46092](https://github.com/expo/expo/pull/46092) by [@kitten](https://github.com/kitten))

## 0.19.0 — 2026-05-20

### 🐛 Bug fixes

- Pass original env to Expo / Community CLI sub-commands ([#45834](https://github.com/expo/expo/pull/45834) by [@kitten](https://github.com/kitten))

### 💡 Others

- Bump to `@expo/spawn-async@^1.8.0` ([#45999](https://github.com/expo/expo/pull/45999) by [@kitten](https://github.com/kitten))

## 0.18.3 — 2026-05-19

_This version does not introduce any user-facing changes._

## 0.18.2 — 2026-05-15

_This version does not introduce any user-facing changes._

## 0.18.1 — 2026-05-13

_This version does not introduce any user-facing changes._

## 0.18.0 — 2026-05-13

_This version does not introduce any user-facing changes._

## 0.17.4 — 2026-05-08

_This version does not introduce any user-facing changes._

## 0.17.3 — 2026-05-06

_This version does not introduce any user-facing changes._

## 0.17.2 — 2026-05-06

_This version does not introduce any user-facing changes._

## 0.17.1 — 2026-05-05

_This version does not introduce any user-facing changes._

## 0.17.0 — 2026-05-05

### 🐛 Bug fixes

- Use `expo-splash-screen` plugin config type and remove legacy `splash` properties from fingerprint sources. ([#44598](https://github.com/expo/expo/pull/44598) by [@zoontek](https://github.com/zoontek))

## 0.16.7 - 2026-05-05

_This version does not introduce any user-facing changes._

## 0.16.6 - 2026-03-11

### 🎉 New features

- Include expo-font plugin font files in fingerprint hash calculation ([#43575](https://github.com/expo/expo/pull/43575) by [@vonovak](https://github.com/vonovak))

## 0.16.5 — 2026-02-25

### 💡 Others

- Bump to `minimatch@^10.2.2` ([#43325](https://github.com/expo/expo/pull/43325) by [@kitten](https://github.com/kitten))

## 0.16.4 — 2026-02-20

### 🐛 Bug fixes

- Fix resolution to `expo -> @expo/cli -> @expo/env` being unstable ([#42764](https://github.com/expo/expo/pull/42764) by [@kitten](https://github.com/kitten))

## 0.16.3 — 2026-02-03

### 💡 Others

- Drop `p-limit` dependency ([#42487](https://github.com/expo/expo/pull/42487) by [@kitten](https://github.com/kitten))

## 0.16.2 — 2026-01-26

_This version does not introduce any user-facing changes._

## 0.16.1 — 2026-01-22

_This version does not introduce any user-facing changes._

## 0.16.0 — 2026-01-21

### 🐛 Bug fixes

- Fixed unstable fingerprint from `expo-sqlite` and `expo-updates`. ([#40524](https://github.com/expo/expo/pull/40524) by [@kudo](https://github.com/kudo))

## 0.15.4 - 2025-12-04

### 💡 Others

- Update to `glob@^13.0.0` ([#41079](https://github.com/expo/expo/pull/41079) by [@kitten](https://github.com/kitten))

## 0.15.3 - 2025-11-03

_This version does not introduce any user-facing changes._

## 0.15.2 - 2025-10-20

### 🐛 Bug fixes

- Fixed the **package.json** file appears in fingerprint when loading from **app.config.js**. ([#40320](https://github.com/expo/expo/pull/40320) by [@kudo](https://github.com/kudo))
- Fixed errors when `ios.icon` is an object in **app.json**. ([#40403](https://github.com/expo/expo/pull/40403) by [@kudo](https://github.com/kudo))
- Ensure AAR file paths in expo fingerprint are relative for SDK 53 and later. ([#40319](https://github.com/expo/expo/pull/40319) by [@jonemilnik](https://github.com/jonemilnik))
- Fixed unstable fingerprint from `shouldUsePublicationScriptPath`. ([#40412](https://github.com/expo/expo/pull/40412) by [@kudo](https://github.com/kudo))
- Fixed unstable fingerprint for Google services files using EAS environment secrets. ([#40540](https://github.com/expo/expo/pull/40540) by [@kudo](https://github.com/kudo))

## 0.15.1 — 2025-09-16

### 🐛 Bug fixes

- Fixed `expoConfigExternalFile` does not return normalized relative paths. ([#39708](https://github.com/expo/expo/pull/39708) by [@kudo](https://github.com/kudo))

## 0.15.0 — 2025-09-10

### 💡 Others

- Remove dependency on `find-up` ([#39470](https://github.com/expo/expo/pull/39470) by [@kitten](https://github.com/kitten))

## 0.14.6 — 2025-09-02

_This version does not introduce any user-facing changes._

## 0.14.5 — 2025-08-31

_This version does not introduce any user-facing changes._

## 0.14.4 — 2025-08-27

_This version does not introduce any user-facing changes._

## 0.14.3 — 2025-08-25

_This version does not introduce any user-facing changes._

## 0.14.2 — 2025-08-16

_This version does not introduce any user-facing changes._

## 0.14.1 — 2025-08-15

_This version does not introduce any user-facing changes._

## 0.14.0 — 2025-08-13

### 💡 Others

- Removed `--transitive-linking-dependencies` since `react-native-edge-to-edge` built-in dependency will be replaced. This reverts [#37209](https://github.com/expo/expo/pull/37209). ([#38637](https://github.com/expo/expo/pull/38637) by [@kitten](https://github.com/kitten))

## 0.13.4 - 2025-07-03

_This version does not introduce any user-facing changes._

## 0.13.3 - 2025-07-01

_This version does not introduce any user-facing changes._

## 0.13.2 - 2025-07-01

### 🐛 Bug fixes

- Added support for ignoring the patches directory ([#37702](https://github.com/expo/expo/pull/37702) by [@huextrat](https://github.com/huextrat))
- Fixed unstable fingerprint from packages with native binaries like `sharp`. ([#37733](https://github.com/expo/expo/pull/37733) by [@kudo](https://github.com/kudo))
- Fixed unstable fingerprint from `sharp@~0.32.0`. ([#37758](https://github.com/expo/expo/pull/37758) by [@kudo](https://github.com/kudo))

## 0.13.1 - 2025-06-18

### 🐛 Bug fixes

- Move `glob` from `devDependencies` to `dependencies` as its used outside test code. ([#37332](https://github.com/expo/expo/pull/37332) by [@byCedric](https://github.com/byCedric))

## 0.13.0 - 2025-06-08

### 🎉 New features

- Ignored native directories for CNG projects. ([#37205](https://github.com/expo/expo/pull/37205) by [@kudo](https://github.com/kudo))

### 🐛 Bug fixes

- Update to `getenv@2.0.0` to support upper case boolean environment variables ([#36688](https://github.com/expo/expo/pull/36688) by [@stephenlacy](https://github.com/stephenlacy))
- Added `--transitive-linking-dependencies` for `react-native-edge-to-edge` autolinking. ([#37209](https://github.com/expo/expo/pull/37209) by [@kudo](https://github.com/kudo))

### 💡 Others

- Remove "Please" from warnings and errors ([#36862](https://github.com/expo/expo/pull/36862) by [@brentvatne](https://github.com/brentvatne))
- Added `useCNGForPlatforms` to indicate project workflow. ([#37204](https://github.com/expo/expo/pull/37204) by [@kudo](https://github.com/kudo))
- Refactored Expo config loading logic into **ExpoConfig.ts**. ([#37208](https://github.com/expo/expo/pull/37208) by [@kudo](https://github.com/kudo))

## 0.12.4 — 2025-04-30

_This version does not introduce any user-facing changes._

## 0.12.3 — 2025-04-25

_This version does not introduce any user-facing changes._

## 0.12.2 — 2025-04-14

_This version does not introduce any user-facing changes._

## 0.12.1 — 2025-04-09

_This version does not introduce any user-facing changes._

## 0.12.0 — 2025-04-04

### 💡 Others

- docs(fingerprint): correct typo in fingerprint cli ([#33887](https://github.com/expo/expo/pull/33887) by [@leopic](https://github.com/leopic))
- Finish adding args to fingerprint CLI. ([#34045](https://github.com/expo/expo/pull/34045) by [@wschurman](https://github.com/wschurman))
- Add docs for @expo/fingerprint ([#34450](https://github.com/expo/expo/pull/34450) by [@wschurman](https://github.com/wschurman))
- Upgrade to `minimatch@9` ([#35313](https://github.com/expo/expo/pull/35313) by [@kitten](https://github.com/kitten))

## 0.11.11 - 2025-02-19

_This version does not introduce any user-facing changes._

## 0.11.10 - 2025-02-14

_This version does not introduce any user-facing changes._

## 0.11.9 - 2025-02-10

### 💡 Others

- Added more default ignored paths for default template. ([#34695](https://github.com/expo/expo/pull/34695) by [@kudo](https://github.com/kudo))
- Added `SourceSkips.ExpoConfigExtraSection`. ([#34697](https://github.com/expo/expo/pull/34697) by [@kudo](https://github.com/kudo))

## 0.11.8 - 2025-01-31

### 🎉 New features

- Add `SourceSkips.GitIgnore` to allow `.gitignore` changes to be excluded from the fingerpint ([#34220](https://github.com/expo/expo/pull/34220) by [@ball-hayden](https://github.com/ball-hayden))

### 🐛 Bug fixes

- Run the React imports patcher for any platform if iOS sources are detected ([#34760](https://github.com/expo/expo/pull/34760) by [@capezzbr](https://github.com/capezzbr))
- Fixed unstable fingerprint from `expoConfig` contents with absolute paths. ([#33926](https://github.com/expo/expo/pull/33926) by [@kudo](https://github.com/kudo))
- Fix typo in help output and debug. ([#34766](https://github.com/expo/expo/pull/34766) by [@alanjhughes](https://github.com/alanjhughes))
- Fixed `fingerprint.config.js` options be overwritten by CLI. ([#34935](https://github.com/expo/expo/pull/34935) by [@kudo](https://github.com/kudo))

### 💡 Others

- Added `.env` support for `ExpoConfigLoader`. ([#33967](https://github.com/expo/expo/pull/33967) by [@kudo](https://github.com/kudo))

## 0.11.7 - 2025-01-10

_This version does not introduce any user-facing changes._

## 0.11.6 - 2024-12-24

### 🐛 Bug fixes

- Fixed CLI `console.log` regression. ([#33828](https://github.com/expo/expo/pull/33828) by [@kudo](https://github.com/kudo))

## 0.11.5 - 2024-12-24

### 🐛 Bug fixes

- Fixed `expo-modules-autolinking` resolving issue on PNPM isolated mode. ([#33818](https://github.com/expo/expo/pull/33818) by [@kudo](https://github.com/kudo))
- Fixed `ExpoConfigLoader` error when people has `console.log` in their `app.config.js` or `app.config.ts`. ([#33821](https://github.com/expo/expo/pull/33821) by [@kudo](https://github.com/kudo))
- Fixed absolute paths inside `aarProjects` autolinking data. ([#33826](https://github.com/expo/expo/pull/33826) by [@kudo](https://github.com/kudo))

## 0.11.4 - 2024-12-16

### 🎉 New features

- Introduced `fileHookTransform` to support contents or file chunk customization before hashing. ([#33610](https://github.com/expo/expo/pull/33610) by [@kudo](https://github.com/kudo))

### 🐛 Bug fixes

- Fixed ignorePaths does not ignore files inside local modules. ([#33597](https://github.com/expo/expo/pull/33597) by [@kudo](https://github.com/kudo))
- Fixed unstable fingerprint on Windows. ([#33627](https://github.com/expo/expo/pull/33627) by [@kudo](https://github.com/kudo))
- Fixed negate `!` pattern ignore all paths in `.fingerprintignore`. ([#33671](https://github.com/expo/expo/pull/33671) by [@kudo](https://github.com/kudo))

### 💡 Others

- Remove extraneous arg from command help doc ([#33512](https://github.com/expo/expo/pull/33512) by [@wschurman](https://github.com/wschurman))
- Added `ExpoConfigAll` and `PackageJsonScriptsAll` in `SourceSkips`. ([#33598](https://github.com/expo/expo/pull/33598) by [@kudo](https://github.com/kudo))
- Added image sources from `expo-splash-screen` config-plugin properties. ([#33607](https://github.com/expo/expo/pull/33607) by [@kudo](https://github.com/kudo))

## 0.11.3 - 2024-12-02

### 🐛 Bug fixes

- Fixed `USE_RNCORE_AUTOLINKING_FROM_EXPO does not exist and no fallback value provided.` error. ([#33323](https://github.com/expo/expo/pull/33323) by [@kudo](https://github.com/kudo))
- Fixed a directory be entirely ignored even if there is negated pattern like `!**/dir/file`. ([#33324](https://github.com/expo/expo/pull/33324) by [@kudo](https://github.com/kudo))

## 0.11.2 — 2024-11-04

### 🎉 New features

- Show more information in fingerprint diff ([#32486](https://github.com/expo/expo/pull/32486) by [@wschurman](https://github.com/wschurman))
- Add ability to diff two fingeprint files to CLI ([#32488](https://github.com/expo/expo/pull/32488) by [@wschurman](https://github.com/wschurman))
- Create more formalized CLI ([#32541](https://github.com/expo/expo/pull/32541) by [@wschurman](https://github.com/wschurman))

### 💡 Others

- Add function signature stability test ([#32493](https://github.com/expo/expo/pull/32493) by [@quinlanj](https://github.com/quinlanj))
- Convert cli to typescript ([#32487](https://github.com/expo/expo/pull/32487) by [@wschurman](https://github.com/wschurman))

## 0.11.1 — 2024-10-22

### 💡 Others

- Fixed check-package test errors. ([#32232](https://github.com/expo/expo/pull/32232) by [@kudo](https://github.com/kudo))

## 0.11.0 — 2024-10-22

### 🛠 Breaking changes

- This version includes fingerprint result breaking changes. ([#31638](https://github.com/expo/expo/pull/31638) by [@kudo](https://github.com/kudo))

### 🎉 New features

- Added `useRNCoreAutolinkingFromExpo` option to support react-native core autolinking from `expo-modules-autolinking. ([#31638](https://github.com/expo/expo/pull/31638) by [@kudo](https://github.com/kudo))

### 💡 Others

- Upgrade `glob@7` to `glob@10`. ([#29927](https://github.com/expo/expo/pull/29927) by [@byCedric](https://github.com/byCedric))
- Set `enableReactImportsPatcher` as false by default from Expo SDK 52. ([#31728](https://github.com/expo/expo/pull/31728) by [@kudo](https://github.com/kudo))

## 0.10.3 - 2024-08-07

### 🎉 New features

- Added support to pass string array for `sourceSkips` in the `fingerprint.config.js`. ([#30754](https://github.com/expo/expo/pull/30754) by [@kudo](https://github.com/kudo))
- Added `ignorePaths` support to `fingerprint.config.js`. ([#30768](https://github.com/expo/expo/pull/30768) by [@kudo](https://github.com/kudo))

### 💡 Others

- Ignored nested node_modules by default. ([#30768](https://github.com/expo/expo/pull/30768) by [@kudo](https://github.com/kudo))
- Improved performance from matching ignoredPaths. ([#30784](https://github.com/expo/expo/pull/30784) by [@kudo](https://github.com/kudo))

## 0.10.2 - 2024-07-22

### 🐛 Bug fixes

- Fixed `fingerprint.config.js` loading error on EAS build. ([#30505](https://github.com/expo/expo/pull/30505) by [@kudo](https://github.com/kudo))

## 0.10.1 - 2024-07-15

### 🐛 Bug fixes

- Fixed broken `SourceSkips.PackageJsonAndroidAndIosScriptsIfNotContainRun`. ([#30344](https://github.com/expo/expo/pull/30344) by [@kudo](https://github.com/kudo))

## 0.10.0 - 2024-06-20

### 🛠 Breaking changes

- `diffFingerprints()` and `diffFingerprintChangesAsync()` have new output structure. ([#29709](https://github.com/expo/expo/pull/29709) by [@kudo](https://github.com/kudo))
- This version includes fingerprint result breaking changes because `SourceSkips.PackageJsonAndroidAndIosScriptsIfNotContainRun` is enabled by default. ([#29679](https://github.com/expo/expo/pull/29679) by [@kudo](https://github.com/kudo))

### 🐛 Bug fixes

- Fixed `diffFingerprints()` missing some items when the second fingerprint has fewer items than the first fingerprint. ([#29709](https://github.com/expo/expo/pull/29709) by [@kudo](https://github.com/kudo))
- Fixed Expo config sourcer using incorrect `cwd` by ([#29810](https://github.com/expo/expo/pull/29810) by [@a-gierczak](https://github.com/a-gierczak))
- Introduced `enableReactImportsPatcher` to fix inconsistent fingerprint hash between workflows. ([#29660](https://github.com/expo/expo/pull/29660) by [@kudo](https://github.com/kudo))
- Introduced `SourceSkips.PackageJsonAndroidAndIosScriptsIfNotContainRun` to fix inconsistent fingerprint for expo-updates. ([#29679](https://github.com/expo/expo/pull/29679) by [@kudo](https://github.com/kudo))

## 0.9.0 — 2024-06-05

### 🛠 Breaking changes

- Include `runtimeVersion` back to fingerprint. Use `SourceSkips.ExpoConfigRuntimeVersionIfString` to keep original behavior. ([#28712](https://github.com/expo/expo/pull/28712) by [@kudo](https://github.com/kudo))

## 0.8.0 — 2024-05-15

### 🎉 New features

- Added `fingerprint.config.js` support for a project to customize some options. ([#28860](https://github.com/expo/expo/pull/28860) by [@kudo](https://github.com/kudo))
- Added `sourceSkips` support to skip specific sourcers from fingerprint. ([#28712](https://github.com/expo/expo/pull/28712) by [@kudo](https://github.com/kudo))

### 🐛 Bug fixes

- Fixed missing community CLI autolinking source when it returns null values. ([#28835](https://github.com/expo/expo/pull/28835) by [@kudo](https://github.com/kudo))

## 0.7.1 — 2024-04-23

_This version does not introduce any user-facing changes._

## 0.7.0 — 2024-04-18

### 🎉 New features

- Add silent option. ([#27325](https://github.com/expo/expo/pull/27325) by [@wschurman](https://github.com/wschurman))
- Add debug option to enable verbose debug output. ([#27457](https://github.com/expo/expo/pull/27457) by [@wschurman](https://github.com/wschurman))
- Added sourcer for `patch-project` patches support. ([#27653](https://github.com/expo/expo/pull/27653) by [@kudo](https://github.com/kudo))
- [CLI] Enable debug info when `process.env.DEBUG` is defined. ([#27662](https://github.com/expo/expo/pull/27662) by [@kudo](https://github.com/kudo))

### 🐛 Bug fixes

- Fix fingerprint of ios (xcode projects). ([#26901](https://github.com/expo/expo/pull/26901) by [@wschurman](https://github.com/wschurman))
- Fix inconsistent hashes for autolinking. ([#27390](https://github.com/expo/expo/pull/27390) by [@wschurman](https://github.com/wschurman))
- Fixed expo-modules-autolinking sourcer missing some packages on iOS. ([#27442](https://github.com/expo/expo/pull/27442) by [@kudo](https://github.com/kudo))
- Add more default android ignores that differ per machine. ([#27577](https://github.com/expo/expo/pull/27577) by [@wschurman](https://github.com/wschurman))
- Added `react-native` package.json to fingerprint. **This will typically introduce fingerprint result breaking changes**. ([#27657](https://github.com/expo/expo/pull/27657) by [@kudo](https://github.com/kudo))
- Exclude `chalk` and `picocolors` packages from fingerprint. **This will introduce fingerprint result breaking changes**. ([#27760](https://github.com/expo/expo/pull/27760) by [@kudo](https://github.com/kudo))
- Add more default excludes for various xcode files. ([#28166](https://github.com/expo/expo/pull/28166) by [@wschurman](https://github.com/wschurman))

### 💡 Others

- Remove runtimeVersion from ignore normalization of expo config when policy. ([#27141](https://github.com/expo/expo/pull/27141) by [@wschurman](https://github.com/wschurman))

## 0.6.0 — 2023-12-12

_This version does not introduce any user-facing changes._

## 0.5.0 — 2023-11-27

### 🎉 New features

- Add CLI parameter for diffing with an existing fingerprint file. ([#25565](https://github.com/expo/expo/pull/25565) by [@brentvatne](https://github.com/brentvatne))

### 🐛 Bug fixes

- Fixed an issue that the whole react-native-community autolinking sources are missing when one library does not enable autolinking on a platform. ([#25542](https://github.com/expo/expo/pull/25542) by [@alfonsocj](https://github.com/alfonsocj))

### 💡 Others

- Replace `@expo/babel-preset-cli` with `expo-module-scripts`. ([#25420](https://github.com/expo/expo/pull/25420) by [@byCedric](https://github.com/byCedric))

## 0.4.1 — 2023-11-14

_This version does not introduce any user-facing changes._

## 0.4.0 — 2023-10-17

### 💡 Others

- Transpile for Node 18 (LTS). ([#24471](https://github.com/expo/expo/pull/24471) by [@EvanBacon](https://github.com/EvanBacon))

## 0.3.0 — 2023-09-20

### 🛠 Breaking changes

- This version includes fingerprint result breaking changes. ([#24520](https://github.com/expo/expo/pull/24520) by [@kudo](https://github.com/kudo))

### 🎉 New features

- Improve fingerprint sourcing scope for local config-plugins. ([#24520](https://github.com/expo/expo/pull/24520) by [@kudo](https://github.com/kudo))

## 0.2.0 — 2023-09-08

### 🛠 Breaking changes

- Normalize Expo config and remove `runtimeVersion` from fingerprint. Note that the fingerprint result will be changed from this version. ([#24290](https://github.com/expo/expo/pull/24290) by [@Kudo](https://github.com/kudo))

### 🎉 New features

- Added `options.ignorePaths` and **.fingerprintignore** to support. ([#24265](https://github.com/expo/expo/pull/24265) by [@Kudo](https://github.com/kudo))

## 0.1.0 — 2023-08-29

### 🛠 Breaking changes

- The fingerprint result is changed since this version. ([24097](https://github.com/expo/expo/pull/24097) by [@kudo](https://github.com/kudo))

### 🎉 New features

- Added `diffFingerprints()` to support diff for two fingerprints. ([24097](https://github.com/expo/expo/pull/24097) by [@kudo](https://github.com/kudo))

### 🐛 Bug fixes

- Fixed non-deterministic hash if packages hoisted from monorepo. ([24097](https://github.com/expo/expo/pull/24097) by [@kudo](https://github.com/kudo))
