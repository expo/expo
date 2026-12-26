---
'@expo/ui': patch
---

[Android] Lay out the content of a community `BottomSheet` that sizes to its content at the sheet's width instead of the window's. Material 3 caps the sheet at 640 dp, so on a wider window, such as a phone in landscape or a tablet, the content was clipped.
