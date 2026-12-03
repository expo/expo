---
'babel-preset-expo': patch
---

Register the exports of `"use server"` files as React does: register only exports that are functions, after the module body runs, and support re-exported, destructured, class, enum, namespace, and default expression exports. Namespace and type exports are no longer Server Function references, and client references support export names that are not identifiers.
