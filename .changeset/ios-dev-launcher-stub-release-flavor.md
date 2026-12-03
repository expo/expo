---
'expo-dev-launcher': patch
---

[iOS] Added a prebuild config. The prebuilt Release XCFramework is an empty stub with the same headers and modules as the Debug XCFramework, so a Release app that links it gets no `expo-dev-launcher` code. The prebuilt Debug XCFramework does not include the network inspector yet. The dev launcher finds its images inside the prebuilt framework. The package no longer depends on `ReactAppDependencyProvider`. The dev launcher reads and clears the React host through its typed property, also in the prebuilt framework.
