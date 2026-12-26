---
'expo-sqlite': patch
---

Fix `withTransactionAsync` and `withTransactionSync` rolling back a transaction that another caller has open when `BEGIN` fails.
