---
'expo-camera': minor
---

[Android] Support the ultra-wide lens through `selectedLens`, `getAvailableLensesAsync` and `onAvailableLensesChanged`. Android exposes it as a zoom ratio below 1x, which `zoom` cannot reach.
