---
'@expo/require-utils': patch
---

Fix the development server's memory growing by hundreds of megabytes per server render. Server bundle source maps are now passed to Node inline instead of through a temporary file, so Node only parses them when a stack trace needs them. Relative `sources` in those maps now resolve against the bundle's own path instead of the temporary directory.
