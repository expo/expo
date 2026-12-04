// Copyright 2022-present 650 Industries. All rights reserved.

import PhotosUI
import Testing

@testable import ExpoImagePicker
@testable import ExpoModulesCore

/**
 A plain mutable box, so test closures that run on whatever thread a `Task` happens to resume on
 can record what happened without tripping Swift's capture-of-a-`var` concurrency diagnostics.
 */
private final class Box<Value>: @unchecked Sendable {
  var value: Value
  init(_ value: Value) {
    self.value = value
  }
}

/**
 `didPickMultipleMedia` takes a real `[PHPickerResult]`, but that type has no public initializer,
 so these tests always pass an empty selection. That's fine: the behavior under test here is the
 bookkeeping around *which* fetch a dismissal/cancellation applies to (`pendingMultiSelection`),
 not `MediaHandler`'s item-processing logic (already covered by `MediaHandlerTests`), and an empty
 selection exercises that bookkeeping identically to a real one.
 */
@Suite("ImagePickerModule")
struct ImagePickerModuleTests {
  // `Module.appContext` is held `weak`, so the caller must keep `appContext` alive itself for as
  // long as `module` is in use — hence returning it here too, rather than only `module`.
  private func makeModuleWithPendingSelection() -> (module: ImagePickerModule, appContext: AppContext, dismissCount: Box<Int>) {
    let appContext = AppContext(config: nil)
    let module = ImagePickerModule(appContext: appContext)
    let promise = Promise(appContext: nil, resolver: { _ in }, rejecter: { _ in })
    module.currentPickingContext = PickingContext(
      promise: promise,
      options: ImagePickerOptions(),
      imagePickerHandler: ImagePickerHandler(onMediaPickingResultHandler: module, hideStatusBarWhenPresented: false)
    )
    return (module, appContext, Box(0))
  }

  @Test
  func `reselecting before the first fetch settles reuses the pending promise instead of losing it`() async throws {
    let (module, appContext, dismissCount) = makeModuleWithPendingSelection()
    let dismissPicker: (@escaping () -> Void) -> Void = { completion in
      dismissCount.value += 1
      completion()
    }

    // Two selections in a row, back to back and with no `await` in between, mirror how
    // `ImagePickerHandler` calls this synchronously from the delegate callback: the second call
    // always lands before the first selection's `Task` has had a chance to run.
    _ = module.didPickMultipleMedia(selection: [], dismissPicker: dismissPicker)
    _ = module.didPickMultipleMedia(selection: [], dismissPicker: dismissPicker)

    try await Task.sleep(for: .milliseconds(50))

    // Before the fix, the second call found `currentPickingContext` already cleared by the first,
    // logged "Picking operation context has been lost", and dismissed immediately on its own. That
    // would also show up as a dismiss here, just an extra one: one from the bogus lost-context path
    // and (if the first fetch's `Task` weren't cancelled) a second from the first fetch finishing.
    #expect(dismissCount.value == 1)
    // Keep `appContext` alive until here; `Module.appContext` only holds it weakly.
    _ = appContext
  }

  @Test
  func `the cancel action returned after a reselect still works, rather than being a no-op from a lost context`() async throws {
    let (module, appContext, dismissCount) = makeModuleWithPendingSelection()
    let dismissPicker: (@escaping () -> Void) -> Void = { completion in
      dismissCount.value += 1
      completion()
    }

    _ = module.didPickMultipleMedia(selection: [], dismissPicker: dismissPicker)
    let cancelSecondSelection = module.didPickMultipleMedia(selection: [], dismissPicker: dismissPicker)

    // If the second call had hit the lost-context guard, it would have returned the no-op `{}`
    // closure, and calling it here would do nothing observable.
    cancelSecondSelection()

    try await Task.sleep(for: .milliseconds(50))

    #expect(dismissCount.value == 1)
    // Keep `appContext` alive until here; `Module.appContext` only holds it weakly.
    _ = appContext
  }

  @Test
  func `canceling settles immediately, and the fetch finishing later does not dismiss a second time`() async throws {
    let (module, appContext, dismissCount) = makeModuleWithPendingSelection()
    let dismissPicker: (@escaping () -> Void) -> Void = { completion in
      dismissCount.value += 1
      completion()
    }

    let cancel = module.didPickMultipleMedia(selection: [], dismissPicker: dismissPicker)
    cancel()

    // Give the (now-cancelled) fetch `Task` a chance to run to completion too.
    try await Task.sleep(for: .milliseconds(50))

    #expect(dismissCount.value == 1)
    // Keep `appContext` alive until here; `Module.appContext` only holds it weakly.
    _ = appContext
  }
}
