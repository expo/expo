---
"expo-updates": minor
---

Verify updates that are signed with ML-DSA-87 (FIPS 204). Set `updates.codeSigningMetadata.alg` to `ml-dsa-87` and embed an ML-DSA-87 code signing certificate. The default, `rsa-v1_5-sha256`, is unchanged.

On Android, ML-DSA-87 needs Bouncy Castle, which is only added to the app when the Gradle property `EX_UPDATES_ML_DSA_87_CODE_SIGNING` is `true`. Apps that don't set it don't get Bouncy Castle.

On iOS, tvOS and macOS, ML-DSA-87 needs version 26 or later. On earlier versions, an app that requires ML-DSA-87 signatures starts with updates disabled: it runs the embedded update, makes no update requests, and `Updates.isEnabled` is `false`.
