---
'expo-sqlite': patch
---

[Web] Fix databases that are opened or imported at the same time sharing one connection, which sent reads and writes to the wrong database.
