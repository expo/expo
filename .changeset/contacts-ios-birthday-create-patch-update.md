---
'expo-contacts': patch
---

[iOS] Save `birthday` and `nonGregorianBirthday` in `Contact.create()` and `contact.update()`, and fix a crash when `contact.patch()` sets or clears them. `contact.update()` now clears both when they are omitted, like other fields.
