---
'@expo/config-plugins': patch
---

Fix iOS config plugins that read `UIApplicationSceneManifest` failing during introspection (`expo config --type introspect`) in projects without an `ios` directory.
