---
'expo-location': patch
---

[web] Fix `watchPositionAsync` dropping positions when other code on the page also watches the location, and stop `remove()` from clearing watches that `expo-location` did not start.
