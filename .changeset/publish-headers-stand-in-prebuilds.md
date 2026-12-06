---
'@expo/ui': patch
'expo-eas-client': patch
'expo-manifests': patch
'expo-structured-headers': patch
'expo-updates-interface': patch
---

[iOS] Publish the precompiled XCFrameworks, including the headers XCFramework, in the npm package. An app installed from npm and built with Swift Package Manager links them when a module compiles against their headers.
