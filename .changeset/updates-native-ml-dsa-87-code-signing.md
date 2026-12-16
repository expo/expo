---
"expo-updates": minor
---

Verify updates that are signed with ML-DSA-87 (FIPS 204). Set `updates.codeSigningMetadata.alg` to `ml-dsa-87` and embed an ML-DSA-87 code signing certificate. On Android this works on every supported version. On iOS, tvOS and macOS it needs version 26 or later; earlier versions reject the update and keep running the embedded one. The default, `rsa-v1_5-sha256`, is unchanged.
