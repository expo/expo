---
'babel-preset-expo': patch
---

Handle `export { loader }`, `export { getData as loader }`, and `export { loader } from './file'` in Expo Router routes. `expo export` now runs these loaders, and client bundles no longer contain their code.
