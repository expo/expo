---
'expo-clipboard': patch
---

On iOS, the native module now uses Expo Modules API 2.0. The JavaScript API doesn't change. Errors for invalid arguments have new codes and shorter messages. For example, a call with the wrong number of arguments rejects with `ERR_ARGUMENTS_RANGE_MISMATCH` instead of `ERR_INVALID_ARGS_NUMBER`.
