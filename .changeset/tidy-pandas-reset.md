---
"@expo/cli": patch
---

Fix the dev server crashing with an unhandled `ECONNRESET` when a refused WebSocket client resets the connection.
