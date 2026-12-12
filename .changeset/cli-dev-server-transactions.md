---
'@expo/cli': minor
---

Add dev server transactions behind `EXPO_UNSTABLE_AGENT_TRANSACTIONS`. A tool on the same device sends a `POST` to `/_expo/transaction/begin` before it changes the project and to `/_expo/transaction/end` after, and Fast Refresh sends one update when the transaction ends.
