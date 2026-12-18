---
'expo-modules-jsi': patch
---

[iOS] Fix main-thread hangs when the queue that schedules the release of JavaScript values is preempted while it holds React Native's scheduler mutex. The queue now runs at `.userInteractive`, the QoS of the main and JavaScript threads that take the same mutex, instead of `.utility`.
