---
'expo-sqlite': patch
---

Fix `withExclusiveTransactionAsync` resolving after a rollback when the task throws a falsy value, such as `undefined`.
