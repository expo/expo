---
'expo-router': patch
---

Fix a nested navigator focusing a route that its own `Protected` guard blocks after a guard in the parent layout opens.
