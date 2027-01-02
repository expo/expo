---
'expo': patch
---

[iOS] Fixed the first `expo/fetch` requests after the app was suspended failing with "The network connection was lost" or getting no response, because they were sent on connections that iOS had closed.
