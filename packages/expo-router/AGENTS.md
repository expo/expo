# Expo Router

Judge feature support by what Expo Router exposes. The `expo-router/react-navigation` compatibility layer exposes only part of React Navigation.

## App verification

Use router-tester for simulator checks. Internal agents follow the [EAS simulator instructions](../../apps/router-tester/AGENTS.md). External contributors follow the [local iOS or Android setup](../../apps/router-tester/README.md#run-the-native-e2e-suite-locally).

For internal runs, both Xcode 27 and Xcode 26 builds must pass when you change iOS native code or update a dependency that includes iOS code. Run these commands in `apps/router-tester`.

```sh
pnpm eas:build -p ios --profile ios-simulator --non-interactive
pnpm eas:build -p ios --profile ios-simulator-xcode-26 --non-interactive
```

For integration and end-to-end coverage, check [router-e2e](../../apps/router-e2e/package.json) and the [CLI test scripts](../@expo/cli/package.json).

## Conventions

- Check [Router Server](../@expo/router-server/package.json) when changing route manifests, typed routes, or server rendering. The [CLI](../@expo/cli/package.json) uses it for development and export.
- Use `.ios`, `.android`, `.native`, and `.web` file suffixes for platform-specific implementations and tests. Import implementation modules through their extensionless base path so the resolver selects the matching variant.
- Keep navigator-specific logic in that navigator or its router, not in shared core such as `useNavigationBuilder`.

## Testing

- Run `pnpm test <test-file>` in this package. If stale build output remains after moving or deleting files, run `pnpm clean` before rebuilding.
- Use [`renderRouter`](./src/testing-library/index.tsx) for route behavior. For hooks that need Router context, use the [route-aware hook helper](./src/hooks/__tests__/renderHook.tsx). The `renderHook` export from `src/testing-library` has no Router context.
- Keep the layout, route map, and render call inline in each test. Avoid setup helpers, config maps, and `describe.each`.
- Assert literal results. Split cases into separate tests instead of using `includes()`, ternaries, or `if` in the test body.
- Assert whole messages with `toHaveBeenCalledWith('<full message>')`, not `expect.stringContaining(...)`.
- Restore spies and mocks after tests. Explain non-obvious mock call indices close to their assertions.
- For Swift changes, tests in `ios/Tests/` use Swift Testing (`@Test`/`@Suite`, `#expect`/`#require`). Run `et native-unit-tests --packages expo-router -p ios` when relevant. See [native test setup](../../CONTRIBUTING.md#native-unit-tests).

## Code style

- Explain each `as` cast in a nearby comment.
- For latest-value callbacks in effects, consider `useEffectEvent`. For stable callback identity, consider [`useLatestCallback`](./src/utils/useLatestCallback.ts). Keep `useRef` when mutable identity is required.
- Keep code working with and without React Compiler. Prefer `unknown` and narrow it where practical instead of adding `any`.

## Changelog and docs

Describe the user-visible change in one sentence in the [changeset](../../.changeset/README.md). Include necessary breaking changes and migration steps. Keep implementation details in the PR or docs.

Update affected guides or API reference in [`docs/`](../../docs/) when behavior or public API changes.
