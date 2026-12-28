# Changelog

## 59.0.0

### Major Changes

- Replace `expo-app-metrics` with a stub that throws on import. The code moved to `expo-observe`. Import the API from `expo-observe` and the debug-only APIs from `expo-observe/debug`, then remove `expo-app-metrics` from your dependencies. ([#53611](https://github.com/expo/expo/pull/53611) by [@Ubax](https://github.com/Ubax))
- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Minor Changes

- Store no data when the `expo-observe` config plugin sets the `consent` option to `'not-granted'`. ([#53709](https://github.com/expo/expo/pull/53709) by [@Ubax](https://github.com/Ubax))
- Apply the consent value from `Observe.setConsent`. A saved value overrides the `consent` option of the `expo-observe` config plugin on later launches. Without consent, startup metrics stay in memory until a grant saves them. ([#53710](https://github.com/expo/expo/pull/53710) by [@Ubax](https://github.com/Ubax))
- [Internal] Add `reportFeedback` to record user feedback as an `expo.feedback` log event. ([#53261](https://github.com/expo/expo/pull/53261) by [@Ubax](https://github.com/Ubax))

### Patch Changes

- [Android] Fix the time-to-interactive network summary counting requests made before launch. ([#53256](https://github.com/expo/expo/pull/53256) by [@douglowder](https://github.com/douglowder))
- [iOS] Fixed `clearStoredEntries` doing nothing. It now deletes the stored metrics, logs, spans, crash reports, and pending fatal errors, while sessions that are still running keep recording. ([#51003](https://github.com/expo/expo/pull/51003) by [@jiunshinn](https://github.com/jiunshinn))
- [Internal] Export the `js.exception` and `native.exception` log names as constants. ([#51930](https://github.com/expo/expo/pull/51930) by [@Ubax](https://github.com/Ubax))
- [iOS] Attribute native crash reports to the session of the crashed process on iOS 17 and later. Before, all crashes in one MetricKit payload went to the same session, and only the first crash was kept. A crash of a launch that never stored a session, for example a launch that failed before the app's code ran, now gets a new session with the app version, build number and OS version of that launch. The metrics database is recreated once after the update, so data that was not yet sent is lost. ([#53973](https://github.com/expo/expo/pull/53973) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Fix the main session being marked inactive when the metrics database opened in a later second than the session started. ([#54066](https://github.com/expo/expo/pull/54066) by [@Ubax](https://github.com/Ubax))
- Redact credentials and signed query parameters in the redirect URLs of network trace spans, the same as in `url.full`. ([#53688](https://github.com/expo/expo/pull/53688) by [@tsapeta](https://github.com/tsapeta))
- Import `expo-modules-core` APIs from `expo`. These packages declare `expo` but not `expo-modules-core`, so the import resolved only through hoisting and could load a second copy of `expo-modules-core`. ([#53295](https://github.com/expo/expo/pull/53295) by [@maschwenk](https://github.com/maschwenk))
- [iOS] Fixed `AppMetricsActor.isolated` starting tasks in a different order than they were created. ([#53799](https://github.com/expo/expo/pull/53799) by [@tsapeta](https://github.com/tsapeta))
- Add `startSpan`, `withSpan`, and `recordSpan` to record custom trace spans, exported to EAS Observe alongside network request spans. ([#48893](https://github.com/expo/expo/pull/48893) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Fix a crash when a frame duration is zero, negative, infinite or NaN. ([#50849](https://github.com/expo/expo/pull/50849) by [@JoaoPauloCMarra](https://github.com/JoaoPauloCMarra))

## 58.0.14

### Patch Changes

- [Internal] Add an `integration` error source for errors that an integration reports for a library. ([#51720](https://github.com/expo/expo/pull/51720) by [@douglowder](https://github.com/douglowder))

## 58.0.13

### Patch Changes

- [iOS] Skip startup metrics for launches that start in the background (for example a background fetch or a silent push notification), and drop TTR and TTI longer than 3 minutes. Before, their TTR and TTI included the whole time until the user opened the app. ([#51609](https://github.com/expo/expo/pull/51609) by [@tsapeta](https://github.com/tsapeta))

## 58.0.12

### Patch Changes

- [Android] Fix startup metrics recorded after the first save (for example TTI after an update download) never being persisted. ([#51538](https://github.com/expo/expo/pull/51538) by [@Ubax](https://github.com/Ubax))

## 58.0.11

### Patch Changes

- Bump precompiled artifacts due to ABI breakage in expo-modules-jsi@58.0.6. ([#50881](https://github.com/expo/expo/pull/50881) by [@kitten](https://github.com/kitten))

## 58.0.10

### Patch Changes

- [iOS] Remove the legacy `metrics.json` file left behind by the JSON storage that was replaced with SQLite. ([#50752](https://github.com/expo/expo/pull/50752) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Add privacy manifest describing required reason API usage. ([#50734](https://github.com/expo/expo/pull/50734) by [@enavermate](https://github.com/enavermate))

## 58.0.9

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762))
  - expo-updates-interface@58.0.1

## 58.0.8 — 2026-09-28

_This version does not introduce any user-facing changes._

## 58.0.7 — 2026-09-25

_This version does not introduce any user-facing changes._

## 58.0.6 — 2026-09-23

### 🐛 Bug fixes

- [iOS] [Android] Do not record an `updateDownloadTime` metric when `fetchUpdateAsync` completes with an update that was already downloaded and ready on device. ([#XXXXX](https://github.com/expo/expo/pull/XXXXX) by [@douglowder](https://github.com/douglowder)) ([#50471](https://github.com/expo/expo/pull/50471) by [@douglowder](https://github.com/douglowder))

## 58.0.5 — 2026-09-22

_This version does not introduce any user-facing changes._

## 58.0.4 — 2026-09-21

_This version does not introduce any user-facing changes._

## 58.0.3 — 2026-09-16

### 🐛 Bug fixes

- [iOS] [Android] Stop attributing native crash stack frames to unrelated functions, and keep enough detail in the report to symbolicate them off-device. ([#49921](https://github.com/expo/expo/pull/49921) by [@tsapeta](https://github.com/tsapeta))

## 58.0.2 — 2026-09-15

### 💡 Others

- Add an internal `setNetworkTracesConfig` to gate and filter network span recording at capture time. ([#48891](https://github.com/expo/expo/pull/48891) by [@tsapeta](https://github.com/tsapeta))

## 58.0.1 — 2026-09-14

_This version does not introduce any user-facing changes._

## 58.0.0 — 2026-09-10

### 🛠 Breaking changes

- [Android] Remove `SessionManager` insert listeners and `JsMetric.metricId` ([#49547](https://github.com/expo/expo/pull/49547) by [@Ubax](https://github.com/Ubax))
- [iOS] [Android] Rename JavaScript exception log events from `exception` to `js.exception`. ([#49594](https://github.com/expo/expo/pull/49594) by [@Ubax](https://github.com/Ubax))

### 🎉 New features

- [iOS] [Android] Dispatch attributed native crashes as fatal exception logs. ([#49489](https://github.com/expo/expo/pull/49489) by [@Ubax](https://github.com/Ubax))
- Add an optional `displayName` to `logEvent` ([#47289](https://github.com/expo/expo/pull/47289) by [@Ubax](https://github.com/Ubax))
- Capture React render-phase errors via `AppMetricsErrorBoundary`. ([#47341](https://github.com/expo/expo/pull/47341) by [@tsapeta](https://github.com/tsapeta))
- Describe the network a launch ran on: connection cost, request throughput, and a `slowest.*` group replacing `expo.network.requests.slowestDuration` and `slowestHost`. ([#48518](https://github.com/expo/expo/pull/48518) by [@tsapeta](https://github.com/tsapeta))
- Add a generic `spans` table to the metrics database for trace telemetry. ([#48861](https://github.com/expo/expo/pull/48861) by [@tsapeta](https://github.com/tsapeta))
- Persist observed network requests in the metrics database so they can be exported as telemetry. ([#49051](https://github.com/expo/expo/pull/49051) by [@tsapeta](https://github.com/tsapeta))

### 🐛 Bug fixes

- [Android] Fix `NetworkRequestObserver` emitting duplicate events when a response was read and closed on different threads. ([#49609](https://github.com/expo/expo/pull/49609) by [@behenate](https://github.com/behenate), [#49743](https://github.com/expo/expo/pull/49743) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Preserve millisecond precision in log event timestamps. ([#49141](https://github.com/expo/expo/pull/49141) by [@Ubax](https://github.com/Ubax))
- [android] Fix `UnsupportedOperationException` and `NoSuchMethodError` on Android 7.x ([#48577](https://github.com/expo/expo/pull/48577) by [@Ubax](https://github.com/Ubax))
- [iOS] Retry the OTA `AppInfo` patch on updates state changes, so a launch where the module registry is created before `expo-updates` has assigned its startup procedure no longer keeps the embedded build's update attribution for the whole session. ([#48899](https://github.com/expo/expo/pull/48899) by [@spsaucier](https://github.com/spsaucier))
- [iOS] Fix a crash on FirebaseAuth's first token refresh. GTMSessionFetcher branches on the class of `session.delegate`, so our network-observing delegate proxy now answers class and protocol checks for the delegate it wraps. ([#48360](https://github.com/expo/expo/pull/48360) by [@tsapeta](https://github.com/tsapeta))
- [Android] Explicitly enable `buildFeatures.buildConfig`, required by AGP 9. ([#47729](https://github.com/expo/expo/pull/47729) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- [iOS] Add an optional limit when reading pending metric and log rows. ([#49121](https://github.com/expo/expo/pull/49121) by [@Ubax](https://github.com/Ubax))
- [Android] Load only requested metric and log rows when preparing observability payloads. ([#49011](https://github.com/expo/expo/pull/49011) by [@Ubax](https://github.com/Ubax))
- Rename the no-update `downloadComplete` state event to `downloadCompleteUnavailable`. ([#47902](https://github.com/expo/expo/pull/47902) by [@kudo](https://github.com/kudo))
- [iOS] Measure the JS bundle load time against the app startup end marker to stay compatible with upcoming React Native versions. ([#47782](https://github.com/expo/expo/pull/47782) by [@tsapeta](https://github.com/tsapeta))
- Add a `caught` source to the private `reportError` for errors reported from user code. ([#47871](https://github.com/expo/expo/pull/47871) by [@tsapeta](https://github.com/tsapeta))
- Add an internal `setErrorHandlerEnabled` so the installed unhandled-error handler can stop reporting without being uninstalled. ([#48506](https://github.com/expo/expo/pull/48506) by [@tsapeta](https://github.com/tsapeta))
- Add session shared object API ([#46652](https://github.com/expo/expo/pull/46652) by [@Ubax](https://github.com/Ubax))

## 57.0.7 — 2026-07-29

_This version does not introduce any user-facing changes._

## 57.0.6 — 2026-07-22

_This version does not introduce any user-facing changes._

## 57.0.5 — 2026-07-17

_This version does not introduce any user-facing changes._

## 57.0.4 — 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.3 — 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.2 — 2026-07-03

_This version does not introduce any user-facing changes._

## 57.0.1 — 2026-06-27

_This version does not introduce any user-facing changes._

## 57.0.0 — 2026-06-25

### 🎉 New features

- Observe HTTP requests on iOS and Android and expose them to JS via the `NetworkRequestObserver` class and `useNetworkRequestObserver` hook. The TTI metric also carries an `expo.network.requests.*` summary for requests that completed in the launch window. ([#46475](https://github.com/expo/expo/pull/46475) by [@tsapeta](https://github.com/tsapeta))
- Add native-side filtering to `NetworkRequestObserver` by host and method, configurable at construction or at runtime via `setFilter`, so non-matching requests never cross into JS. ([#46775](https://github.com/expo/expo/pull/46775) by [@tsapeta](https://github.com/tsapeta))
- Capture unhandled JavaScript errors on iOS and Android by wrapping React Native's `global.ErrorUtils` handler, recording each as an `exception` log event following OpenTelemetry's exception conventions (`exception.type`/`exception.message`/`exception.stacktrace`). Fatal errors are written to disk synchronously before the process terminates and ingested on the next launch. ([#46923](https://github.com/expo/expo/pull/46923) by [@tsapeta](https://github.com/tsapeta))
- Add android crash reports ([#46869](https://github.com/expo/expo/pull/46869) by [@Ubax](https://github.com/Ubax))
- Record an `expo.memory.warning` log event on iOS when the system delivers a low-memory warning, carrying the memory usage snapshot (`expo.memory.*`) taken at warning time. ([#47108](https://github.com/expo/expo/pull/47108) by [@tsapeta](https://github.com/tsapeta))

### 🐛 Bug fixes

- Fix integer metric and log attributes equal to `0` or `1` serializing as booleans on iOS. ([#47108](https://github.com/expo/expo/pull/47108) by [@tsapeta](https://github.com/tsapeta))
- fix race condition between db inserts ([#46702](https://github.com/expo/expo/pull/46702) by [@Ubax](https://github.com/Ubax))
- [tvOS] Fix path for DB creation. ([#46715](https://github.com/expo/expo/pull/46715) by [@douglowder](https://github.com/douglowder))

### 💡 Others

- Remove the unstable, development-only `triggerCrash` and `simulateCrashReport` APIs. ([#46924](https://github.com/expo/expo/pull/46924) by [@Ubax](https://github.com/Ubax))
- Add private `getForegroundSession` ([#46657](https://github.com/expo/expo/pull/46657) by [@Ubax](https://github.com/Ubax))

## 56.0.19 — 2026-06-15

_This version does not introduce any user-facing changes._

## 56.0.18 — 2026-06-10

### 🐛 Bug fixes

- fix race condition between db inserts ([#46702](https://github.com/expo/expo/pull/46702) by [@Ubax](https://github.com/Ubax))
