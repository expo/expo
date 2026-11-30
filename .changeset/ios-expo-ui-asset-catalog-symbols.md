---
'@expo/ui': patch
---

[iOS] `image` on a community `MenuView` action now shows a custom symbol or image from the app's asset catalog when no SF Symbol has that name, like `@react-native-menu/menu`. It only looked for SF Symbols, so a custom symbol left the action without an icon.
