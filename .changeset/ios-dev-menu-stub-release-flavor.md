---
'expo-dev-menu': patch
---

[iOS] Added a prebuild config. The prebuilt Release XCFramework is an empty stub with the same headers and modules as the Debug XCFramework, so a Release app that links it gets no `expo-dev-menu` code. The dev menu finds its images inside the prebuilt framework.
