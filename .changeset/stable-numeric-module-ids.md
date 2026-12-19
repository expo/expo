---
'@expo/metro-config': patch
'@expo/cli': patch
'@expo/router-server': patch
---

Module IDs in apps that use React Server Components, server functions or `EXPO_USE_METRO_REQUIRE` are now numbers hashed from each module's path, instead of path strings.
