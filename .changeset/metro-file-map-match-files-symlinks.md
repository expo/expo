---
'@expo/metro-file-map': patch
---

`require.context` on a directory above the project root follows symlinks inside the project root, and lists each level correctly from two or more levels up.
