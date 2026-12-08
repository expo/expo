---
'@expo/cli': patch
---

Fix the dev server returning HTTP 500 for a same-origin request with `Origin: null`, such as a form submitted from a page with `Referrer-Policy: no-referrer`. Requests with an unparsable `Origin` are rejected as unauthorized instead of crashing the middleware.
