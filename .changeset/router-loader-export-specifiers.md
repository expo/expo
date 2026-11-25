---
'babel-preset-expo': patch
'@expo/metro-config': patch
---

Handle `export { loader }`, `export { getData as loader }`, and `export { loader } from './file'` in Expo Router routes. Keep the exported helpers that a loader uses in loader bundles.
