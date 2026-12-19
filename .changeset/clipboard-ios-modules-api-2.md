---
'expo-clipboard': patch
---

On iOS, the native module now uses Expo Modules API 2.0. The JavaScript API doesn't change. Errors for invalid arguments are different. For example, a call with the wrong number of arguments rejects with `ERR_ARGUMENTS_RANGE_MISMATCH` instead of `ERR_INVALID_ARGS_NUMBER`. An argument of the wrong type can reject with an error that has no `code`, instead of `ERR_ARGUMENT_CAST`.
