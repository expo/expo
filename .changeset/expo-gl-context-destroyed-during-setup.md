---
"expo-gl": patch
---

Fix two failures when a GL context is destroyed while it is being set up. `GLView` no longer throws a `TypeError` from its `onSurfaceCreate` handler when the surface is destroyed before the context is prepared. A context lookup that runs at the same time as `EXGLContextDestroy` no longer returns a context that was already deleted.
