---
'expo-modules-core': patch
---

[Android] Register native views faster at launch. Views of Expo Modules share one prepared props parser, instead of a parser that each view descriptor prepares.
