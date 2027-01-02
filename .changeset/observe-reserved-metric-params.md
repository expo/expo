---
"expo-observe": patch
---

Drop `markInteractive` params whose keys start with `expo.`, and log a warning that names them. The SDK reserves the `expo.` namespace, as it already does for `logEvent` attributes.
