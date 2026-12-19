---
"expo-crypto": patch
---

Fix the list of algorithms in the invalid algorithm error message of `digestStringAsync()`.

[web] `digest()` now rejects with `ERR_CRYPTO_UNAVAILABLE` on an insecure origin, the same as `digestStringAsync()`.

[iOS] The native digest functions no longer accept `SHA-224`, which is not part of `CryptoDigestAlgorithm`.
