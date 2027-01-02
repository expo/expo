---
"expo": patch
---

`expo/fetch` now rejects a body read that fails in native code with a `FetchError`, as it already does a failed request, instead of an `Error` holding only the platform's message.
