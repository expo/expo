---
'expo-router': patch
---

Retain JS-popped screens in `ExperimentalStackView` with `activityMode="detached"` until `onDismiss` fires so exit transitions do not render a blank screen.
