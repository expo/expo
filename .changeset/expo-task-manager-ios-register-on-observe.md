---
'expo-task-manager': patch
---

[iOS] Fix tasks that receive no events in Expo Go. The task manager now registers with the task service when JavaScript starts to listen for task events. Before, a replaced app instance could register after the running app and receive its events.
