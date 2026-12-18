---
'expo-calendar': patch
---

[iOS] Create the shared event store on first use instead of at app launch. On an iPhone 16 Pro, the store and the access check took about 5 ms of launch time.
