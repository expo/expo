---
'@expo/app-integrity': patch
'expo-background-fetch': patch
'expo-brightness': patch
'expo-cellular': patch
'expo-eas-client': patch
'expo-linking': patch
'expo-maps': patch
'expo-modules-core': patch
'expo-notifications': patch
'expo-router': patch
'expo-store-review': patch
'expo-system-ui': patch
'expo-tracking-transparency': patch
---

[Android] Build module definitions on first use instead of at app launch for modules that implement `LazyModuleDefinition` and have a name in `expo-module.config.json`. These modules use it: `EASClient`, `ExpoAppIntegrity`, `ExpoBackgroundFetch`, `ExpoBadgeModule`, `ExpoBackgroundNotificationTasksModule`, `ExpoBrightness`, `ExpoCellular`, `ExpoLinking`, `ExpoMaps`, `ExpoRouter`, `ExpoStoreReview`, `ExpoSystemUI`, `ExpoTopicSubscriptionModule` and `ExpoTrackingTransparency`.
