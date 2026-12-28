// Copyright 2022-present 650 Industries. All rights reserved.

import ExpoModulesJSI

/**
 Type of the IDs of shared objects.
 */
public typealias SharedObjectId = Int

/**
 Property name of the JS object where the shared object ID is stored.
 */
let sharedObjectIdPropertyName = "__expo_shared_object_id__"

/**
 The registry of shared objects.
 */
public final class SharedObjectRegistry: Sendable {
  /**
   Weak reference to the app context for the registry.
   */
  private weak let appContext: AppContext?

  // `@unchecked` because `SharedObjectNativeState` isn't `Sendable` (its JSI base class isn't), yet a
  // value escapes `withLock` whenever `get`/the lookups return it. Access is always serialized through
  // `state`'s `Mutex`. `delete(_:)` can run on the thread that destroys a C++ native state, such as a
  // garbage collector thread, so it and `add` change the native object's ID and native state only under
  // the lock.
  internal struct State: @unchecked Sendable {
    /**
     Maps each shared object id to the native object's `SharedObjectNativeState`, which carries the
     native object and its per-runtime JS counterparts. The state is held strongly so an id stays
     resolvable via `get(_:)` until an explicit `delete(_:)`, independent of JS garbage collection.
     */
    var pairs = [SharedObjectId: SharedObjectNativeState]()

    /**
     The native states that were released while another runtime pairs a JS object with them. That JS object can hold
     the C++ state, with values of the main runtime in it, after the main runtime is destroyed. `clear()` releases
     those values. An entry is removed when its C++ state is destroyed.
     */
    var releasedNativeStates = [SharedObjectId: SharedObjectNativeState]()

    /**
     The counter of IDs to assign to the shared objects.
     The next object added to the registry will be saved using this ID.
     */
    var nextId: SharedObjectId = 1
  }

  private let state = Mutex(State())

  /**
   The next shared object ID, exposed for testing.
   */
  internal var nextId: SharedObjectId {
    return state.withLock {
      return $0.nextId
    }
  }

  /**
   A number of all pairs stored in the registry.
   */
  internal var size: Int {
    return state.withLock {
      return $0.pairs.count
    }
  }

  /**
   The default initializer that takes the app context.
   */
  internal init(appContext: AppContext) {
    self.appContext = appContext
  }

  /**
   Returns the next shared object ID and increases the counter.
   */
  @discardableResult
  internal func pullNextId() -> SharedObjectId {
    return state.withLock { state in
      let id = state.nextId
      state.nextId += 1
      return id
    }
  }

  /**
   Returns the native state registered under the given ID, or `nil` when there is no such entry.
   The state carries the native object (`native`) and its per-runtime JS counterparts.
   */
  internal func get(_ id: SharedObjectId) -> SharedObjectNativeState? {
    return state.withLock { state in
      return state.pairs[id]
    }
  }

  /**
   Adds a pair of native and JS shared object to the registry. The JS object gets the native state of the native
   object, and with it its ID, while a JS object of any runtime holds that native state. Otherwise the native object
   gets a new native state and ID.
   Pass `inheritsBaseClass: true` when `jsObject` inherits from `expo.SharedObject.prototype`, whose getter
   already reads the ID from the native state. A plain object gets the ID as its own property instead.
   */
  @discardableResult
  internal func add(
    native nativeObject: SharedObject,
    javaScript jsObject: borrowing JavaScriptObject,
    inheritsBaseClass: Bool = false,
    in runtime: JavaScriptRuntime? = nil
  ) -> SharedObjectId {
    guard let id = tryAdd(native: nativeObject, javaScript: jsObject, inheritsBaseClass: inheritsBaseClass, in: runtime) else {
      preconditionFailure("Failed to attach native state to JavaScript object")
    }
    return id
  }

  internal func tryAdd(
    native nativeObject: SharedObject,
    javaScript jsObject: borrowing JavaScriptObject,
    inheritsBaseClass: Bool = false,
    in runtime: JavaScriptRuntime? = nil
  ) -> SharedObjectId? {
    // Loaded once: each read of the weak reference to the app context costs an atomic operation.
    let appContext = self.appContext
    let mainRuntime = try? appContext?.runtime
    let runtime = runtime ?? mainRuntime

    // Attach the shared-object native state, which also keeps the event listeners.
    // The existing C++ native state is attached only while it is alive. When it is destroyed on another
    // thread, its release must not apply to `jsObject`, so the native object gets a new native state and ID.
    let isMainRuntime = runtime?.id == mainRuntime?.id
    guard let (nativeState, id) = attachNativeState(
      of: nativeObject,
      to: jsObject,
      isMainRuntime: isMainRuntime,
      mainRuntime: mainRuntime
    ) else {
      return nil
    }

    // Assign the app context to the object.
    nativeObject.appContext = appContext

    // This property should be deprecated, but it's still used when passing as a view prop.
    // The base class prototype defines it as a getter, so only a plain object needs its own property.
    // Defining it calls `Object.defineProperty` in JS, a large part of the cost of pairing.
    // No option set literals here: they build the set through a generic initializer on every call.
    if !inheritsBaseClass {
      jsObject.defineProperty(sharedObjectIdPropertyName, value: id, options: .writable)
    }

    Self.setUpJavaScriptObject(jsObject, of: nativeObject)

    // The registry is scoped to its app context, so the JS object being paired here lives in that
    // context's runtime. Record the pairing under that runtime so the native object can recover this
    // JS counterpart via `native.nativeState?.javaScriptObject(in:)`.
    if let runtime {
      nativeState.setJavaScriptObject(jsObject, in: runtime)
    }

    return id
  }

