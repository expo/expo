---
'expo-router': patch
---

Fix navigation on production web builds to a route whose name starts with the `baseUrl` text. For example, with `baseUrl: "/m"`, navigating to `/menu` no longer lands on `/m/enu`.
