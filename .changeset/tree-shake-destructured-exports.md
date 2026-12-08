---
'@expo/metro-config': patch
---

Fix tree shaking dropping destructured exports (`export const { a, b } = obj`) when a module re-exports them with `export * from`.
