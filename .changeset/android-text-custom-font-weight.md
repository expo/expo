---
'@expo/ui': patch
---

[Android] Fix `Text`, nested text spans and `TextInput` always rendering the regular face of a custom font family. `fontWeight`, and `fontStyle` on `Text`, now select the matching face registered through the `expo-font` config plugin.
