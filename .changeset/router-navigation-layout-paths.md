---
'expo-router': patch
---

Fix `useNavigation` lookups for absolute layout paths with a trailing slash and resolve each relative `..` from the caller’s navigator.
