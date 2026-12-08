---
'@expo/metro-file-map': patch
---

With the on-demand filesystem, `require.context` through a symlink to a directory outside the watched roots lists its files, including through relative symlinks inside it.
