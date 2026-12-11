---
"expo-router": patch
---

Redirect protected screens to hrefs within the same navigator without rendering an empty screen first.
Reject `..` and `../` in `redirectTo`. Use a route name from the same navigator instead.
