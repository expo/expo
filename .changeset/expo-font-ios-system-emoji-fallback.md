---
'expo-font': minor
---

[iOS] Add the `ios.useSystemEmojiFallback` config plugin option. It makes fonts fall back to the same emoji font as the system font. Without it, a custom font falls back to an emoji font with taller line metrics, so a line that contains an emoji is taller than the other lines, or its text moves up if the line height is fixed.
