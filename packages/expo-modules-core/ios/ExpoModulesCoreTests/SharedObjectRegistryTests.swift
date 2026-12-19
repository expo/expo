// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import ExpoModulesTestCore
import Foundation
import Testing
import os

@testable import ExpoModulesCore

@Suite("SharedObjectRegistry")
@JavaScriptActor
struct SharedObjectRegistryTests {
  let appContext: AppContext
  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }
  var registry: SharedObjectRegistry { appContext.sharedObjectRegistry }

  init() {
    self.appContext = AppContext.create()
  }

  @Test
  func `attaches an expo NativeState recoverable from the JS object`() throws {
    let nativeObject = TestSharedObject()
    let jsObject = try runtime.createObject()
    registry.add(native: nativeObject, javaScript: jsObject)

    let hasNativeState = jsObject.hasNativeState()
    #expect(hasNativeState)
  }

  @Test
  func `getNativeState recovers the SharedObjectNativeState wrapper`() throws {
    let nativeObject = TestSharedObject()
    let jsObject = try runtime.createObject()
    registry.add(native: nativeObject, javaScript: jsObject)

    let recovered = jsObject.getNativeState(as: SharedObjectNativeState.self)?.native
    #expect(recovered === nativeObject)
  }

  @Test
  func `native state holds the paired JS object per runtime after add`() throws {
    let runtime = try runtime
    let nativeObject = TestSharedObject()
    let jsObject = try runtime.createObject()
    registry.add(native: nativeObject, javaScript: jsObject)

    // The native side carries a back-pointer to its native state, which maps the runtime to its
    // paired JS counterpart. Recovering it for this runtime should resolve.
    let resolved = nativeObject.nativeState?.javaScriptObject(in: runtime) != nil
    #expect(resolved)
  }

  @Test
  func `javaScriptObject(in:) is repeatable, not consumed on first read`() throws {
    let runtime = try runtime
    let nativeObject = TestSharedObject()
    let jsObject = runtime.createObject()
    registry.add(native: nativeObject, javaScript: jsObject)
    let nativeState = try #require(nativeObject.nativeState)

    // Reading the pairing must not consume it: two consecutive lookups for the same runtime should
    // both resolve to the originally paired JS object.
    #expect(nativeState.javaScriptObject(in: runtime)?.asValue().isEqual(to: jsObject.asValue()) == true)
    #expect(nativeState.javaScriptObject(in: runtime)?.asValue().isEqual(to: jsObject.asValue()) == true)
  }

  @Test
  func `native object is paired independently per runtime`() throws {
    let primaryRuntime = try runtime
    let secondaryRuntime = JavaScriptRuntime()

    let nativeObject = TestSharedObject()
    let primaryObject = primaryRuntime.createObject()
    registry.add(native: nativeObject, javaScript: primaryObject)

    // Pair the same native object with a second runtime's JS object, reusing the existing native state.
    let nativeState = try #require(nativeObject.nativeState)
    let secondaryObject = secondaryRuntime.createObject()
    secondaryObject.setNativeState(nativeState)
    nativeState.setJavaScriptObject(secondaryObject, in: secondaryRuntime)

    // Each runtime resolves to its own JS counterpart. Compare within a runtime only (cross-runtime
    // strict-equality is meaningless).
    #expect(nativeState.javaScriptObject(in: primaryRuntime)?.asValue().isEqual(to: primaryObject.asValue()) == true)
    #expect(nativeState.javaScriptObject(in: secondaryRuntime)?.asValue().isEqual(to: secondaryObject.asValue()) == true)
  }

  @Test
  func `deleting a native object makes it unresolvable in every runtime`() throws {
    let primaryRuntime = try runtime
    let secondaryRuntime = JavaScriptRuntime()
    let nativeObject = TestSharedObject()
    let primaryObject = primaryRuntime.createObject()
    let id = registry.add(native: nativeObject, javaScript: primaryObject)
    let nativeState = try #require(nativeObject.nativeState)
    let secondaryObject = secondaryRuntime.createObject()
    secondaryObject.setNativeState(nativeState)
    nativeState.setJavaScriptObject(secondaryObject, in: secondaryRuntime)
    registry.delete(id)
    #expect(throws: SharedObject.NotFoundException.self) {
      _ = try SharedObject.native(from: secondaryObject)
    }
  }

  @Test
  func `the same native state is shared across runtimes, not duplicated`() throws {
    let primaryRuntime = try runtime
    let secondaryRuntime = JavaScriptRuntime()

    let nativeObject = TestSharedObject()
    let primaryObject = primaryRuntime.createObject()
    registry.add(native: nativeObject, javaScript: primaryObject)

    // Attach the existing native state to a second runtime's JS object, reusing the shared C++ pointee.
    let nativeState = try #require(nativeObject.nativeState)
    let secondaryObject = secondaryRuntime.createObject()
    secondaryObject.setNativeState(nativeState)
    nativeState.setJavaScriptObject(secondaryObject, in: secondaryRuntime)

    // Both runtimes' JS objects recover the very same `SharedObjectNativeState` instance — the state is
    // shared, not duplicated per runtime.
    let recoveredFromPrimary = primaryObject.getNativeState(as: SharedObjectNativeState.self)
    let recoveredFromSecondary = secondaryObject.getNativeState(as: SharedObjectNativeState.self)
    #expect(recoveredFromPrimary === nativeState)
    #expect(recoveredFromSecondary === nativeState)
    #expect(recoveredFromPrimary === recoveredFromSecondary)
  }

  @Test
  func `unsetting native state triggers automatic delete`() throws {
    let nativeObject = TestSharedObject()
    let jsObject = try runtime.createObject()
    let id = registry.add(native: nativeObject, javaScript: jsObject)
    #expect(registry.get(id) != nil)

    // Detach drops JSI's shared_ptr; the destructor's releaser calls `registry.delete(id)`.
    jsObject.unsetNativeState()
    try runtime.collectGarbage { registry.get(id) == nil }

    #expect(registry.get(id) == nil)
    #expect(nativeObject.sharedObjectId == 0)
  }

  @Test
  func `re-adding a still-paired native object reuses its id and single registry entry`() throws {
    let nativeObject = TestSharedObject()
    let firstObject = try runtime.createObject()
    let firstId = registry.add(native: nativeObject, javaScript: firstObject)

    // Pair the same, still-alive native object again. Because its JS object still holds its native state,
    // `add` must reuse that state's id rather than mint a new one — otherwise the C++ `NativeState.objectId`
    // (which drives the releaser/`delete`) would disagree with `sharedObjectId`, leaking the first registry entry.
    let secondObject = try runtime.createObject()
    let secondId = withExtendedLifetime(firstObject) {
      registry.add(native: nativeObject, javaScript: secondObject)
    }

    #expect(secondId == firstId)
    #expect(nativeObject.sharedObjectId == firstId)
    #expect(registry.size == 1)
    #expect(registry.get(firstId)?.native === nativeObject)
  }

  @Test
  func `re-adding the same native object after deletion gets a fresh id`() throws {
    let nativeObject = TestSharedObject()
    let firstId = registry.add(native: nativeObject, javaScript: try runtime.createObject())
    registry.delete(firstId)

    let secondId = registry.add(native: nativeObject, javaScript: try runtime.createObject())
    #expect(secondId != firstId)
    #expect(secondId != 0)
    #expect(nativeObject.sharedObjectId == secondId)
  }

  @Test
  func `re-adding a native object after deletion resolves from the new JS object`() throws {
    let nativeObject = TestSharedObject()
    // The first JS object keeps its native state after the deletion, like a frozen object does.
    let firstJSObject = try runtime.createObject()
    registry.delete(registry.add(native: nativeObject, javaScript: firstJSObject))
    let secondJSObject = try runtime.createObject()
    registry.add(native: nativeObject, javaScript: secondJSObject)
    let resolved = try SharedObject.native(from: secondJSObject)
    #expect(resolved === nativeObject)
    #expect(throws: SharedObject.NotFoundException.self) {
      _ = try SharedObject.native(from: firstJSObject)
    }
  }

  @Test
  func `encoding a native object after deletion creates a new JS object`() throws {
    let runtime = try runtime
    let nativeObject = TestSharedObject()
    // The first JS object keeps its native state after the deletion, like a frozen object does.
    let firstJSObject = runtime.createObject()
    registry.delete(registry.add(native: nativeObject, javaScript: firstJSObject))
    let encoded = try TestSharedObject.encode(nativeObject, in: runtime).asObject()
    let isFirstJSObject = encoded.asValue() == firstJSObject.asValue()
    let resolved = try SharedObject.native(from: encoded)
    #expect(isFirstJSObject == false)
    #expect(resolved === nativeObject)
  }

  @Test
  func `encoding a native object whose JS object was collected reuses its live native state`() throws {
    let runtime = try runtime
    let nativeObject = TestSharedObject()
    let firstJSObject = runtime.createObject()
    let id = registry.add(native: nativeObject, javaScript: firstJSObject)
    let nativeState = try #require(nativeObject.nativeState)
    // Keeps the C++ native state alive after its JS object is collected, like a finalizer that has not run yet
    // or a JS object of another runtime.
    let holder = runtime.createObject()
    holder.setNativeState(nativeState)
    _ = consume firstJSObject
    try runtime.collectGarbage { nativeState.javaScriptObject(in: runtime) == nil }
    let secondJSObject = try TestSharedObject.encode(nativeObject, in: runtime).asObject()
    // The second JS object keeps the native object after the holder is collected.
    _ = consume holder
    try runtime.collectGarbage()
    let resolved = try SharedObject.native(from: secondJSObject)
    #expect(secondJSObject.getNativeState(as: SharedObjectNativeState.self) === nativeState)
    #expect(registry.get(id) === nativeState)
    #expect(nativeObject.sharedObjectId == id)
    #expect(resolved === nativeObject)
  }

  @Test
  func `toNativeObject returns nil for an object without native state`() throws {
    let jsObject = try runtime.createObject()
    let result = registry.toNativeObject(jsObject)
    #expect(result == nil)
  }

  @Test
  func `toNativeObject returns the paired native after add`() throws {
    let nativeObject = TestSharedObject()
    let jsObject = try runtime.createObject()
    registry.add(native: nativeObject, javaScript: jsObject)
    let result = registry.toNativeObject(jsObject)
    #expect(result === nativeObject)
  }

  @Test
  func `releaser tolerates a deallocated registry`() throws {
    // Build a throwaway registry, register an object on it, then drop the registry
    // before triggering the releaser. The `[weak self]` capture should make the
    // releaser a no-op rather than crashing on a dangling reference.
    var localRegistry: SharedObjectRegistry? = SharedObjectRegistry(appContext: appContext)
    let nativeObject = TestSharedObject()
    let jsObject = try runtime.createObject()
    localRegistry?.add(native: nativeObject, javaScript: jsObject)

    localRegistry = nil

    // The native state is still attached to `jsObject`. Detaching now would call
    // the releaser whose `[weak self]` is now nil — must not crash.
    jsObject.unsetNativeState()
    try runtime.collectGarbage()
  }

  @Suite("pullNextId", .serialized)
  @JavaScriptActor
  struct PullNextIdTests {
    let appContext: AppContext
    let runtime: ExpoRuntime
    let sharedObjectRegistry: SharedObjectRegistry

    init() throws {
      appContext = AppContext.create()
      runtime = try appContext.runtime
      sharedObjectRegistry = appContext.sharedObjectRegistry
    }

    @Test
    func `returns nextId`() {
      let id = sharedObjectRegistry.nextId
      #expect(sharedObjectRegistry.pullNextId() == id)
    }

    @Test
    func `increments nextId`() {
      let id = sharedObjectRegistry.nextId
      sharedObjectRegistry.pullNextId()
      #expect(sharedObjectRegistry.nextId == id + 1)
    }

    @Test
    func `is not increasing size`() {
      let size = sharedObjectRegistry.size
      sharedObjectRegistry.pullNextId()
      #expect(sharedObjectRegistry.size == size)
    }
  }

  @Suite("add", .serialized)
  @JavaScriptActor
  struct AddTests {
    let appContext: AppContext
    let runtime: ExpoRuntime
    let sharedObjectRegistry: SharedObjectRegistry

    init() throws {
      appContext = AppContext.create()
      runtime = try appContext.runtime
      sharedObjectRegistry = appContext.sharedObjectRegistry
    }

    @Test
    func `adds using nextId`() {
      let nextId = sharedObjectRegistry.nextId
      let id = sharedObjectRegistry.add(native: TestSharedObject(), javaScript: runtime.createObject())
      #expect(nextId == id)
    }

    @Test
    func `is increasing size`() {
      let size = sharedObjectRegistry.size
      sharedObjectRegistry.add(native: TestSharedObject(), javaScript: runtime.createObject())
      #expect(sharedObjectRegistry.size == size + 1)
    }

    @Test
    func `assigns id on native object`() {
      let nativeObject = TestSharedObject()
      let id = sharedObjectRegistry.add(native: nativeObject, javaScript: runtime.createObject())
      #expect(nativeObject.sharedObjectId == id)
    }

    @Test
    func `assigns the app context on native object`() {
      let nativeObject = TestSharedObject()
      sharedObjectRegistry.add(native: nativeObject, javaScript: runtime.createObject())
      #expect(nativeObject.appContext == appContext)
    }

    @Test
    func `assigns id on JS object`() {
      let jsObject = runtime.createObject()
      let id = sharedObjectRegistry.add(native: TestSharedObject(), javaScript: jsObject)
      #expect(jsObject.hasProperty(sharedObjectIdPropertyName) == true)
      #expect(try! jsObject.getProperty(sharedObjectIdPropertyName).asInt() == id)
    }

    @Test
    func `saves objects pair`() {
      let nativeObject = TestSharedObject()
      let jsObject = runtime.createObject()
      let id = sharedObjectRegistry.add(native: nativeObject, javaScript: jsObject)
      let nativeState = sharedObjectRegistry.get(id)
      #expect(nativeState?.native === nativeObject)
      #expect(nativeState?.javaScriptObject(in: runtime)?.asValue().isEqual(to: jsObject.asValue()) == true)
    }

    @Test
    func `tryAdd returns nil for a frozen object without registering`() throws {
      let sizeBefore = sharedObjectRegistry.size
      let nativeObject = TestSharedObject()
      let frozen = try runtime.eval("Object.freeze({})").asObject()
      let id = sharedObjectRegistry.tryAdd(native: nativeObject, javaScript: frozen)
      #expect(id == nil)
      #expect(sharedObjectRegistry.size == sizeBefore)
      #expect(nativeObject.sharedObjectId == 0)
    }

    @Test
    func `tryAdd returns nil for a frozen object without disturbing an existing registration`() throws {
      let nativeObject = TestSharedObject()
      let jsObject = runtime.createObject()
      let originalId = sharedObjectRegistry.add(native: nativeObject, javaScript: jsObject)
      let sizeBefore = sharedObjectRegistry.size
      let frozen = try runtime.eval("Object.freeze({})").asObject()

      let id = sharedObjectRegistry.tryAdd(native: nativeObject, javaScript: frozen)

      #expect(id == nil)
      #expect(sharedObjectRegistry.size == sizeBefore)
      #expect(nativeObject.sharedObjectId == originalId)
      let nativeState = sharedObjectRegistry.get(originalId)
      #expect(nativeState?.native === nativeObject)
      #expect(nativeState?.javaScriptObject(in: runtime)?.asValue().isEqual(to: jsObject.asValue()) == true)
    }

    @Test
    func `gives one native state to a native object that two runtimes add at the same time`() throws {
      let appContext = TestAppContext()
      let runtimes: [JavaScriptRuntime] = [try appContext.runtime, try appContext.addRuntime()]
      var objectsWithTwoNativeStates = 0

      for _ in 0..<500 {
        let nativeObject = TestSharedObject()
        let pairing = ConcurrentPairing()
        for runtime in runtimes {
          runtime.schedule {
            let jsObject = runtime.createObject()
            pairing.waitForBothRuntimes()
            appContext.sharedObjectRegistry.add(native: nativeObject, javaScript: jsObject, in: runtime)
            pairing.record(jsObject.getNativeState(as: SharedObjectNativeState.self))
          }
        }
        for runtime in runtimes {
          try runtime.execute {}
        }
        if !pairing.hasOneNativeState {
          objectsWithTwoNativeStates += 1
        }
      }
      #expect(objectsWithTwoNativeStates == 0)
    }
  }

  @Suite("delete", .serialized)
  @JavaScriptActor
  struct DeleteTests {
    let appContext: AppContext
    let runtime: ExpoRuntime
    let sharedObjectRegistry: SharedObjectRegistry

    init() throws {
      appContext = AppContext.create()
      runtime = try appContext.runtime
      sharedObjectRegistry = appContext.sharedObjectRegistry
    }

    @Test
    func `deletes objects pair`() {
      let id = sharedObjectRegistry.add(native: TestSharedObject(), javaScript: runtime.createObject())
      sharedObjectRegistry.delete(id)
      #expect(sharedObjectRegistry.get(id) == nil)
    }

    @Test
    func `resets id on native object`() async {
      let nativeObject = TestSharedObject()
      let id = sharedObjectRegistry.add(native: nativeObject, javaScript: runtime.createObject())
      sharedObjectRegistry.delete(id)
      // The id is reset asynchronously after delete; poll on the actor until it settles.
      let deadline = Date().addingTimeInterval(1.0)
      while nativeObject.sharedObjectId != 0 && Date() < deadline {
        try? await Task.sleep(nanoseconds: 10_000_000) // 10ms
      }
      #expect(nativeObject.sharedObjectId == 0)
    }
  }

  @Suite("toNativeObject", .serialized)
  @JavaScriptActor
  struct ToNativeObjectTests {
    let appContext: AppContext
    let runtime: ExpoRuntime
    let sharedObjectRegistry: SharedObjectRegistry

    init() throws {
      appContext = AppContext.create()
      runtime = try appContext.runtime
      sharedObjectRegistry = appContext.sharedObjectRegistry
    }

    @Test
    func `returns native object`() {
      let nativeObject = TestSharedObject()
      let jsObject = runtime.createObject()
      sharedObjectRegistry.add(native: nativeObject, javaScript: jsObject)
      #expect(sharedObjectRegistry.toNativeObject(jsObject) === nativeObject)
    }

    @Test
    func `returns nil`() {
      let jsObject = runtime.createObject()
      #expect(sharedObjectRegistry.toNativeObject(jsObject) == nil)
    }
  }

  @Suite("toJavaScriptObject", .serialized)
  @JavaScriptActor
  struct ToJavaScriptObjectTests {
    let appContext: AppContext
    let runtime: ExpoRuntime
    let sharedObjectRegistry: SharedObjectRegistry

    init() throws {
      appContext = AppContext.create()
      runtime = try appContext.runtime
      sharedObjectRegistry = appContext.sharedObjectRegistry
    }

    @Test
    func `returns JS object`() {
      let nativeObject = TestSharedObject()
      let jsObject = runtime.createObject()
      sharedObjectRegistry.add(native: nativeObject, javaScript: jsObject)
//        #expect(sharedObjectRegistry.toJavaScriptObject(nativeObject) == jsObject)
    }

    @Test
    func `returns nil`() {
      let nativeObject = TestSharedObject()
//        #expect(sharedObjectRegistry.toJavaScriptObject(nativeObject) == nil)
    }
  }
}

private final class TestSharedObject: SharedObject {}

/// The native states that two runtimes attach to their JS objects of one native object, when they add it to the
/// registry at the same time.
private final class ConcurrentPairing: Sendable {
  private let state = OSAllocatedUnfairLock(initialState: (arrivedRuntimes: 0, nativeStates: [SharedObjectNativeState?]()))

  /// Waits until the other runtime calls it too, for up to one second, so both runtimes add the object at the same time.
  func waitForBothRuntimes() {
    state.withLock { $0.arrivedRuntimes += 1 }
    let deadline = ContinuousClock.now + .seconds(1)
    while state.withLock({ $0.arrivedRuntimes }) < 2 && ContinuousClock.now < deadline {}
  }

  func record(_ nativeState: SharedObjectNativeState?) {
    state.withLock { $0.nativeStates.append(nativeState) }
  }

  /// Whether both runtimes attached the same native state.
  var hasOneNativeState: Bool {
    return state.withLock { state in
      return state.nativeStates.count == 2 && state.nativeStates[0] != nil && state.nativeStates[0] === state.nativeStates[1]
    }
  }
}
