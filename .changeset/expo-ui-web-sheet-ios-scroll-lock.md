---
"@expo/ui": patch
---

[Web] Fix the `BottomSheet` page jump on iOS Safari when the keyboard opens for a field inside the sheet. The sheet now locks page scroll with `overflow: hidden` only, not `position: fixed`.
