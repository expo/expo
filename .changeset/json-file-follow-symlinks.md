---
'@expo/json-file': patch
---

Write JSON through a symlink and keep the file mode, so `expo install` no longer replaces a shared `app.json` with a regular file or resets it to mode 644.
