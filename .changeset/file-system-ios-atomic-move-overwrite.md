---
'expo-file-system': patch
---

[iOS] Fix `File.move()` with `overwrite: true` deleting the destination before it moves the file. The destination file is now replaced in one step, so it is never missing, even if the app is killed during the move.
