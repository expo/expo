---
'expo-router': patch
---

Fix `useRouter().canGoBack()` and `useRouter().canDismiss()` to read history from their own router root.
