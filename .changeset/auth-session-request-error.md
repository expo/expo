---
"expo-auth-session": patch
---

Throw a descriptive `RequestError` instead of an opaque `SyntaxError` when `requestAsync` receives a non-2xx response with an empty or non-JSON body. JSON error bodies are still returned to the caller, so OAuth protocol error handling keeps working.
