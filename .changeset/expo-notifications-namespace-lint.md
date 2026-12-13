---
"expo-notifications": patch
---

Fix `import/namespace` lint errors such as `'IosAuthorizationStatus' not found in imported namespace 'Notifications'` when you import the package with `import * as Notifications from 'expo-notifications'`.
