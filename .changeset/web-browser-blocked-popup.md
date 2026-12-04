---
'expo-web-browser': patch
---

[Web] Throw `ERR_WEB_BROWSER_BLOCKED` from `openBrowserAsync` when the browser blocks the popup, instead of returning `{ type: 'opened' }`.
