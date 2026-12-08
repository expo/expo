---
'expo-router': patch
---

Skip re-renders in `usePathname`, `useSegments`, and `useGlobalSearchParams` when the returned value stays the same.
