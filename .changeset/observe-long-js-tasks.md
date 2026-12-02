---
'expo-observe': minor
---

Report long tasks on the JavaScript thread as `js.exception` warnings with the `longTask` source. Add the `longTaskThreshold` option to `configure`. A task is reported when it is longer than this threshold. The default is 500 ms.
