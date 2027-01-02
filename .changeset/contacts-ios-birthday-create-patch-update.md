---
'expo-contacts': patch
---

[iOS] Save `birthday` and `nonGregorianBirthday` in `Contact.create()`, `Contact.presentCreateForm()`, and `contact.update()`. Fix a crash when `contact.patch()` sets or clears them. `contact.update()` now clears a birthday you leave out, as it does for other fields except `note`.
