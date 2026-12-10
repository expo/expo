---
'expo-observe': patch
---

`expo-image` is no longer a built-in JavaScript integration. It registers its integration with `expo-observe-interface`, and `expo-observe` starts it when `Observe.configure` enables `integrations['expo-image']`.
