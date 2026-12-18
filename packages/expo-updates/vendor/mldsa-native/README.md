# mldsa-native

Unmodified portable sources from [mldsa-native v2.1.0](https://github.com/pq-code-package/mldsa-native/tree/v2.1.0), used under the [MIT license](LICENSE).

To refresh, verify the [release archive](https://codeload.github.com/pq-code-package/mldsa-native/tar.gz/refs/tags/v2.1.0)
(SHA-256 `6983c47f9df878dc327d09bf512ccbf092b8077f8dcde8c7c4c43935f5220a5f`).
Copy `LICENSE` and the immediate `.c`, `.h` and `.inc` files in `mldsa/`, `mldsa/src/`
and `mldsa/src/fips202/`, preserving paths. Do not include the native backends.

[EXUpdatesMLDSA87.m](../../ios/EXUpdatesObjC/EXUpdatesMLDSA87.m) compiles the single
translation unit for ML-DSA-87 verification only. Run the code signing tests with
`"expo.updates.useMLDSA87": "true"` in the app's Podfile.properties.json on simulators
below and above version 26 after each upgrade. Repeat without the property to check
the missing-verifier path.
