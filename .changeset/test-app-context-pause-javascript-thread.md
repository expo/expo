---
'expo-modules-test-core': patch
---

[iOS] Add `TestAppContext.pauseJavaScriptThread()` and `resumeJavaScriptThread()`. While the JavaScript thread is paused, the work that is scheduled on it stays in the queue, like on a JavaScript thread that is busy with other work.
