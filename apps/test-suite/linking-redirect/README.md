# Test Suite Linking Redirect

Static webpage hosted on EAS Hosting for the browser-redirect specs in [`apps/test-suite/tests/Linking.js`](../tests/Linking.js).

It replaces the defunct `https://backend-xxswjknyfi.now.sh/` page from `expo/examples/with-webbrowser-redirect`. When opened with `?linkingUri=<uri>`, it validates that `<uri>` uses a test app scheme and redirects back to `<uri>message=Redirected%20automatically%20by%20timer`.

## Deploy

From `apps/test-suite/linking-redirect` (logged into an EAS account with access to the `expo` organization):

```sh
eas deploy --export-dir public --prod
```

This publishes [`public/index.html`](./public/index.html) to `https://test-suite-redirect.expo.app`.
