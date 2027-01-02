---
'@expo/cli': patch
---

Normalize IPv4-mapped IPv6 and `::1` local socket addresses in `/_expo/debugger` so debugger URLs are accepted by `@react-native/dev-middleware`.
