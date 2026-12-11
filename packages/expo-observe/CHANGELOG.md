# Changelog

## 58.1.2

### Patch Changes

- Add an `attributes` option to `Observe.reportError`. ([#55310](https://github.com/expo/expo/pull/55310) by [@jakub-agent](https://github.com/jakub-agent))
- Updated dependencies. ([#55310](https://github.com/expo/expo/pull/55310), [#55379](https://github.com/expo/expo/pull/55379))
  - expo-app-metrics@58.1.2

## 58.1.1

### Patch Changes

- Preserve Expo Router navigation blocking time when a navigator reconciles its route names. ([#55142](https://github.com/expo/expo/pull/55142) by [@Ubax](https://github.com/Ubax))
- Updated dependencies. ([#53256](https://github.com/expo/expo/pull/53256))
  - expo-app-metrics@58.1.1

## 58.1.0

### Minor Changes

- Keep Observe inactive when the config plugin sets the `consent` option to `'not-granted'`. Observe then sends no data. ([#53709](https://github.com/expo/expo/pull/53709) by [@Ubax](https://github.com/Ubax))
- Add a config plugin with a `consent` option. Prebuild writes the consent value to `AndroidManifest.xml` and `Info.plist`. ([#53878](https://github.com/expo/expo/pull/53878) by [@Ubax](https://github.com/Ubax))
- Add `Observe.reportFeedback` to send user feedback. ([#53261](https://github.com/expo/expo/pull/53261) by [@Ubax](https://github.com/Ubax))
- Add `Observe.setConsent` to change the consent value at runtime. A grant starts collection, and a revoke stops collection and deletes the Observe data stored on the device. ([#53710](https://github.com/expo/expo/pull/53710) by [@Ubax](https://github.com/Ubax))

### Patch Changes

- Add experimental navigation total blocking time (`tbt`) metric, enabled with `experimental_totalBlockingTime`. ([#51505](https://github.com/expo/expo/pull/51505) by [@Ubax](https://github.com/Ubax))
- Warn in development on iOS when the app privacy manifest has no user content entry for `Observe.reportFeedback`. ([#53284](https://github.com/expo/expo/pull/53284) by [@Ubax](https://github.com/Ubax))
- Add `ignoredMetrics` and `ignoredEvents` configure options to skip selected metrics and events during dispatch. ([#52524](https://github.com/expo/expo/pull/52524) by [@Ubax](https://github.com/Ubax))
- Send at most 128 attributes for each log event, and keep the `expo.*` attributes first, so the server does not drop them. ([#53615](https://github.com/expo/expo/pull/53615) by [@Ubax](https://github.com/Ubax))
- Updated dependencies. ([#51003](https://github.com/expo/expo/pull/51003), [#53973](https://github.com/expo/expo/pull/53973), [#54066](https://github.com/expo/expo/pull/54066), [#53709](https://github.com/expo/expo/pull/53709), [#53710](https://github.com/expo/expo/pull/53710), [#53688](https://github.com/expo/expo/pull/53688), [#53261](https://github.com/expo/expo/pull/53261))
  - expo-app-metrics@58.1.0

## 58.0.19

### Patch Changes

- [Android] Send events as compact JSON instead of pretty-printed JSON, and write request bodies to logcat only in debug builds. ([#53170](https://github.com/expo/expo/pull/53170) by [@tsapeta](https://github.com/tsapeta))
- Export the `Span`, `SpanStatus`, `StartSpanOptions`, `SpanEventOptions`, `SpanEndOptions`, and `RecordSpanOptions` types, so apps can type the spans they pass as `parent` without importing `expo-app-metrics`. ([#52893](https://github.com/expo/expo/pull/52893) by [@tsapeta](https://github.com/tsapeta))

## 58.0.18

### Patch Changes

- Add `startSpan`, `withSpan`, and `recordSpan` to record custom trace spans, exported to EAS Observe alongside network request spans. ([#48893](https://github.com/expo/expo/pull/48893) by [@tsapeta](https://github.com/tsapeta))
- Add the `errorSampleRate` config option. It sets the fraction of installations that dispatch errors and crash reports separately from `sampleRate`. ([#51930](https://github.com/expo/expo/pull/51930) by [@Ubax](https://github.com/Ubax))
- Add the `expo.in_sample_rate` attribute to logs. ([#52313](https://github.com/expo/expo/pull/52313) by [@Ubax](https://github.com/Ubax))
- Updated dependencies. ([#51930](https://github.com/expo/expo/pull/51930), [#48893](https://github.com/expo/expo/pull/48893), [#50849](https://github.com/expo/expo/pull/50849))
  - expo-app-metrics@58.0.15

## 58.0.17

### Patch Changes

- [Android] Fix minified release builds not sending data, because R8 removed the WorkManager input merger constructor. ([#52456](https://github.com/expo/expo/pull/52456) by [@Ubax](https://github.com/Ubax))
- [Android] Upgrade WorkManager to 2.10.5 so minified release builds retain the input merger constructor without package-local keep rules. ([#52507](https://github.com/expo/expo/pull/52507) by [@Ubax](https://github.com/Ubax))

## 58.0.16

### Patch Changes

- Add a `react-native-reanimated` integration that reports Reanimated errors, and optionally warnings, to EAS Observe. ([#50576](https://github.com/expo/expo/pull/50576) by [@douglowder](https://github.com/douglowder))
- Updated dependencies. ([#51720](https://github.com/expo/expo/pull/51720))
  - expo-app-metrics@58.0.14

## 58.0.15

### Patch Changes

- Updated dependencies. ([#51609](https://github.com/expo/expo/pull/51609))
  - expo-app-metrics@58.0.13

## 58.0.14

### Patch Changes

- Adjust router integration to use `unstable_PerformanceObserver` instead of `unstable_navigationEvents` ([#51068](https://github.com/expo/expo/pull/51068) by [@Ubax](https://github.com/Ubax))
- Measure Expo Router navigation TTR and TTI from when the navigation action is queued. ([#51485](https://github.com/expo/expo/pull/51485) by [@Ubax](https://github.com/Ubax))
- Updated dependencies. ([#51538](https://github.com/expo/expo/pull/51538))
  - expo-app-metrics@58.0.12

## 58.0.13

### Patch Changes

- Bump precompiled artifacts due to ABI breakage in expo-modules-jsi@58.0.6. ([#50881](https://github.com/expo/expo/pull/50881) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50881](https://github.com/expo/expo/pull/50881))
  - expo-app-metrics@58.0.11

## 58.0.12

### Patch Changes

- [iOS] Remove legacy `UserDefaults` keys that are no longer read. ([#50752](https://github.com/expo/expo/pull/50752) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Add privacy manifest describing required reason API usage and the collected data types. ([#50734](https://github.com/expo/expo/pull/50734) by [@enavermate](https://github.com/enavermate))
- Updated dependencies. ([#50752](https://github.com/expo/expo/pull/50752), [#50734](https://github.com/expo/expo/pull/50734))
  - expo-app-metrics@58.0.10
  - expo-eas-client@58.0.2

## 58.0.11

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762))
  - expo-app-metrics@58.0.9
  - expo-eas-client@58.0.1

## 58.0.10 — 2026-09-28

_This version does not introduce any user-facing changes._

## 58.0.9 — 2026-09-25

_This version does not introduce any user-facing changes._

## 58.0.8 — 2026-09-23

_This version does not introduce any user-facing changes._

## 58.0.7 — 2026-09-22

_This version does not introduce any user-facing changes._

## 58.0.6 — 2026-09-21

_This version does not introduce any user-facing changes._

## 58.0.5 — 2026-09-16

_This version does not introduce any user-facing changes._

## 58.0.4 — 2026-09-15

### 🎉 New features

- Add a `networkTraces` option to `configure` to record network requests as trace spans, with an optional capture filter. Recording is opt-in, so it never adds to your event usage unless you turn it on. ([#48891](https://github.com/expo/expo/pull/48891) by [@tsapeta](https://github.com/tsapeta))

## 58.0.3 — 2026-09-14

_This version does not introduce any user-facing changes._

## 58.0.2 — 2026-09-14

_This version does not introduce any user-facing changes._

## 58.0.1 — 2026-09-14

_This version does not introduce any user-facing changes._

## 58.0.0 — 2026-09-10

### 🎉 New features

- Add `Observe.registerIntegration` to register an integration ([#48245](https://github.com/expo/expo/pull/48245), [#48268](https://github.com/expo/expo/pull/48268) by [@Ubax](https://github.com/Ubax))
- Expose `ObserveErrorBoundary`, a React error boundary that records render-phase errors. ([#47341](https://github.com/expo/expo/pull/47341) by [@tsapeta](https://github.com/tsapeta))
- Add `reportError` to report caught, non-fatal errors from your own `try`/`catch` blocks. ([#47871](https://github.com/expo/expo/pull/47871) by [@tsapeta](https://github.com/tsapeta))
- Add an `errorHandlingEnabled` option to `configure` to opt out of recording unhandled JavaScript errors. ([#48506](https://github.com/expo/expo/pull/48506) by [@tsapeta](https://github.com/tsapeta))
- Add `Observe.clientId`, the EAS client id recorded on every event, so apps can correlate Observe data with other services. ([#49599](https://github.com/expo/expo/pull/49599) by [@kadikraman](https://github.com/kadikraman))
- Export network requests as OTLP traces. ([#48883](https://github.com/expo/expo/pull/48883) by [@tsapeta](https://github.com/tsapeta))

### 🐛 Bug fixes

- Fix OTel date conversion ([#48161](https://github.com/expo/expo/pull/48161) by [@Ubax](https://github.com/Ubax))
- [iOS] Stop overlapping dispatches from sending the same pending rows twice. `dispatchEvents()` now waits for a dispatch already in progress instead of overlapping with it. ([#48883](https://github.com/expo/expo/pull/48883) by [@tsapeta](https://github.com/tsapeta))
- [Android] Explicitly enable `buildFeatures.buildConfig`, required by AGP 9. ([#47729](https://github.com/expo/expo/pull/47729) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- [Android] Replace pending telemetry queues with persisted row-id cursors. ([#49547](https://github.com/expo/expo/pull/49547) by [@Ubax](https://github.com/Ubax))
- [iOS] Dispatch pending metrics and logs in chunks of 200 and retry HTTP 413 responses with smaller batches. ([#49121](https://github.com/expo/expo/pull/49121) by [@Ubax](https://github.com/Ubax))
- [Android] Retry a dispatch that gets HTTP 413 ([#49016](https://github.com/expo/expo/pull/49016) by [@Ubax](https://github.com/Ubax))
- [Android] Dispatch pending metrics and logs in bounded, oldest-first chunks without replacing active background work. ([#49012](https://github.com/expo/expo/pull/49012) by [@Ubax](https://github.com/Ubax))
- Mark the `AppMetrics` export as deprecated in favor of `Observe`. ([#48901](https://github.com/expo/expo/pull/48901) by [@kadikraman](https://github.com/kadikraman))

## 57.0.9 — 2026-07-29

_This version does not introduce any user-facing changes._

## 57.0.8 — 2026-07-22

_This version does not introduce any user-facing changes._

## 57.0.7 — 2026-07-17

_This version does not introduce any user-facing changes._

## 57.0.6 — 2026-07-15

_This version does not introduce any user-facing changes._

## 57.0.5 — 2026-07-15

### 🎉 New features

- Expose configure event ([#47388](https://github.com/expo/expo/pull/47388) by [@Ubax](https://github.com/Ubax))
- Add `filteredParams` configuration option to navigation integrations ([#47488](https://github.com/expo/expo/pull/47488) by [@Ubax](https://github.com/Ubax))

### 🐛 Bug fixes

- Fix non-serializable route params issue ([#47497](https://github.com/expo/expo/pull/47497) by [@Ubax](https://github.com/Ubax))
- [Android] Fix `logEvent` not being forwarded to the AppMetrics module through the native module proxy. ([@Ubax](https://github.com/Ubax)) ([#47766](https://github.com/expo/expo/pull/47766) by [@Ubax](https://github.com/Ubax))
- [iOS] Adjust dispatch code to comply with OTLP retry spec. ([#47159](https://github.com/expo/expo/pull/47159) by [@douglowder](https://github.com/douglowder))
- [Android] Adjust dispatch code to comply with OTLP retry spec. ([@douglowder](https://github.com/douglowder)) ([#47160](https://github.com/expo/expo/pull/47160) by [@douglowder](https://github.com/douglowder))

## 57.0.4 — 2026-07-07

_This version does not introduce any user-facing changes._

## 57.0.3 — 2026-07-03

_This version does not introduce any user-facing changes._

## 57.0.2 — 2026-06-30

_This version does not introduce any user-facing changes._

## 57.0.1 — 2026-06-27

_This version does not introduce any user-facing changes._

## 57.0.0 — 2026-06-25

### 🎉 New features

- Add ObserveInteractiveMarker component ([#46909](https://github.com/expo/expo/pull/46909) by [@Ubax](https://github.com/Ubax))

### 💡 Others

- Remove the legacy non-OpenTelemetry dispatch path; metrics and logs are now always sent in the OTLP wire format. ([#47030](https://github.com/expo/expo/pull/47030) by [@tsapeta](https://github.com/tsapeta))

## 56.0.21 — 2026-06-15

_This version does not introduce any user-facing changes._

## 56.0.20 — 2026-06-10

_This version does not introduce any user-facing changes._
