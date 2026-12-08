# Router Tester

Run `pnpm prebuild` to generate the native projects, then run `pnpm ios` or `pnpm android` to build and launch the dev client.

Run `pnpm eas:build -p ios --profile development` to build on EAS. It uploads only the files this app needs from the monorepo.

## Run the native E2E suite locally

Install the workspace dependencies from the repository root. Use Node 22.22.3 or later on Node 22, or Node 24.8 or later. Boot an iPhone simulator or Android emulator. Then run these commands from `apps/router-tester`.

```bash
pnpm prebuild
# Build and install on iOS
pnpm ios --configuration Release --no-bundler
# Build and install on Android
pnpm android --variant release --no-bundler
```

The release builds embed JavaScript. After changing Expo Router source, run `pnpm --filter expo-router build` from the repository root. Rebuild and install the app after changing app or SDK code. The tests drive the installed `dev.expo.routertester` app and run without Metro or model credentials.

```bash
# Run the Stack smoke test on iOS
pnpm test:e2e:device --target ios e2e/stack.e2e.ts
# Run all native E2E tests on Android
pnpm test:e2e:device --target android
# Run all tests on both platforms when both devices are available
pnpm test:e2e:device
```

Use `--target` with `--device` and a device name or ID to select a specific simulator or emulator.
Find the test report in `.e2e/report.json`. Run `E2E_TELEMETRY_DISABLED=1 pnpm exec e2e doctor` to check the local runner and device setup.

The suite covers Stack, Native Tabs, Toolbar, and Link Preview. The fixtures live under `app/e2e/`.
