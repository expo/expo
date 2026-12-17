# create-expo-module

## 59.0.1

### Patch Changes

- Support Expo Modules API 2.0 modules in `add-platform-support`. The new native code uses the Expo Modules API version of the existing native code, and `--modules-api` selects another version. A module without native code gets the Expo Modules API 2.0 by default, or the Module DSL when the template or the Expo SDK of the project doesn't support it. The new platform uses the Module DSL when the Expo Modules API 2.0 doesn't support a feature of the module on it yet. ([#53011](https://github.com/expo/expo/pull/53011) by [@behenate](https://github.com/behenate))
- [Internal] Derive the generated class names in one place. ([#53008](https://github.com/expo/expo/pull/53008) by [@behenate](https://github.com/behenate))
- Create native modules with the Expo Modules API 2.0 by default. The new templates require Expo SDK 59 or later. Pass `--modules-api v1` to use the Module DSL. Local modules in projects with Expo SDK 58 or earlier keep using the Module DSL. The CLI also uses the Module DSL for `SwiftUIView` on Apple platforms and for `ViewEvent`, `ComposeView`, and `ComposeModifier` on Android. ([#53010](https://github.com/expo/expo/pull/53010) by [@behenate](https://github.com/behenate))
- Fix `add-platform-support` to ignore native test sources when detecting a module's name and features. ([#53011](https://github.com/expo/expo/pull/53011) by [@behenate](https://github.com/behenate))

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- [iOS] Add an `spm.config.json` that marks the module as built from source and, for SwiftUI modules, declares the dependency on `@expo/ui`, so the Expo SwiftPM plugin can build it. `create-expo-module` writes this file only for a module with Apple support, also when it adds Apple support to an existing module that has no `spm.config.json`. ([#54577](https://github.com/expo/expo/pull/54577) by [@chrfalch](https://github.com/chrfalch))
- Use @expo/env instead of getenv to read environment variables. ([#52934](https://github.com/expo/expo/pull/52934) by [@kitten](https://github.com/kitten))
- Fix the CLI failing to start with `Cannot find module '@expo/env'`. ([#53326](https://github.com/expo/expo/pull/53326) by [@alanjhughes](https://github.com/alanjhughes))

## 58.0.3

### Patch Changes

- Fixed the example app bundling a second copy of `react-native` and `expo` from the module's dependencies, which crashed it with `TypeError: property is not writable` when the module was created with pnpm. The example app now enables `experiments.autolinkingModuleResolution`. ([#51267](https://github.com/expo/expo/pull/51267) by [@behenate](https://github.com/behenate))
- Fix creating a standalone module with pnpm 11 and later failing with `ERR_PNPM_IGNORED_BUILDS`. When pnpm 11 or later is used and the module isn't a project of an existing pnpm workspace, the module and its example app now get their own `pnpm-workspace.yaml`, which skips the unneeded install scripts of Jest's dependencies. Inside an existing pnpm workspace that doesn't allow these scripts, `create-expo-module` now explains how to allow them. The example app's dependencies are now installed once, after the template files are in place. ([#51249](https://github.com/expo/expo/pull/51249) by [@behenate](https://github.com/behenate))

## 58.0.2

### Patch Changes

- Stop creating local modules, and adding platforms to them, in projects using Expo SDK 55 or earlier. The error suggests `npx create-expo-module@sdk-55 --local` instead. Pass `--ignore-compatibility-check` to use the current template anyway. ([#50181](https://github.com/expo/expo/pull/50181) by [@behenate](https://github.com/behenate))
- Roll back files written by module creation or `add-platform-support` when generation fails, and remove downloaded template directories. An invalid `--source` path is now reported without a stack trace. ([#50182](https://github.com/expo/expo/pull/50182) by [@behenate](https://github.com/behenate))
- Fix absolute destinations for standalone modules being created inside the current directory. Standalone modules now get their podspec metadata from `package.json`, and Android uses the `--module-version` value. ([#50184](https://github.com/expo/expo/pull/50184) by [@behenate](https://github.com/behenate))

## 58.0.1

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
