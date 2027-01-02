---
'expo-task-manager': patch
---

[iOS] Fix task events that were lost when a task ran while the app's JavaScript was starting. The event stayed in a queue until the next app start.
