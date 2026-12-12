---
'expo': patch
---

[Android] Fix DOM components logging an uncaught `DomWebView.injectJavaScript` rejection on cold start. The props are no longer injected on the first commit, where `initialProps` already delivers them.
