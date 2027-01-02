# Router Tester

Run `pnpm prebuild` to generate the native projects, then run `pnpm ios` or `pnpm android` to build and launch the dev client.

Run `pnpm eas:build -p ios --profile development` to build on EAS. It uploads only the files this app needs from the monorepo.

## Feature categories

The home screen lists one entry for each feature category. Each category is a route directory in `app/`, such as `app/stack`, and its native E2E test has the same name, such as `e2e/stack.e2e.ts`. Keep each category small and focused on one Router feature, and add a button at the top of its index screen that returns home.

The older examples are in `app/legacy`. They use the `/legacy` URL prefix.

## Verify MultiColumn

Open **MultiColumn** from the home screen and try all three layouts. The iOS demo uses `ExperimentalStack`. To try it locally, run `pnpm --filter router-tester add react-native-screens@5.0.0-beta.2` from the repository root, then rebuild the app. Use the same screens version for the JavaScript bundle and native build.

In each layout, push **Details** and increment the counter. In the two- and three-column layouts, show and hide **Primary** and check that **Details** still shows the same count. Resize between compact and expanded widths and check the count again. In the three-column layout, you can show **Secondary** from **Supplementary** to reveal the stack.

On Android, with **Details** active, open the drawer and press system Back. Verify that **Details** is still active with the same count. Press Back again and verify that the stack returns to **Secondary** with the drawer closed.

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

The EAS workflow is for Expo team members only. External contributors should [run the native E2E suite locally](#run-the-native-e2e-suite-locally).

Run the workflow from `apps/router-tester` with the EAS CLI. Pass `--ref` with a pushed branch or commit so EAS checks out that revision from GitHub and skips the local monorepo upload.

```bash
# Run the full suite on both platforms from main
eas workflow:run .eas/workflows/e2e.yml --ref main
# Run only the Stack feature on iOS from a pushed branch
eas workflow:run .eas/workflows/e2e.yml --ref my-pushed-branch -F feature=stack -F platform=ios
```

Omit `platform` to test both platforms. Each test declares its supported platforms. For a feature that runs on one platform, select that platform when you start the workflow.
