---
'expo-widgets': patch
---

Fix Android widgets keeping the old colors after the system switches between light and dark mode. The layout is now evaluated with both color schemes. When the two renders differ only in colors and text, colors are passed to the launcher as day/night pairs and changed texts are stacked with day/night colors, so the launcher switches them without a new render.
