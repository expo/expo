---
'expo-observe': minor
---

Report long tasks on the JavaScript thread as `js.long_task` warnings. Add the `longTaskThreshold` option to `configure`. A task is reported when it is longer than this threshold. The default is 500 ms. Set `0` or `false` to turn off long task reports.
