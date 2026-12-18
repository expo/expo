---
"expo-updates": minor
"@expo/config-types": minor
"@expo/cli": patch
"@expo/config-plugins": minor
---

`npx expo-updates codesigning:generate` accepts `--algorithm ml-dsa-87` to generate an ML-DSA-87 (FIPS 204) key pair and code signing certificate. The default is still `rsa-v1_5-sha256`. Generating ML-DSA-87 keys needs Node.js 24.7.0 or later.

`npx expo-updates codesigning:configure` now sets `updates.codeSigningMetadata.alg` in the app config from the key in the certificate: `rsa-v1_5-sha256` or `ml-dsa-87`. The `ExpoConfig` type accepts both values.

The `expo-updates` config plugin sets the Android Gradle property `EX_UPDATES_ML_DSA_87_CODE_SIGNING` when `updates.codeSigningMetadata.alg` is `ml-dsa-87`, and removes it otherwise. It warns during prebuild when the algorithm is `ml-dsa-87` and `ios.deploymentTarget` is below 26, because devices on an earlier iOS version start with updates disabled.

`npx expo-updates configuration:syncnative` sets and removes the same Gradle property for projects that don't use prebuild. `npx expo-updates codesigning:configure` rejects an ML-DSA-87 certificate file that apps cannot read, for example one with the whole certificate on one line.

`expo start --private-key-path` now stops with an error that names the cause when `updates.codeSigningMetadata.alg` is not `rsa-v1_5-sha256`. The development server signs manifests with RSA only.

Prebuild and `npx expo-updates configuration:syncnative` now stop with an error when `updates.codeSigningMetadata` is set without `updates.codeSigningCertificate`. Such a project was built without code signing, with no message. Add the certificate, or remove the metadata.

Prebuild and native sync reject empty certificate files, incomplete signing metadata and invalid project key IDs. `codesigning:configure` rejects invalid key IDs before writing the app config.
