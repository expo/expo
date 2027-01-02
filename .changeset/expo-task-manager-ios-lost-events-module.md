---
'expo-task-manager': patch
---

[iOS] Fix a data race in the queue of task events that come before JavaScript listens for them. An event that came while the queue was sent to JavaScript could be lost.
