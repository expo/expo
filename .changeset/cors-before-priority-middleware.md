---
"@expo/cli": patch
---

Run the development server's CORS check before Metro's `server.unstable_priorityMiddleware`, so that the check also covers that middleware.
