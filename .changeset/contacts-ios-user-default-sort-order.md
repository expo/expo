---
'expo-contacts': patch
---

[iOS] Fix `ContactsSortOrder.UserDefault` throwing `ArgumentCastException` in `Contact.getAll` and `Contact.getAllDetails`. The Swift enum raw value was `useDefault` instead of `userDefault`.
