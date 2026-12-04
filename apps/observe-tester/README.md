# Observe Tester

Open **Tests** in the app to browse the original feature screens and the repeatable cases in one catalog. Related repeatable cases appear on their feature screens. Open a case to run it and get a run ID for verifying its telemetry through the EAS CLI.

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

Use a fresh install for the first run. Setting `OBSERVE_E2E_PROJECT_ID` at build time enables the test route, selects the EAS project, sets the `observe-tester-e2e` environment, and omits the `expo-observe` config plugin so the SDK uses its default granted-consent path. Keep the same environment variables for prebuild, build, and the runner. If the build uses `OBSERVE_ENV=staging`, set `EXPO_STAGING=1` for the CLI queries. The release build embeds JavaScript. Rebuild after changing fixtures or workspace code.

The runner preflights EAS access and prints a run ID. It uses unique case markers inside that run to correlate server records. EAS CLI JSON is the source for every telemetry assertion. Find the report in `.e2e/report.json`. Use `E2E_TELEMETRY_DISABLED=1 pnpm exec e2e doctor` for device setup issues.

```sh
pnpm test:e2e:device --list --target ios
pnpm test:e2e:device --target android --grep 'typed events'
```

### Coverage and additional fixtures

| Scenario | Server query |
| --- | --- |
| Startup metrics, automatic dispatch, relaunch, iOS foreground rollover, Android offline recovery | `observe:events`, `observe:session` |
| Router and standalone React Navigation timings and parameter filtering | `observe:metrics`, `observe:session` |
| Event severity, typed and global attributes, burst delivery, ignored data, sampling, feedback rating and scale | `observe:events`, `observe:metrics`, `observe:session` |
| Reported errors, global handler errors, local and root error boundaries, fatal JavaScript, and Android native crashes | `observe:session`, `observe:event` |
| Custom spans, HTTP filtering and redaction, Reanimated, JS long tasks, and oversized images | `observe:traces`, `observe:trace`, `observe:events`, `observe:session` |
| Update download and attribution | `observe:session`, `observe:events` |

Initial device runs passed typed events, HTTP spans, and oversized images on iOS, and typed events, the event burst, background delivery, offline recovery, and ignored data on Android. Startup, Android Router, and Android sampling failed during those runs and need a rerun with the revised fixtures. A full pass on both platforms is pending.

- To cover standalone React Navigation, rebuild both platforms with `OBSERVE_E2E_NAVIGATION=react-navigation` and run with the same variable and `--grep 'standalone React Navigation'`. Expo Router uses the default build.
- The HTTP-span and oversized-image cases use the [Observe Tester Hosting preview](https://observability--observe-tester-fixtures.expo.app) by default. It serves `/status/200`, `/status/404`, and the 4096 × 4096 image at `/fixtures/oversized.png`. Override the origin with `OBSERVE_E2E_HTTP_URL` or the image with `OBSERVE_E2E_IMAGE_URL`.
- For OTA, set `OBSERVE_E2E_UPDATE_CHANNEL` before prebuild and build so the app queries a dedicated EAS Update channel. Publish an update with the matching runtime version that includes the test fixture. Set `OBSERVE_E2E_UPDATE_ID` to that platform's update ID and test with a fresh install of the embedded build. Run the case with `--tag ota`. Reinstall the embedded build before running the suite again.
- React Native only enables unhandled promise rejection tracking in development. The release suite tests the global error handler using a nonfatal error and a separate fatal JavaScript throw.
- EAS CLI 27.11.0 exposes feedback attributes through the session timeline and omits the feedback message body. The fixture submits a synthetic message and the assertion verifies receipt and rating metadata. The message field is unverified.
- Run native diagnostic checks serially. Android crash reporting requires an emulator or device that provides application exit records. On a physical iOS device with MetricKit delivery, or on Android for ANR, Java heap exhaustion, and low-memory exits, use the existing Debug triggers. Take a baseline with the `background` fixture before triggering the diagnostic, relaunch, then query `eas observe:session <session-id> --project-id <project-id> --json` for the report. When the OS reports an exit against a separate session, use `eas observe:errors --platform <platform> --environment observe-tester-e2e --start <ISO-time> --project-id <project-id> --json` and inspect the fingerprint's occurrences to find the test report. MetricKit delivery depends on the device and OS and may arrive after the next launch.
- The startup test launches directly into the fixture and accepts the launch type classified by the SDK. Bundle load time is checked when available because React Native must report both bundle timing markers. For manual startup measurement, stop the test build and launch it with `observe://e2e-scenario?scenario=startup&runId=<unique-id>`, then tap **Run scenario** and query `observe:session` for the marked session. Opening the Tests tab first marks the app interactive before the startup case opens. Use the existing Preloaded example to verify a warm render on first focus after preloading.

To capture an identifiable session for a manual scenario, open `observe://e2e-scenario?scenario=background&runId=<unique-id>`, tap **Run scenario**, then background the app. Query `eas observe:events observe-e2e.marker --property run_id=<unique-id> --project-id <project-id> --json` for its session ID.

## Run the native E2E suite on EAS

Expo team members with Developer access can start **Observe Tester E2E** from the Workflows tab for the `expo/observability` project. You can also run it from `apps/observe-tester` against a pushed Git ref.

```sh
eas workflow:run .eas/workflows/e2e.yml --ref my-pushed-branch
eas workflow:run .eas/workflows/e2e.yml --ref my-pushed-branch -F platform=ios -F 'test_filter=typed events'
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