  /// Attaches the registered native state of the native object to the JS object, or a new native state with a new ID,
  /// and returns the attached native state and its ID, or `nil` when the engine refuses to attach native state.
  private func attachNativeState(
    of nativeObject: SharedObject,
    to jsObject: borrowing JavaScriptObject,
    isMainRuntime: Bool,
    mainRuntime: JavaScriptRuntime?
  ) -> (nativeState: SharedObjectNativeState, id: SharedObjectId)? {
    while true {
      let registered = registeredNativeState(of: nativeObject)
      if let registered,
        isMainRuntime || registered.nativeState.markPairedInOtherRuntime()
      {
        switch jsObject.trySetNativeStateIfAlive(registered.nativeState) {
        case .attached:
          return registered
        case .notAttachable:
          return nil
        case .notAlive:
          break
        }
      }
      let id = pullNextId()
      // Runs when the JS objects of all runtimes are collected.
      let releaser: (SharedObjectId) -> Void = { [weak self] id in
        self?.delete(id, reason: .nativeStateDestroyed)
      }
      let nativeState = SharedObjectNativeState(
        native: nativeObject,
        objectId: id,
        mainRuntime: mainRuntime,
        isPairedInOtherRuntime: !isMainRuntime,
        releaser: releaser
      )

      // trySetNativeState calls acquireShared() synchronously, which retains `nativeState`
      // via Unmanaged.passRetained. Once the C++ pointee dies, the contextDeallocator releases it.
      // It runs before the native state is indexed: another runtime attaches an indexed native state only while
      // a JS object holds its C++ state.
      guard jsObject.trySetNativeState(nativeState) else {
        return nil
      }

      // Index the native state by ID. `delete(_:)` reads the native object's ID and native state on any
      // thread, so they change under the same lock. Another runtime can index a native state of the native object
      // on its thread after `registeredNativeState(of:)` above. Then the loop attaches that native state instead,
      // so the JS objects of all runtimes share one native state.
      let isIndexed = state.withLock { state in
        // The same test as `registeredNativeState(of:)`. The registry of another app context can give the native object
        // a native state with an ID that this registry uses for an older native state of the same native object.
        let current = nativeObject.nativeState
        let indexed = state.pairs[nativeObject.sharedObjectId] === current ? current : nil
        guard indexed === registered?.nativeState else {
          return false
        }
        state.pairs[id] = nativeState
        nativeObject.sharedObjectId = id
        nativeObject.pair(with: nativeState)
        return true
      }
      if isIndexed {
        return (nativeState, id)
      }
    }
  }

  /// Defines `nativeRefType` on the JS object of a shared ref, and reports the memory that the native object holds to
  /// the garbage collector of the JS object's runtime. Each JS object of the native object needs it, in every runtime.
  internal static func setUpJavaScriptObject(_ jsObject: borrowing JavaScriptObject, of nativeObject: SharedObject) {
    if let sharedRefType = nativeObject.sharedRefType {
      jsObject.defineProperty("nativeRefType", value: sharedRefType, options: JavaScriptObject.PropertyOptions())
    }

    let memoryPressure = nativeObject.getAdditionalMemoryPressure()
    if memoryPressure > 0 {
      jsObject.setExternalMemoryPressure(memoryPressure)
    }
  }

  /**
   Deletes the shared objects pair with a given ID.
   */
  internal func delete(_ id: SharedObjectId) {
    delete(id, reason: .released)
  }

  /// Deletes the pair with the given ID, for `release()` called in JS. The main runtime releases its values in the
  /// native state on its thread: right away for a release in the main runtime, otherwise in a task (or in `clear()`).
  /// The other runtimes release their values on their threads.
  internal func release(_ id: SharedObjectId, inMainRuntime: Bool) {
    delete(id, reason: inMainRuntime ? .releasedInMainRuntime : .released)
  }

  private enum DeletionReason {
    /// Released on the thread of the main runtime.
    case releasedInMainRuntime
    /// Released on another thread, for example in another runtime.
    case released
    /// The C++ state was destroyed, after the JS objects of all runtimes were collected.
    case nativeStateDestroyed
  }

