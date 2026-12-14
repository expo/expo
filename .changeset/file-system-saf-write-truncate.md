---
"expo-file-system": patch
---

[Android] Fixed writes to an existing `content://` file keeping the end of the old content when the new content is shorter, and `append: true` being ignored for `content://` files outside the Storage Access Framework.
