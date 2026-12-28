---
'@expo/require-utils': patch
---

Include the Node.js worker `threadId` in temporary source map filenames so concurrent worker threads do not overwrite each other's source maps.
