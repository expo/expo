---
'expo-secure-store': patch
---

[Android] Return `null` instead of throwing when the KeyStore key of an item is corrupted or does not exist, or when the stored entry cannot be parsed. The next write replaces the KeyStore key, like after the key is permanently invalidated.
