---
"expo-updates": minor
---

Verify updates that are signed with ML-DSA-87 (FIPS 204). Set `updates.codeSigningMetadata.alg` to `ml-dsa-87` and embed an ML-DSA-87 code signing certificate. The default, `rsa-v1_5-sha256`, is unchanged.

On Android, ML-DSA-87 needs Bouncy Castle, which is only added to the app when the Gradle property `EX_UPDATES_ML_DSA_87_CODE_SIGNING` is `true`. Apps that don't set it don't get Bouncy Castle. If the signing algorithm is omitted, Android only enables updates when the embedded signing certificate has an RSA public key. Apps without code signing are unaffected.

On iOS, tvOS and macOS, ML-DSA-87 needs version 26 or later. On earlier versions, an app that requires ML-DSA-87 signatures starts with updates disabled: it runs the embedded update, makes no update requests, and `Updates.isEnabled` is `false`.

An app whose code signing configuration cannot be used also starts with updates disabled, and logs the reason. That is the case on Android when `alg` is `ml-dsa-87` and Bouncy Castle is missing, and on both platforms when `ml-dsa-87` is combined with `codeSigningAllowUnsignedManifests` or `codeSigningIncludeManifestResponseCertificateChain`, which are only for RSA development certificates. On iOS, an invalid code signing configuration, such as an unknown `alg`, previously raised an exception at launch.

An app configured with `ml-dsa-87` rejects an update whose `expo-signature` header does not have `alg="ml-dsa-87"`, and an ML-DSA-87 certificate that has a critical extension other than key usage, extended key usage and basic constraints.

With any code signing algorithm, an app rejects a signed directive that has a field other than `type`, `parameters` and `extra`. The signature covers the body of a response part and not its name, so a signed update manifest that also had directive fields could be served as a directive.
