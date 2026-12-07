---
'@expo/cli': patch
---

Replace AppleScript calls when launching and focusing the iOS Simulator and DeviceHub apps with error-resilient `lsappinfo` checks and idempotent `open` calls.
