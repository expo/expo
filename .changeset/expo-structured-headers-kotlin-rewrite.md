---
'expo-structured-headers': minor
---

[Android] Rewrite `expo-structured-headers` in Kotlin with a unified RFC 8941 API (replaces the Java `Parser`/`Dictionary`/`OuterList` classes with `StructuredHeaders.parse*`/`serialize*` and Kotlin types) and fix decimal serialization/rounding, Base64 line wrapping, and parameter clearing bugs.
