---
'expo-router': patch
---

[web] Wait up to 1000ms for a browser history traversal to land before running the next history command, so a slow traversal (seen in Firefox while a new screen renders) no longer lets the following `replace` overwrite the entry being left.
