---
'expo-video': patch
---

[iOS] Skip re-adding the player view on safe-area changes when native controls are off. Before, a `VideoView` scrolling under the status bar removed and re-added its player view on every frame.
