# Expo Modules JSI

## Shipping C++ headers

Only headers in [`include/Public/`](./apple/Sources/ExpoModulesJSI-Cxx/include/Public/) ship in the xcframework’s C++ submodule. Keep internal headers in the parent directory. Consumers can use `__has_include(<ExpoModulesJSI/NativeState.h>)` for a platform fallback.

## Runtime ownership

- `take…` consumes a wrapper or empties a ref without cloning the engine value. Moving a value does not access the runtime. When you no longer need the object, prefer `takeValue()` over `asValue()`.
- `copy()`, `as…`, and `get…` borrow the receiver. When they return an owned wrapper, they clone the engine value. Run those operations on the JavaScript thread.

## Async tests

A bare `JavaScriptRuntime()` has no event loop to drain microtasks. For tests that await promises or call `evalAsync`, follow [the scheduler example](./apple/Tests/JavaScriptPromiseTests.swift). [`TestRuntimeScheduler`](./apple/Tests/Support/TestRuntimeScheduler.swift) drains microtasks after each task.

After `await()`, the test can resume off the JavaScript thread. Carry values across with `.ref()` and call `take()` inside `runtime.execute` before accessing the runtime. In other packages, use `TestAppContext` from `expo-modules-test-core`.

## Local checks

- Follow [Building](./README.md#building) for the host app and xcframework setup.
- Run `pnpm test:integration` from this package. See [Testing](./README.md#testing) for Pods, destinations, and opt-in benchmarks.
- Use `pnpm swift:lint` or `pnpm swift:format` with the [CI version of swift-format](../../.github/workflows/swift-format.yml).
