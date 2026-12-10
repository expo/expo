---
'@expo/router-server': patch
'expo-router': patch
---

Fix `partialRouteTypes` so enabling it generates types for paths that omit individual route groups. The type generator no longer reads the undocumented `partialTypedGroups` option. Use `partialRouteTypes` instead.
