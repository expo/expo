---
'expo-notifications': patch
---

[iOS] Accept `null` in `setRegistrationInfoAsync` so `setAutoServerRegistrationEnabledAsync(false)` resolves and clears stored registration info.

[Android] Reject `setAutoServerRegistrationEnabledAsync(false)` when the stored registration info cannot be deleted.
