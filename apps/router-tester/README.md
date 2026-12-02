# Router Tester

Run `pnpm prebuild` to generate the native projects, then run `pnpm ios` or `pnpm android` to build and launch the dev client.

Run `pnpm eas:build -p ios --profile development` to build on EAS. It uploads only the files this app needs from the monorepo.

## Run the native E2E suite locally

Install the workspace dependencies from the repository root. Use Node 22.22.3 or later on Node 22, or Node 24.8 or later. Boot an iOS simulator or Android emulator, then run these commands from `apps/router-tester`.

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

Find the test report in `.e2e/report.json`. Run `pnpm exec e2e doctor` to check the local runner and device setup.

## Run the native E2E suite on EAS

Once the workflow is on `main`, members of the Router Tester EAS project with the Developer role or higher can run **Router Tester E2E** from the project's Workflows dashboard. The project must be connected to the Expo monorepo with `apps/router-tester` as the base directory.

Run the workflow from `apps/router-tester` with the EAS CLI. Pass `--ref` with a pushed branch or commit so EAS checks out that revision from GitHub and skips the local monorepo upload.

```bash
# Run the full suite on both platforms from main
eas workflow:run .eas/workflows/e2e.yml --ref main
# Run only the Stack feature on iOS from a pushed branch
eas workflow:run .eas/workflows/e2e.yml --ref my-pushed-branch -F feature=stack -F platform=ios
```

Omit `platform` to test both platforms. Each test declares its supported platforms. For a feature that runs on one platform, select that platform when you start the workflow. The daily run starts at 07:00 UTC on the repository's default branch and runs the full suite.

Each job tests the embedded-JavaScript build from the same workflow run. The iOS job uses Expo Simulators with the workflow's built-in Expo token. The Android job installs the APK on an emulator running on its EAS worker. The suite needs no model credentials. Find the JSON report, JUnit XML, traces, and any failure recordings under **Artifacts** on the workflow run.
