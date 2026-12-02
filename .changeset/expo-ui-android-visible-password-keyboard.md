---
'@expo/ui': patch
---

[Android] Fix universal `TextInput` with `keyboardType="visible-password"` showing the typed password in the keyboard's suggestion strip. The field now asks the keyboard for a password layout and turns off autocorrect. The text stays visible.
