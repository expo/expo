# expo-modules-test-core

## 59.0.0

### Major Changes

- SDK 59 branch cut. ([#55229](https://github.com/expo/expo/pull/55229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### Patch Changes

- Remove the unused glob dependency and move @types/node to devDependencies. ([#52761](https://github.com/expo/expo/pull/52761) by [@kitten](https://github.com/kitten))
- [iOS] Fix app contexts that own their runtime, such as the ones in unit tests, never being deallocated. ([#53094](https://github.com/expo/expo/pull/53094) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Schedule work on the JavaScript thread without Objective-C blocks, which makes scheduled events and calls faster. A host that creates its own runtime passes the new task dispatch function to `AppContext.setRuntime(_:scheduler:dispatchTask:)` or `JavaScriptRuntime.init(unsafePointer:scheduler:dispatchTask:)`, which replace the variants with a `dispatch` argument. ([#54466](https://github.com/expo/expo/pull/54466) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Link the C++ standard library into iOS unit test bundles that depend on `ExpoModulesTestCore`. ([#53394](https://github.com/expo/expo/pull/53394) by [@chrfalch](https://github.com/chrfalch))
- [iOS] Add `TestAppContext.addRuntime()`, which creates another runtime with a JavaScript thread of its own and attaches it to the app context. ([#53491](https://github.com/expo/expo/pull/53491) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Add `TestAppContext.pauseJavaScriptThread()` and `resumeJavaScriptThread()`. While the JavaScript thread is paused, the work that is scheduled on it stays in the queue, like on a JavaScript thread that is busy with other work. ([#54479](https://github.com/expo/expo/pull/54479) by [@tsapeta](https://github.com/tsapeta))
- [iOS] Drain the microtask queue after each task on the JavaScript thread of `TestAppContext`, like React Native does. Promise callbacks now run after the synchronous code, and long `await` loops no longer overflow the native stack. ([#52254](https://github.com/expo/expo/pull/52254) by [@tsapeta](https://github.com/tsapeta))
- Updated dependencies. ([#55229](https://github.com/expo/expo/pull/55229))
  - expo-type-information@0.3.0

## 58.0.4

### Patch Changes

- [iOS] Fix native tests that use `TestAppContext` crashing intermittently with "closure argument was escaped in withoutActuallyEscaping block". `TestJavaScriptThread.runAndWait` now drops its reference to the operation before it wakes the caller. ([#51223](https://github.com/expo/expo/pull/51223) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 58.0.3

### Patch Changes

- Add `TestAppContext`, an `AppContext` for native tests whose runtime has its own JavaScript thread. Use it in place of `AppContext.create()` in tests that call async functions. ([#51015](https://github.com/expo/expo/pull/51015) by [@tsapeta](https://github.com/tsapeta))

## 58.0.2

### Patch Changes

- Force-bump all packages, due to migration to changesets. ([#50762](https://github.com/expo/expo/pull/50762) by [@kitten](https://github.com/kitten))
- Updated dependencies. ([#50762](https://github.com/expo/expo/pull/50762))
  - expo-type-information@0.2.1
