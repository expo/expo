---
'expo': patch
---

[iOS] Start `expo/fetch` requests on a new `URLSession` after the session was idle for 20 seconds, so a `POST` no longer waits about 10 seconds and fails with "The network connection was lost" on an idle connection that a NAT or load balancer dropped silently.
