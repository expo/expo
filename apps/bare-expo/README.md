# bare-expo

The Tests tab runs [Test Suite](../test-suite/README.md). The APIs and Components tabs show examples from [Native Component List](../native-component-list/).

## Launch the app

After [repository setup](../../CONTRIBUTING.md#-download-and-setup), run commands from `apps/bare-expo`. On Linux, set `TERMINAL` to your terminal application, for example `export TERMINAL=konsole`.

| Platform | Build and launch | Open the native project |
| --- | --- | --- |
| Android emulator | `pnpm android` | `pnpm edit:android` (Android Studio) |
| iOS Simulator | `pnpm ios` | `pnpm edit:ios` (Xcode) |

For Gradle, you can set `sdk.dir` in `android/local.properties`. The [emulator launcher](./scripts/start-emulator.sh) reads `ANDROID_SDK_ROOT` or `ANDROID_HOME` from the shell even when Gradle knows the SDK path.

Rebuild after changing native code. For iOS, run `pod install` in `apps/bare-expo/ios` before building and after changing native dependencies. The setup script installs pods automatically only when `ios/Pods` is missing.

To check Metro, run `curl http://localhost:8081/status`. A running server returns `packager-status:running`. The [app configuration](./app.json) uses `dev.expo.payments` on Android, `dev.expo.Payments` on iOS, and the `bareexpo` URL scheme.

## Run a test module

With the app running, [open one or more modules](./scripts/deep-link.sh) from a second terminal in `apps/bare-expo`.

```sh
pnpm open android Constants
pnpm open ios Constants Crypto
```

## Run end-to-end tests

Install Bun and the [Maestro prerequisites](./e2e/README.md#prerequisites). The runners execute UI flows and the [selected Test Suite modules](./e2e/TestSuite-test.native.js). Both commands reuse existing builds. Rebuild after changing the app or tests.

| Platform | Build if needed and run | Rebuild only |
| --- | --- | --- |
| Android | `pnpm test:android` | `pnpm test:android --build` |
| iOS | `pnpm test:ios` | `./scripts/start-ios-e2e-test.ts --build` |

On Android, `--build` skips emulator startup. Use `pnpm test:android --test` to require an existing release APK.

See [Running tests](./e2e/README.md#running-tests) to run a single Maestro flow.
