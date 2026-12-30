# Brownfield E2E tests

Build the local Expo CLI from the repository root with `pnpm turbo run build --filter=@expo/cli` if its output is missing or stale.

Both suites use the same [Jest setup](./scripts/global-setup.js). It builds Create Expo, `expo-build-properties` and the Brownfield CLI and config plugin. It also deletes every `.tgz` in `templates/expo-template-default/` before packing the local template. Move any archives you need to keep out of that directory first.

Run the relevant command from `packages/expo-brownfield`.

- `pnpm test:e2e-cli` checks help, version, argument handling, Android tasks and the build commands for both platforms.
- `pnpm test:e2e-plugin` checks config plugin options during Android and iOS prebuild.
