---
'@expo/ui': patch
---

[Android] Fix universal `TextInput` with `keyboardType="visible-password"` showing the typed password in the keyboard's suggestion strip. The field now uses the Compose `KeyboardType.PasswordVisible` type, as React Native `TextInput` does. The Jetpack Compose `TextField` also accepts `keyboardType: 'passwordVisible'`.
