---
'@expo/ui': patch
---

[Web] Fix `Host` with `matchContents` ignoring its parent's `alignItems`, and `matchContents={{ vertical: true }}` shrinking the width of the `Host`. Each matched axis now fits its content, and the parent controls the alignment, as on iOS and Android.