  private func delete(_ id: SharedObjectId, reason: DeletionReason) {
    let deleted: (nativeState: SharedObjectNativeState, isCurrent: Bool, isPairedInOtherRuntime: Bool)? = state.withLock { state in
      guard let nativeState = state.pairs[id] else {
        if reason == .nativeStateDestroyed && !state.releasedNativeStates.isEmpty {
          state.releasedNativeStates[id] = nil
        }
        return nil
      }
      let isPairedInOtherRuntime = nativeState.markReleased()

      // Delete the entry from the dictionary.
      state.pairs[id] = nil

      // A JS object of another runtime can hold the C++ state after the main runtime is destroyed. A frozen JS object
      // of the main runtime keeps the native state after the release, so its listeners can come back.
      if reason != .nativeStateDestroyed && isPairedInOtherRuntime {
        state.releasedNativeStates[id] = nativeState
      }

      // A native object that was paired again after its JS object died has a new native state and ID,
      // and stays paired.
      return (nativeState, nativeState.native.nativeState === nativeState, isPairedInOtherRuntime)
    }
    guard let deleted else {
      return
    }
    let nativeState = deleted.nativeState
    if reason == .releasedInMainRuntime {
      nativeState.releaseRuntimeValues()
    }
    if reason == .released && deleted.isPairedInOtherRuntime {
      nativeState.scheduleReleaseOfRuntimeValues()
    }
    if reason != .nativeStateDestroyed && deleted.isPairedInOtherRuntime {
      nativeState.releaseOtherRuntimeValues()
    }
    guard deleted.isCurrent else {
      return
    }
    let native = nativeState.native
    // The hooks run without the lock: they can emit events whose listeners run inline on the JavaScript
    // thread and use the registry again, and the lock isn't reentrant.
    native.sharedObjectWillRelease()
    // Reset an ID on the object and end the pair, unless the hook paired it again.
    let endedNativeState: SharedObjectNativeState? = state.withLock { _ in
      guard let endedNativeState = native.endPairing(with: nativeState) else {
        return nil
      }
      native.sharedObjectId = 0
      return endedNativeState
    }
    // The reference that the pair held is released after the lock is unlocked, so the lock is held for less time.
    withExtendedLifetime(endedNativeState) {}
    native.sharedObjectDidRelease()
  }

  /**
   Gets the native shared object that is paired with a given JS object.
   */
  @JavaScriptActor
  internal func toNativeObject(_ jsObject: borrowing JavaScriptObject) -> SharedObject? {
    return try? SharedObject.native(from: jsObject)
  }

  /**
   Gets the JS value of the shared object that is paired with a given native object.
   */
  internal func toJavaScriptValue(_ nativeObject: SharedObject) -> JavaScriptValue? {
    return toJavaScriptObject(nativeObject)?.asValue()
  }

  /**
   Variant of `toJavaScriptValue(_:)` that looks up by id rather than by native object.
   */
  @JavaScriptActor
  internal func toJavaScriptValue(sharedObjectId id: SharedObjectId) -> JavaScriptValue? {
    guard let runtime = try? appContext?.runtime else {
      return nil
    }
    let nativeState = state.withLock { state in
      return state.pairs[id]
    }
    return nativeState?.javaScriptObject(in: runtime)?.asValue()
  }

  /**
   Gets the JS shared object that is paired with a given native object in this registry's runtime.
   */
  internal func toJavaScriptObject(_ nativeObject: SharedObject) -> JavaScriptObject? {
    guard let runtime = try? appContext?.runtime else {
      return nil
    }
    return nativeObject.object(in: runtime)
  }

  /// Returns the native state of the native object and its ID while this registry has it, that is, until it is
  /// released. A native state of another app context's registry holds values of another main runtime.
  private func registeredNativeState(of nativeObject: SharedObject) -> (nativeState: SharedObjectNativeState, id: SharedObjectId)? {
    guard let nativeState = nativeObject.nativeState else {
      return nil
    }
    return state.withLock { state in
      let id = nativeObject.sharedObjectId
      return state.pairs[id] === nativeState ? (nativeState, id) : nil
    }
  }

  /**
   Creates a plain JS object and pairs it with a given native object.
   */
  internal func createSharedJavaScriptObject(runtime: JavaScriptRuntime, nativeObject: SharedObject) -> JavaScriptObject {
    let object = runtime.createObject()
    add(native: nativeObject, javaScript: object)
    return object
  }

  /// Removes all pairs. Before that, the native states release the values of the runtime that created them, because
  /// a JS object of another runtime can keep a native state alive after that runtime is destroyed. This includes the
  /// released native states that such a JS object still holds.
  @JavaScriptActor
  internal func clear() {
    let nativeStates = state.withLock { state in
      defer {
        state.pairs.removeAll()
        state.releasedNativeStates.removeAll()
      }
      return Array(state.pairs.values) + Array(state.releasedNativeStates.values)
    }
    for nativeState in nativeStates {
      nativeState.releaseRuntimeValues()
      nativeState.native.endPairing(with: nativeState)
    }
  }
}
