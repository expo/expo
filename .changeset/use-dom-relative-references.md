---
'babel-preset-expo': patch
'@expo/metro-config': patch
'@expo/cli': patch
---

Use project-relative paths for `use dom` component references in development, production, and transform metadata to avoid Metro cache pollution and corruption.
