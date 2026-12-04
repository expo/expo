---
'expo-router': patch
---

Fix `usePathname` and `useUnstableGlobalHref` when `router.setParams` sets a single dynamic path parameter to `0` or `NaN` or clears a query parameter or fragment with `undefined`.
