# Expo CLI

Changes to command names, flags, and help text affect the public interface. Keep them in scope only when the task calls for them.

- Preserve startup order in [src/index.ts](./src/index.ts). Project commands must select their mode before loading app config or environment files. Keep command imports lazy so unrelated commands don't pay their startup cost.
- [Find running commands and inspect live or recorded events](./docs/events.md#reading-logs) before adding logs or repeating an expensive command. Keep machine-readable command output free of debug messages.
- Follow the [event guide](./docs/events.md#defining-events) when adding or changing diagnostics.
- Check [the testing guide](./docs/testing.md) and [global Jest mocks](./jest.setup.ts) before choosing a test. A unit test may exercise a mock where you intended to verify a real subprocess or filesystem operation.

## Windows paths

The CLI runs on Windows even though this repository requires WSL for development. Metro module specifiers need forward slashes. Use `convertPathToModuleSpecifier` from [metroOptions.ts](./src/start/server/middleware/metroOptions.ts) at that boundary and keep native paths for filesystem calls.

Windows environment keys can appear with different casing when copied into a plain object. See [open.ts](./src/utils/open.ts) for the `SYSTEMROOT` and `SystemRoot` fallback. Keep iOS-only operations out of Windows command paths.
