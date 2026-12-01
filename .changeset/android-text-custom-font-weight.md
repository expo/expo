---
'@expo/ui': patch
---

[Android] Fix `Text`, nested text spans and `TextInput` always rendering the regular face of a custom font family. `Text` and its spans now select the face registered through the `expo-font` config plugin that matches `fontWeight` and `fontStyle`; `TextInput` has no `fontStyle` option, so it selects the face matching `fontWeight` only.
