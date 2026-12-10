---
'expo-widgets': patch
---

[iOS] A push-to-start notification can now set `props` in `attributes` for values that do not change while the Live Activity runs. The activity renders them together with the content-state props, and `getProps()` returns both.
