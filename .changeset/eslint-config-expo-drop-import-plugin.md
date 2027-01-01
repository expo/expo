---
'eslint-config-expo': patch
---

Remove `eslint-plugin-import` from the Expo ESLint config. Namespace imports of packages built with SWC, such as `expo-notifications`, no longer report missing exports.
