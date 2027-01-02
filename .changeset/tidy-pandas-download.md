---
"expo-file-system": patch
---

[Android] Copy downloaded files on the IO dispatcher when no progress is reported, so a slow download no longer blocks other async module calls until it finishes.



