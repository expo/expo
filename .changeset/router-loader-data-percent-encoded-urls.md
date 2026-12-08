---
'@expo/router-server': patch
'expo-router': patch
---

Fix `useLoaderData()` returning `undefined` during server rendering at URLs with percent-encoded characters, and fix the loader request path on client navigation for params that contain `/`, `?` or `%`.
