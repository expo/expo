---
'expo-secure-store': patch
---

[Android] Return `null` when an item's KeyStore key is corrupted, missing or permanently invalidated, or when the stored entry cannot be parsed. The next write replaces a lost key. Other KeyStore failures throw and leave the stored item intact.
