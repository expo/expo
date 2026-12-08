---
'expo-router': patch
---

Fix the `ref` type of `TabTriggerSlotProps`, so a custom tab button can spread its props onto `Pressable` without a type error.
