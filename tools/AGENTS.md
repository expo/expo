# Expotools (`et`)

Use `et <command>` from the repository root to exercise the working tree. The [launcher](./bin/expotools.js) checks the source checksum and build output before deciding whether to rebuild. Running `node build/expotools.js` can exit successfully without dispatching a command.

## Verification

Run `pnpm tsc --noEmit`, `pnpm lint --max-warnings 0`, and `pnpm test` from `tools/`. The test script builds the tools first. The root `tsc` command does not check this project.

The [expotools workflow](../.github/workflows/expotools.yml) also builds workspace dependencies and checks SwiftPM manifests and related files. Follow the workflow for the comparison base when those checks apply.

## `et verify`

Dispatch, status, and `ls` use `@expo/verify` with the [repository profile](../.expo-agents/verify/). The `roundup` command runs locally. When updating the engine, check the local pin in [VerifyCommand.ts](./src/commands/VerifyCommand.ts) and the [workflow fallback](../.github/workflows/verify.yml). The repository variable `VERIFY_VERSION` takes precedence over the workflow fallback.
