# Expo module infrastructure

This guide covers SDK packages in the Expo monorepo. For an app's own native module, see [Create a local Expo module](https://docs.expo.dev/modules/get-started/).

SDK packages use [`@expo/internal-scripts`](../packages/@expo/internal-scripts/README.md) as a `workspace:*` development dependency. See [Common package scripts](../CONTRIBUTING.md#common-package-scripts) for the build, test, and lint workflow.

## Generated configuration

Run `pnpm expo-module configure` from the package directory. It creates missing standard files and refreshes files marked `@generated`. Optional templates such as `oxlint.config.mjs` are refreshed only when the marked file already exists. Review and commit the generated configuration.

To customize Oxlint, replace the generated re-export with a configuration that extends the shared preset and preserves its `ignorePatterns`. Remove the `@generated` marker so the next configuration run keeps your changes. See [linting guardrails](../packages/@expo/internal-scripts/oxlint-rules/README.md#where-to-enable-a-rule) for a package example.

## Builds and tests

For a typical SDK module, `expo-build src` compiles `src/` into `build/`. Point the published entry point at the compiled file. The generated TypeScript configuration sets `noEmit` because `expo-build` handles compilation.

Git ignores package `build/` directories. When you run `pnpm build` from the root after switching branches, Turbo can restore [declared outputs](../turbo.json) from its local cache or Expo's shared remote cache when available.

The default Jest preset runs iOS, Android, web, and Node projects. See [test presets and source resolution](../packages/@expo/internal-scripts/README.md#tests-and-source-resolution) for Node tools, config plugins, and packages that still need build outputs.

## Package metadata

Set the repository and issue tracker to `expo/expo`. Point the homepage at the package directory on `main`. Use `Expo` as the author and `MIT` as the license.
