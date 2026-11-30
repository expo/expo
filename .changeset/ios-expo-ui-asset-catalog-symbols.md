---
'@expo/ui': patch
---

[iOS] `systemImage` on `Button`, `Label`, `Toggle`, `Menu`, `ControlGroup`, `Picker`, `SyncToggle`, `Tab` and `ContentUnavailableView`, and `image` on a community `MenuView` action, now show a custom symbol or image from the app's asset catalog when no SF Symbol has that name. They only looked for SF Symbols, so a custom symbol left the item without an icon. An SF Symbol with the same name still takes precedence.
