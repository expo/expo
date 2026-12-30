# @expo/internal-scripts

Private development tooling shared by packages in the Expo monorepo. This package is not published to npm.

Add it as a workspace development dependency:

```json
{
  "devDependencies": {
    "@expo/internal-scripts": "workspace:*"
  }
}
```

The package provides:

- `expo-build` for compiling JavaScript and TypeScript with SWC.
- `expo-module` for shared tasks such as configuration, dependency checking, formatting, cleaning, and publishing.
- TypeScript configurations: `@expo/internal-scripts/tsconfig.base`, `tsconfig.node`, `tsconfig.ncc`, and `tsconfig.plugin`.
- The shared lint configuration at `@expo/internal-scripts/oxlint.config.base`.
- [Linting guardrails](./oxlint-rules/README.md) for code patterns that have repeatedly led you or other agents down the wrong path.
- Jest presets and helpers for internal module, Node, and config plugin tests.

## Choosing a build format

Use the default `esm` target for modules bundled by Metro. Use `mjs` for ES modules loaded directly by Node.js and `cjs` for CommonJS. For example, [expo-server](../../expo-server/package.json) builds both Node.js formats with `expo-build cjs:src=build/cjs mjs:src=build/mjs`.

Keep relative imports extensionless in shared TypeScript sources. Metro may fail to resolve `./helper.js` when only `helper.ts` exists. The [`mjs` target](./bin/expo-build) rewrites `./helper` to `./helper.mjs` so Node.js can load it directly.

## Tests and source resolution

Packages built with `ncc` extend `@expo/internal-scripts/tsconfig.ncc`. This preset disables JavaScript compilation because `ncc` can include JavaScript dependencies in the TypeScript project on Windows. Write tests and mocks in TypeScript to keep them in the typecheck.

For module tests, use `@expo/internal-scripts` as the Jest preset. For Node or config plugin tests, use `@expo/internal-scripts/jest-preset-cli` or `@expo/internal-scripts/jest-preset-plugin`. Packages with multiple test targets can use `@expo/internal-scripts/createCompositeJestPreset`.

The [Node preset](./jest-preset-cli.cjs) doesn't load [Expo CLI's mocks](../cli/jest.setup.ts). Packages such as [require-utils](../require-utils/jest.config.js) opt in through Jest's `setupFiles`. If your test needs real files or subprocesses, check [which modules are mocked](../cli/docs/testing.md#global-mocks) and unmock only those you need, as in the [Node adapter test](../../expo-server/src/__tests__/node-adapters-test.ts).

The [base TypeScript config](./tsconfig.base.json) and [module Jest preset](./createJestPreset.cjs) enable `expo-source`. This resolves a workspace import to source only if the package exposes that condition for the requested entry point. Check subpaths separately. A declaration that re-exports from `plugin/build` still needs the compiled plugin types.

The [ncc preset](./tsconfig.ncc.json) clears `customConditions` so TypeScript resolves compiled declarations instead of following `expo-source`. A normal root `pnpm install` runs the workspace build during `prepare`. If you skipped install scripts, build the required dependencies before diagnosing missing declarations. Running `build` and `typecheck` in the same Turbo invocation does not guarantee their order.

If `typecheck` needs compiled declarations, declare its build dependencies in the package's `turbo.json`. Extend `["//"]` to inherit the [shared task inputs, outputs, and logging](../../../turbo.json). [create-expo](../../create-expo/turbo.json) uses `^build` to build its dependencies. [expo-doctor](../../expo-doctor/turbo.json) lists individual builds to avoid building the entire Expo SDK dependency tree. Include indirect re-exports such as [`expo/metro-config`](../../expo/metro-config.d.ts), which needs `@expo/metro-config` declarations.

When testing source resolution without build output, check the inferred types of imports. With `skipLibCheck`, a missing re-export in a declaration file can leave an import typed as `any` even when the typecheck passes.

See [Expo Module Infrastructure](../../../guides/Expo%20Module%20Infrastructure.md) for repository development conventions.
