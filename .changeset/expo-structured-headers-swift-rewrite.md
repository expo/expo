---
'expo-structured-headers': minor
'expo-updates': patch
---

[iOS] Rewrite `EXStructuredHeaders` in Swift as `ExpoStructuredHeaders` with full RFC 8941 parsing and serialization support (replaces the `EXStructuredHeaders` pod/module and Objective-C `EXStructuredHeadersParser` API). In `expo-updates`, `ResponseHeaderData` now drops token values and `SignatureHeaderInfo` rejects token `sig` values, matching Android.
