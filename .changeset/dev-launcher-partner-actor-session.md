---
'expo-dev-launcher': patch
---

Read the signed-in account from `meActor`, so a Partner API user stays signed in. `meUserActor` is null for a Partner API user. On iOS, a network or server error no longer signs the user out.
