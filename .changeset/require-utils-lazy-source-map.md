---
'@expo/require-utils': patch
---

Parse the source map of an evaluated module only when a stack trace needs it. This decreases the memory that `expo export` uses for projects with many `loader` routes.
