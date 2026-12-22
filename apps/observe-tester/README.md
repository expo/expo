# Observe Tester

Observe Tester has manual screens for each `expo-observe` feature. The native E2E suite drives the same screens and verifies their telemetry through the EAS CLI.

## Run the native E2E suite locally

Use Node 22.22.3 or later on Node 22, or Node 24.8 or later. Install the workspace dependencies and build the app's workspace dependencies from the repository root.

```sh
pnpm install
pnpm exec turbo run build --filter='observe-tester^...'
```

Install EAS CLI 27.11.0 and authenticate with an account that can query Observe events, session timelines, errors, and traces. Set `OBSERVE_E2E_CLI` to an absolute executable path if `eas` is outside your PATH. Run the following from `apps/observe-tester`.

```sh
export OBSERVE_E2E_PROJECT_ID='your-test-project-uuid'

# Build and install on a booted iOS simulator.
pnpm prebuild --platform ios
pnpm ios --configuration Release --no-bundler

# Build and install on a booted Android emulator.
pnpm prebuild --platform android
pnpm android --variant release --no-bundler

pnpm test:e2e:device --target ios
pnpm test:e2e:device --target android
```

When more than one simulator or emulator is booted, set `OBSERVE_E2E_IOS_DEVICE` or `OBSERVE_E2E_ANDROID_DEVICE` to the device name or UDID. Pass the same device to `--device` of `pnpm ios` and `pnpm android`.

Use a fresh install for the first run. Setting `OBSERVE_E2E_PROJECT_ID` at build time enables the run marker, selects the EAS project, sets the `observe-tester-e2e` environment, and omits the `expo-observe` config plugin so the SDK uses its default granted-consent path. Keep the same environment variables for prebuild, build, and the runner. If the build uses `OBSERVE_ENV=staging`, set `EXPO_STAGING=1` for the CLI queries. The release build embeds JavaScript. Rebuild after changing a screen or workspace code.

The runner preflights EAS access and prints a run ID. EAS CLI JSON is the source for every telemetry assertion. Find the report in `.e2e/report.json`. Use `E2E_TELEMETRY_DISABLED=1 pnpm exec e2e doctor` for device setup issues.

```sh
pnpm test:e2e:device --list --target ios
pnpm test:e2e:device --target android --grep 'typed events'
```

### How a test finds its records

Each test starts a new app process, so each test has its own session. The test opens a manual screen by deep link, for example `observe://debug?runId=<run-id>`, and taps the controls by test ID. In an E2E build, `components/E2ERun.tsx` reads these link parameters:

- `runId` makes the app send an `observe-e2e.marker` event and then dispatch its stored events. The test reads the session ID from the marker. It then matches the records of that session by the fixed names and messages of the screen.
- `phase` names a second marker in the same run. The default is `main`. The app applies each combination of run ID, phase, and config one time.
- `config` applies a named config change: `ignored`, `sampled`, `dispatch-disabled`, `errors-disabled`, or `network-filter`. Another value, such as `default`, restores the base config. A phase under `sampled` or `dispatch-disabled` has no server marker of its own.

The app shows the state of the last link in the `e2e-run-status` text at the top of the screen, below the status bar. The text is `<phase>: recorded` after the app records the marker, and `<phase>: settled` after the dispatch ends. The test waits for this text before it continues.

The test files in `e2e/` have one file for each feature. `e2e/fixtures.ts` has the shared run fixture, and `e2e/eas-observe.ts` has the EAS CLI queries. A change to a name, a message, or a test ID on a manual screen can break a test.

### Coverage and additional builds

| Test file | Coverage | Server query |
| --- | --- | --- |
| `startup` | Startup metrics and app metadata | `observe:session` |
| `delivery` | Automatic dispatch, relaunch, iOS foreground rollover, Android offline recovery, disabled dispatch | `observe:events` |
| `events` | Event severity, typed and global attributes, burst delivery | `observe:events` |
| `navigation` | Router and standalone React Navigation timings, parameter filtering, ignored data | `observe:session`, `observe:events` |
| `errors` | Reported errors, error attribute filters, global handler errors, local and root error boundaries, disabled error handling, sampling, feedback | `observe:session`, `observe:event`, `observe:events`, `observe:errors` |
| `crashes` | Fatal JavaScript errors and Android native crashes | `observe:session`, `observe:event` |
| `traces` | Custom spans, HTTP filtering and redaction | `observe:traces`, `observe:trace` |
| `integrations` | Reanimated, JS long tasks, and oversized images | `observe:session`, `observe:events` |
| `updates` | Update download and attribution | `observe:session` |

