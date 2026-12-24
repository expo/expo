---
'expo-updates': patch
---

Skip unneeded work at launch on iOS. The build data is no longer written to the database again when it is unchanged, and trace, debug and info log entries are no longer encoded when the logger drops them.
