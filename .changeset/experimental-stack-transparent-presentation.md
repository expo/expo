---
'expo-router': patch
---

Skip setting an opaque container background on `ExperimentalStackView` when nested inside a `formSheet`, `transparentModal`, or `containedTransparentModal` presentation.
