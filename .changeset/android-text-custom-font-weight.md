---
'@expo/ui': patch
---

[Android] Fix `Text`, nested text spans and `TextInput` always rendering the regular face of a custom font family. `fontWeight` now selects the matching face registered through the `expo-font` config plugin.
