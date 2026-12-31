---
'@expo/cli': patch
'expo-updates': patch
---

Avoid running a second Metro pass when generating the embedded `app.manifest` during Android release builds by writing an optional versioned asset metadata JSON sidecar from `expo export:embed` (`--unstable-assets-json-output`) and reusing it in `expo-updates` (`createManifestForBuildAsync` / `ExpoUpdatesPlugin`), while keeping the Metro fallback when no sidecar is present.
