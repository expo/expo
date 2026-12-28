---
'@expo/cli': patch
---

Fix `expo start` running out of memory as web server code is requested and edited, and fix requests failing when a file is saved while they run. Pages, loaders, API routes, and middleware now run in a worker thread that is replaced when their code changes.

Module state now persists between requests, as it does in production. State on `globalThis` resets when server code changes or an `.env` file reloads. Node.js worker limits apply: `process.chdir()` and process signal handlers are unavailable, and native add-ons must support multiple threads.
