---
'expo-modules-core': patch
---

Treat backslashes as slashes in http, https, ws, wss and ftp URLs when converting URL arguments, the same as the WHATWG URL standard. Reject such a URL when the slashes right after the scheme include a backslash and are not exactly two characters.
