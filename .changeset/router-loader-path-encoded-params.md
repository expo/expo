---
'expo-router': patch
---

`useLoaderData()` now requests the correct loader path on client navigation when a route param contains `/`, `?` or `%`.
