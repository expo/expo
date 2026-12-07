---
'expo-camera': patch
---

[web] Fix stale closure and listener leak in `useLoadedVideo` so track capabilities (focus, torch, zoom) are applied to the active stream after switching cameras.
