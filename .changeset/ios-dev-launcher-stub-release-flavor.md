---
'expo-dev-launcher': patch
---

[iOS] The prebuilt Release XCFramework is now an empty stub. It has the same headers and modules as the Debug XCFramework. A Release app that links it gets no `expo-dev-launcher` code. The dev launcher also finds its images inside the prebuilt framework. The package no longer depends on `ReactAppDependencyProvider`. The dev launcher reads and clears the React host through its typed property, also in the prebuilt framework.
