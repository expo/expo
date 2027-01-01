---
"expo-contacts": patch
---

[iOS] Save `birthday` and `nonGregorianBirthday` in `Contact.create()` and `contact.update()`, and fix the `CNPropertyNotFetchedException` crash in `contact.patch()` when it sets them.
