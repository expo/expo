---
'expo-server': patch
---

Await response header update callbacks internally in `createRequestScope` so development worker callbacks can update headers asynchronously, and destroy incomplete incoming request streams when the client socket closes after an early response.
