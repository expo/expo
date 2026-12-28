---
'expo-updates': patch
---

Fix relaunch failure leaving the state machine in `restarting` on iOS and Android, and fix Android relaunch procedures stalling the serial queue when `ReactHost` is unavailable or resuming a finishing/destroyed activity.
