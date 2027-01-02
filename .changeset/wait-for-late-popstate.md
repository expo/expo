---
"expo-router": patch
---

Wait longer for a pending web `popstate` before resolving `history.go()`, so a late browser traversal cannot make the next queued history command overwrite the wrong entry.
