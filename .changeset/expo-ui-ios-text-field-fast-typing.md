---
'@expo/ui': patch
---

[iOS] Fix `TextField` and `SecureField` leaving the last characters out of `onTextChange` when they are typed quickly. The fields now report an edit from the text binding itself instead of from a flag that `onChange` reset once per frame, so two edits in one frame no longer lose the second one.
