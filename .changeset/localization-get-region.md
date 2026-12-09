---
'expo-localization': major
---

Remove `regionCode` from `Locale`. It was the same value for every locale in the list on iOS. Use the new `getRegion()` function or `useRegion()` hook instead.
