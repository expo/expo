---
'expo-video': minor
---

[Android] Add `VideoDataSourceProvider`, the Android counterpart of `VideoAssetTransportProvider`. A native module can return a `VideoDataSourceLoadPlan` with the Media3 `DataSource.Factory` that `expo-video` uses to read a source, for example to serve a custom URI scheme. The built-in cache takes part by priority, as on iOS. `media3-common` and `media3-datasource` are now `api` dependencies.
