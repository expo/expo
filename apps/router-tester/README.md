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

## Run the native E2E suite on Expo Simulators from your computer

Run `eas login` or set `EXPO_TOKEN`. Your Expo account needs access to Expo Simulators and the Router Tester project.

Use an EAS Build that embeds JavaScript from the SDK 58 checkout you want to test. From `apps/router-tester`, create a build for the platform you want to run:

```bash
pnpm eas:build --platform ios --profile ios-simulator
pnpm eas:build --platform android --profile android-apk
```

Set the build ID for your target and run the same E2E command. Replace the example IDs with the IDs of your finished builds.

```bash
ROUTER_TESTER_IOS_BUILD_ID=your-ios-build-id pnpm test:e2e:device --target ios
ROUTER_TESTER_ANDROID_BUILD_ID=your-android-build-id pnpm test:e2e:device --target android
```

The runner starts and stops the remote device. The tests execute on your computer and write the report to `.e2e/report.json`. A target uses a local device when its build ID is unset.
