---
"expo-crypto": patch
---

[iOS] Fix crashes in the AES API: `AESEncryptionKey.import()` with an invalid hex string and `aesEncryptAsync()` with a very large nonce length now throw an error. A nonce length above 1024 bytes is rejected.
