---
'expo-modules-autolinking': patch
---

[iOS] The generated modules provider finds the classes of debug-only packages, such as `expo-dev-launcher`, by name at runtime instead of importing their Swift modules. A Release build with Swift Package Manager then links when the debug-only packages are empty. If an app links a debug-only pod, such as `expo-dev-menu`, in a Release configuration, the provider now registers it there too. Add `:configurations => ['Debug']` to that `pod` line to keep it out of Release.
