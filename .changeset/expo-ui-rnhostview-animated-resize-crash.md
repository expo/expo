---
'@expo/ui': patch
---

[iOS] Report `RNHostView` sizes after SwiftUI's update instead of inside it, which could crash the app when the new size resized a nested `Host`.
