---
'expo-keep-awake': patch
---

[Web] Fix a screen wake lock that stays active after `deactivateKeepAwake`. This happened when deactivation ran before the browser granted the lock, for example when `useKeepAwake` runs twice in React Strict Mode, or when the same tag was activated twice.