Each test also reads its marker with `observe:events`.

- To cover standalone React Navigation, rebuild both platforms with `OBSERVE_E2E_NAVIGATION=react-navigation` and run with the same variable and `--grep 'standalone React Navigation'`. Expo Router uses the default build.
- The Trace spans and Expo Image screens use the [Observe Tester Hosting preview](https://observability--observe-tester-fixtures.expo.app). It serves `/status/200`, `/status/404`, and the 4096 × 4096 image at `/fixtures/oversized.png`. `utils/fixtureHost.ts` has the origin.
- For OTA, set `OBSERVE_E2E_UPDATE_CHANNEL` before prebuild and build so the app queries a dedicated EAS Update channel. Publish an update with the matching runtime version. Set `OBSERVE_E2E_UPDATE_ID` to that platform's update ID and test with a fresh install of the embedded build. Run the case with `--tag ota`. Reinstall the embedded build before running the suite again.
- React Native only enables unhandled promise rejection tracking in development. The release suite tests the global error handler using a nonfatal error and a separate fatal JavaScript throw.
- The error attribute test reports an error with an `e2e.run_id` attribute and finds it with `observe:errors --attribute`. The test is skipped when the EAS CLI does not have `--attribute` or the EAS API does not accept attribute filters. To run it before a release, set `OBSERVE_E2E_CLI` to a local EAS CLI build that has the flag.
- EAS CLI 27.11.0 exposes feedback attributes through the session timeline and omits the feedback message body. The test sends a star rating and verifies the rating, the scale, and an attribute. The message field is unverified.
- Run native diagnostic checks serially. Android crash reporting requires an emulator or device that provides application exit records. On a physical iOS device with MetricKit delivery, or on Android for ANR, Java heap exhaustion, and low-memory exits, use the existing Debug triggers. Open `observe://debug?runId=<unique-id>` before triggering the diagnostic, relaunch, then query `eas observe:session <session-id> --project-id <project-id> --json` for the report. When the OS reports an exit against a separate session, use `eas observe:errors --platform <platform> --environment observe-tester-e2e --start <ISO-time> --project-id <project-id> --json` and inspect the fingerprint's occurrences to find the test report. MetricKit delivery depends on the device and OS and may arrive after the next launch.
- The startup test launches into the Metrics tab, taps **Mark as interactive**, and accepts the launch type classified by the SDK. Bundle load time is checked when available because React Native must report both bundle timing markers. Use the existing Preloaded example to verify a warm render on first focus after preloading.

To find the session of a manual check, open a screen of an E2E build with a run ID, for example `observe://debug?runId=<unique-id>`. Query `eas observe:events observe-e2e.marker --property run_id=<unique-id> --project-id <project-id> --json` for its session ID.

## Run the native E2E suite on EAS

Expo team members with Developer access can start **Observe Tester E2E** from the Workflows tab for the `expo/observability` project. You can also run it from `apps/observe-tester`. The command uploads the local checkout. The project has no linked GitHub repository, so `--ref` does not work.

```sh
eas workflow:run .eas/workflows/e2e.yml
eas workflow:run .eas/workflows/e2e.yml -F platform=ios -F 'test_filter=typed events'
```

The workflow builds the selected platforms and runs the existing suite on Expo Simulators. It uses the linked Observe project for telemetry and the workflow job token for EAS CLI queries. Both platforms run by default. If a title filter matches a case on only one platform, select that platform.

Download the JSON and JUnit reports and available traces and videos from the test job's artifacts. Use the local suite for Android offline recovery, standalone React Navigation, and OTA attribution.

## Deploy the hosted fixtures

From `apps/observe-tester`, export the web app and deploy to the fixture alias on the linked EAS project.

```sh
unset OBSERVE_E2E_PROJECT_ID
pnpm exec expo export --platform web
eas deploy --alias observe-tester-fixtures --no-source-maps
```
