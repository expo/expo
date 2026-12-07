---
'@expo/cli': patch
---

Fix `expo start --go` not finding the development build scheme when `expo-dev-client` is installed, which made the development build choice on the `/_expo/loading` page return 404.
