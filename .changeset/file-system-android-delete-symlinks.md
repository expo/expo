---
"expo-file-system": patch
---

[Android] `Directory.delete()`, and `copy()` / `move()` when they replace or remove a directory, now delete a symlink without deleting the contents of the link target.
