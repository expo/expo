---
'expo-web-browser': patch
---

[Web] Fix `openAuthSessionAsync` so that it resolves with `{ type: 'dismiss' }` when `dismissAuthSession` closes the popup, instead of never settling. A second call while an auth session is in progress now rejects with `ERR_WEB_BROWSER_ALREADY_OPEN`, as on iOS, instead of taking the result of the first session.
