---
"expo-updates": minor
"@expo/config-types": minor
---

`npx expo-updates codesigning:generate` accepts `--algorithm ml-dsa-87` to generate an ML-DSA-87 (FIPS 204) key pair and code signing certificate. The default is still `rsa-v1_5-sha256`. Generating ML-DSA-87 keys needs Node.js 24.7.0 or later.

`npx expo-updates codesigning:configure` now sets `updates.codeSigningMetadata.alg` in the app config from the key in the certificate: `rsa-v1_5-sha256` or `ml-dsa-87`. The `ExpoConfig` type accepts both values.
