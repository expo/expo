---
"expo-file-system": patch
---

[iOS] Reading from a closed `FileHandle` now throws a "file handle is closed" error instead of saying the file does not exist.
