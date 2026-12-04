---
'@expo/metro-config': patch
---

Compile `"use server"` and `"use client"` files natively in Noxcturnal, with the same results as Babel: register only exports that are functions, after the module body runs, and support re-exported, destructured, class, enum, namespace, and default expression exports. Files with both directives, and restricted `server-only` and `client-only` imports, now fail with the same errors as Babel.
