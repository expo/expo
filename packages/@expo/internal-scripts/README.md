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

For module tests, use `@expo/internal-scripts` as the Jest preset. For Node or config plugin tests, use `@expo/internal-scripts/jest-preset-cli` or `@expo/internal-scripts/jest-preset-plugin`. Packages with multiple test targets can use `@expo/internal-scripts/createCompositeJestPreset`.

The base TypeScript and module Jest presets enable the `expo-source` condition to resolve workspace source files without requiring build outputs.

Packages built with `ncc` extend [`@expo/internal-scripts/tsconfig.ncc`](./tsconfig.ncc.json). This preset clears `customConditions` so TypeScript resolves compiled declarations instead of following `expo-source`. It disables JavaScript compilation because `ncc` can include JavaScript dependencies in the TypeScript project on Windows. Write tests and mocks in TypeScript to keep them in the typecheck.

See [Expo Module Infrastructure](../../../guides/Expo%20Module%20Infrastructure.md) for repository development conventions.
