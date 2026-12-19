internal import ExpoModulesJSI_Cxx
internal import jsi
import os

/// A Swift representation of a JavaScript Promise.
///
/// `JavaScriptPromise` bridges JavaScript promises with Swift's async/await, allowing you to create
/// deferred promises that can be resolved or rejected from Swift, or wrap existing JavaScript promises
/// to await their results. It provides type-safe access to promise resolution and rejection, integrating
/// JavaScript's asynchronous patterns with Swift's concurrency model.
public struct JavaScriptPromise: JavaScriptType, ~Copyable {
  /// Held instead of the runtime, because the promise is settled and released from any thread.
  private let scheduler: JavaScriptRuntime.Scheduler

  /// Owns the promise's JSI values (the object and, for a deferred promise, its resolve/reject
  /// functions). Registered with the runtime's ``LongLivedObjectCollection`` so they're released on
  /// the JS thread rather than against a freed runtime when a wrapper outlives its runtime (e.g. an
  /// async function's promise held by a URLSession delegate).
  ///
  /// There are two release paths, both on the JS thread while the runtime is alive:
  /// - When the ``JavaScriptPromise`` wrapper is dropped, its `deinit` schedules a job that
  ///   deregisters this state and releases the values, so a stream of promises doesn't pin their
  ///   objects (and resolution values) until teardown.
  /// - If the wrapper outlives the runtime, the teardown sweep (``allowRelease()``) releases whatever
  ///   is still registered before the runtime is destroyed.
  ///
  /// The state stays registered for as long as the wrapper is alive, even after the promise settles,
  /// so ``asValue()`` keeps returning a valid object. Settling only releases the resolve/reject
  /// functions, which can no longer be called and are the bulk of a deferred promise's held state.
  @JavaScriptActor
  private final class LongLivedState: LongLivedObject {
    let runtimeHandle: JavaScriptRuntimeHandle
    // Stored as raw `jsi::Value`s with one shared `runtimeHandle`, rather than three
    // `JavaScriptValue?` wrappers: avoids two redundant `runtimeHandle` retains/releases per promise
    // and keeps `undefined` as the empty sentinel.
    /// Not isolated, because ``JavaScriptPromise/asValue()`` reads it from any thread.
    nonisolated(unsafe) var object: facebook.jsi.Value
    var resolveFunction: facebook.jsi.Value
    var rejectFunction: facebook.jsi.Value
    /// The `then` function of a wrapped thenable, read once by its initializer and used by the first
    /// `await()`, as JavaScript reads `then` once. `undefined` for a deferred promise.
    var thenFunction: facebook.jsi.Value = .undefined()

    // Cross-thread state guarded by `stateLock` (shared on `JavaScriptRuntime.Scheduler` so creating
    // a promise allocates no per-promise lock).
    private let stateLock: OSAllocatedUnfairLock<Void>
    /// The Swift-side receiver `await()` suspends on, created together with the `then` callbacks that
    /// feed it on the first `await()`. Not created at construction: a promise that is only handed to
    /// JavaScript and settled from Swift never needs it, and the callbacks are two host functions plus
    /// a `then` call per promise. Its presence is what marks the callbacks as installed.
    nonisolated(unsafe) private var _deferredPromise: DeferredPromise?
    /// The payloads of the settle tasks that are queued for the JavaScript thread.
    nonisolated(unsafe) private var _pendingPayloads = PendingSettlePayloads()
    nonisolated(unsafe) private var _isDeferred: Bool

    init(
      runtimeHandle: JavaScriptRuntimeHandle,
      lock: OSAllocatedUnfairLock<Void>,
      isDeferred: Bool,
      object: consuming facebook.jsi.Value = .undefined(),
      resolveFunction: consuming facebook.jsi.Value = .undefined(),
      rejectFunction: consuming facebook.jsi.Value = .undefined()
    ) {
      self.runtimeHandle = runtimeHandle
      self.stateLock = lock
      self._isDeferred = isDeferred
      self.object = object
      self.resolveFunction = resolveFunction
      self.rejectFunction = rejectFunction
    }

    nonisolated var deferredPromise: DeferredPromise? {
      return stateLock.withLock { _deferredPromise }
    }

    nonisolated var isDeferred: Bool {
      return stateLock.withLock { _isDeferred }
    }

    nonisolated func markSettled() {
      stateLock.withLock { _isDeferred = false }
    }

    /// Stores `deferredPromise` if the state has not been released yet. Returns `true` when the
    /// state was already released so the caller can reject the receiver immediately.
    nonisolated func storeDeferredPromise(_ deferredPromise: DeferredPromise) -> Bool {
      return stateLock.withLock {
        if _pendingPayloads.isReleased {
          return true
        }
        _deferredPromise = deferredPromise
        return false
      }
    }

    /// Tracks a value that a settle task carries to the JavaScript thread. Returns `false` when the
    /// state is already released; the caller drops the settle then.
    nonisolated func trackPendingPayload(_ ref: JavaScriptValue.Ref) -> Bool {
      return stateLock.withLock {
        _pendingPayloads.track(ref)
      }
    }

    nonisolated func untrackPendingPayload(_ ref: JavaScriptValue.Ref) {
      stateLock.withLock {
        _pendingPayloads.untrack(ref)
      }
    }

    /// Tracks another payload that a settle task carries to the JavaScript thread. Returns `false` when
    /// the state is already released; the caller drops the settle then.
    nonisolated func trackPendingPayload(_ box: any PendingSettlePayload) -> Bool {
      return stateLock.withLock {
        _pendingPayloads.track(box)
      }
    }

    nonisolated func untrackPendingPayload(_ box: any PendingSettlePayload) {
      stateLock.withLock {
        _pendingPayloads.untrack(box)
      }
    }

    func allowRelease() {
      object = .undefined()
      resolveFunction = .undefined()
      rejectFunction = .undefined()
      thenFunction = .undefined()
      let (deferredPromise, pendingPayloads): (DeferredPromise?, PendingSettlePayloads?) = stateLock.withLock {
        _isDeferred = false
        let deferred = _deferredPromise
        _deferredPromise = nil
        return (deferred, _pendingPayloads.markReleased())
      }
      pendingPayloads?.releaseAll()
      deferredPromise?.releaseOnTeardown()
    }
  }

  private let longLivedState: LongLivedState

  /// Dropping the wrapper means no native code can settle or read this promise anymore, so release
  /// its long-lived state. The values can only be touched on the JS thread while the runtime is
  /// alive, so schedule the work there; if the runtime is already gone, the teardown sweep has
  /// released everything and there is nothing to do (this is the `#47454` off-thread-drop case).
  /// The release runs after a settle that is already scheduled, so the settle still finds the
  /// resolve and reject functions.
  deinit {
    guard scheduler.mayBeAlive else {
      return
    }
    scheduler.scheduleRelease { [longLivedState] runtime in
      runtime.longLivedObjects.remove(longLivedState)
      longLivedState.allowRelease()
    }
  }

  /// Initializes a promise from the existing object. The promise may already be settled.
  /// It cannot be resolved/rejected from the outside, i.e. `resolve` and `reject` functions are no-op.
  @JavaScriptActor
  public init(_ runtime: borrowing JavaScriptRuntime, _ object: consuming JavaScriptObject) throws {
    // Reject a non-thenable here rather than at the first `await()`, which is where the `then`
    // callbacks are actually installed (see `deferredPromiseForAwait()`).
    var then = facebook.jsi.Value.undefined()
    try throwCppErrorUnlessSucceeded(
      expo.getFunctionProperty(runtime.pointee, object.pointee, runtime.commonValues.thenPropName.pointee, &then),
      in: runtime.handle
    )
    guard !then.isUndefined() else {
      throw JavaScriptObject.PropertyNotFunctionError(name: "then")
    }
    self.init(runtime, thenable: expo.takeValueFromObject(&object.pointee), then: then)
  }

  /// Wraps `value` when it is a thenable, and returns `nil` when it isn't. Throws the error of a `then`
  /// getter that throws, as JavaScript's `await` does. Reads `then` once.
  @JavaScriptActor
  internal init?(ifThenable value: borrowing JavaScriptValue, in runtime: borrowing JavaScriptRuntime) throws {
    guard value.isObject() else {
      return nil
    }
    let jsiRuntime = runtime.pointee
    let commonValues = runtime.commonValues
    var then = facebook.jsi.Value.undefined()
    let succeeded = value.pointee.withBorrowedObject {
      expo.getFunctionProperty(jsiRuntime, $0, commonValues.thenPropName.pointee, &then)
    }
    try throwCppErrorUnlessSucceeded(succeeded, in: runtime.handle)
    guard !then.isUndefined() else {
      return nil
    }
    self.init(runtime, thenable: facebook.jsi.Value(jsiRuntime, value.pointee), then: then)
  }

  @JavaScriptActor
  private init(
    _ runtime: borrowing JavaScriptRuntime,
    thenable: consuming facebook.jsi.Value,
    then: consuming facebook.jsi.Value
  ) {
    self.scheduler = runtime.scheduler
    let state = LongLivedState(
      runtimeHandle: runtime.handle,
      lock: runtime.scheduler.promiseStateLock,
      isDeferred: false,
      object: thenable
    )
    state.thenFunction = then
    self.longLivedState = state
    // Registered only after the `then` check, so a failed initializer doesn't leave the state pinned
    // in the collection until teardown. Owns the promise's JSI values from here until teardown (see
    // `LongLivedState`).
    runtime.longLivedObjects.add(state)
  }

  /// Creates a new promise whose resolver or rejecter must be called from the outside (also known as a deferred promise).
  @JavaScriptActor
  public init(_ runtime: borrowing JavaScriptRuntime) throws {
    self.scheduler = runtime.scheduler
    var promiseVal = facebook.jsi.Value.undefined()
    var resolveVal = facebook.jsi.Value.undefined()
    var rejectVal = facebook.jsi.Value.undefined()

    try runtime.createDeferredPromiseTriple(
      promiseOut: &promiseVal,
      resolveOut: &resolveVal,
      rejectOut: &rejectVal
    )
    let state = LongLivedState(
      runtimeHandle: runtime.handle,
      lock: runtime.scheduler.promiseStateLock,
      isDeferred: true,
      object: promiseVal,
      resolveFunction: resolveVal,
      rejectFunction: rejectVal
    )
    self.longLivedState = state
    // Owns the promise's JSI values from here until teardown (see `LongLivedState`).
    runtime.longLivedObjects.add(state)
  }

  @JavaScriptActor
  internal init(_ runtime: borrowing JavaScriptRuntime, _ object: consuming facebook.jsi.Object) throws {
    try self.init(runtime, JavaScriptObject(runtime, object))
  }

  public var isDeferred: Bool {
    return longLivedState.isDeferred
  }

  /// Waits for the promise to settle. Throws ``JavaScriptCallback/RuntimeLostError`` when the runtime
  /// is gone before it subscribes to the promise.
  ///
  /// The settlement reaches this through a promise reaction, which runs only when the host drains the
  /// microtask queue. React Native does that after each task. On a runtime created with
  /// ``JavaScriptRuntime/init()`` that nothing drains, this never returns; see
  /// ``JavaScriptRuntime/drainMicrotasks()``.
  @JavaScriptActor
  public func `await`() async throws -> JavaScriptValue {
    let deferredPromise = try await deferredPromiseForAwait()
    let (ref, isOwned) = try await deferredPromise.getValue()
    if isOwned {
      // The first read takes the value itself: a move, which doesn't touch the runtime.
      if let value: JavaScriptValue = ref.take() {
        return value
      }
      throw JavaScriptCallback.RuntimeLostError()
    }
    // A later read clones the kept copy. Cloning touches the runtime, so it happens on the JavaScript
    // thread and the clone is moved back.
    return try await scheduler.execute { _ in
      guard let value = ref.withUnwrappedValue({ (value: borrowing JavaScriptValue) in value.copy() }) else {
        throw JavaScriptCallback.RuntimeLostError()
      }
      return value.ref()
    }.take()
  }

  public func asValue() -> JavaScriptValue {
    // Read without consuming, so the state keeps owning the object.
    if longLivedState.object.isUndefined() {
      return .undefined()
    }
    guard let jsiRuntime = longLivedState.runtimeHandle.pointee else {
      return .undefined()
    }
    assert(
      longLivedState.runtimeHandle.runtime?.isOnOwningThread() ?? true,
      "A JavaScript promise value was copied off its runtime's JavaScript thread"
    )
    return JavaScriptValue(
      longLivedState.runtimeHandle,
      facebook.jsi.Value(jsiRuntime, longLivedState.object)
    )
  }

  /// Resolves the promise with a JavaScript value. The value is consumed and tracked by the promise's
  /// long-lived state while the hop to the JavaScript thread is in flight, so the teardown sweep can
  /// release it if the runtime goes away before the task runs.
  public func resolve(_ value: consuming JavaScriptValue) {
    guard scheduler.mayBeAlive else {
      return
    }
    if !scheduler.supportsAsyncScheduling {
      let longLivedState = self.longLivedState
      var pending: JavaScriptValue? = .some(value)
      _ = scheduler.runIfSync { runtime in
        guard !longLivedState.resolveFunction.isUndefined() else {
          return
        }
        let resolver = expo.takeJSIValue(&longLivedState.resolveFunction)
        let rejecter = expo.takeJSIValue(&longLivedState.rejectFunction)
        longLivedState.markSettled()
        let arg = pending.take()!
        assert(arg.belongs(to: runtime), "Cannot resolve a promise with a value belonging to a different runtime")
        invokePromiseResolver(resolver: resolver, rejecter: rejecter, argument: arg.pointee, in: runtime)
      }
      return
    }
    let needsTracking = value.hasEngineHandle
    let ref = value.ref()
    if needsTracking && !longLivedState.trackPendingPayload(ref) {
      return
    }
    // `resolve` is not isolated, so make sure to jump to JS thread.
    scheduler.schedule(priority: .immediate) { [longLivedState] runtime in
      if needsTracking {
        longLivedState.untrackPendingPayload(ref)
      }
      // If the promise is already settled or released, drop the value on the JS thread and return.
      guard !longLivedState.resolveFunction.isUndefined() else {
        ref.release()
        return
      }
      let resolver = expo.takeJSIValue(&longLivedState.resolveFunction)
      let rejecter = expo.takeJSIValue(&longLivedState.rejectFunction)
      longLivedState.markSettled()
      let arg = ref.take() ?? .undefined()
      assert(arg.belongs(to: runtime), "Cannot resolve a promise with a value belonging to a different runtime")
      invokePromiseResolver(resolver: resolver, rejecter: rejecter, argument: arg.pointee, in: runtime)
    }
  }

  /// Resolves the promise with a value that has a direct JavaScript representation.
  ///
  /// Preferred over the encodable overload for a type that is both ``JavaScriptRepresentable`` and
  /// ``JavaScriptEncodable``, so existing values (primitives, containers, JSI value wrappers) keep
  /// their established representation. For example a 64-bit integer stays a JS `number` here rather
  /// than encoding to a `bigint` or rejecting for exceeding the safe-integer range.
  /// If the resolver call throws, the promise is rejected instead.
  public func resolve<V: JavaScriptRepresentable>(_ value: V) {
    guard scheduler.mayBeAlive else {
      return
    }
    if !scheduler.supportsAsyncScheduling {
      let longLivedState = self.longLivedState
      _ = scheduler.runIfSync { runtime in
        Self.settleResolving(value, state: longLivedState, in: runtime)
      }
      return
    }
    guard canHoldJSIValues(V.self) else {
      // A number, a bool or a string holds no JSI value, so the task can carry it.
      scheduler.schedule(priority: .immediate) { [longLivedState] runtime in
        Self.settleResolving(value, state: longLivedState, in: runtime)
      }
      return
    }
    // Tracked, because the value can hold JSI values, for example a `JavaScriptRef`.
    let payload = PendingSettleBox(value)
    guard longLivedState.trackPendingPayload(payload) else {
      return
    }
    // `resolve` is not isolated, so make sure to jump to JS thread.
    scheduler.schedule(priority: .immediate) { [longLivedState] runtime in
      longLivedState.untrackPendingPayload(payload)
      guard let value = payload.take() else {
        return
      }
      Self.settleResolving(value, state: longLivedState, in: runtime)
    }
  }

  /// Resolves the promise with a ``JavaScriptEncodable`` value, encoding it on the JavaScript thread.
  ///
  /// Encoding runs where `encode` is isolated to `@JavaScriptActor` and may touch the runtime, so a
  /// caller need not hop there itself. If encoding or the resolver call throws, the promise is
  /// rejected instead.
  ///
  /// Disfavored so a type that is both ``JavaScriptRepresentable`` and ``JavaScriptEncodable`` keeps
  /// resolving through the representable overload above; this serves the encodable-only types.
  @_disfavoredOverload
  public func resolve<V: JavaScriptEncodable>(_ value: sending V) {
    guard scheduler.mayBeAlive else {
      return
    }
    if !scheduler.supportsAsyncScheduling {
      let longLivedState = self.longLivedState
      _ = scheduler.runIfSync { runtime in
        Self.settleResolving(encoding: value, state: longLivedState, in: runtime)
      }
      return
    }
    guard canHoldJSIValues(V.self) else {
      // A number, a bool or a string holds no JSI value, so the task can carry it.
      scheduler.schedule(priority: .immediate) { [longLivedState] runtime in
        Self.settleResolving(encoding: value, state: longLivedState, in: runtime)
      }
      return
    }
    // Tracked, because the value can hold JSI values.
    let payload = PendingSettleBox(value)
    guard longLivedState.trackPendingPayload(payload) else {
      return
    }
    // `resolve` is not isolated, so make sure to jump to JS thread; the encode happens there too.
    scheduler.schedule(priority: .immediate) { [longLivedState] runtime in
      longLivedState.untrackPendingPayload(payload)
      guard let value = payload.take() else {
        return
      }
      Self.settleResolving(encoding: value, state: longLivedState, in: runtime)
    }
  }

  /// Resolves the promise with `value` on the JavaScript thread. Does nothing when the promise is already
  /// settled. If the resolver call throws, the promise is rejected instead.
  @JavaScriptActor
  private static func settleResolving<V: JavaScriptRepresentable>(
    _ value: V,
    state: LongLivedState,
    in runtime: JavaScriptRuntime
  ) {
    guard !state.resolveFunction.isUndefined() else {
      return
    }
    let resolver = expo.takeJSIValue(&state.resolveFunction)
    let rejecter = expo.takeJSIValue(&state.rejectFunction)
    state.markSettled()
    let argument = value.toJavaScriptValue(in: runtime)
    invokePromiseResolver(resolver: resolver, rejecter: rejecter, argument: argument.pointee, in: runtime)
  }

  /// Encodes `value` and resolves the promise with it on the JavaScript thread, or rejects the promise when
  /// the encoding throws. Does nothing when the promise is already settled.
  @JavaScriptActor
  private static func settleResolving<V: JavaScriptEncodable>(
    encoding value: V,
    state: LongLivedState,
    in runtime: JavaScriptRuntime
  ) {
    guard !state.resolveFunction.isUndefined() else {
      return
    }
    let resolver = expo.takeJSIValue(&state.resolveFunction)
    let rejecter = expo.takeJSIValue(&state.rejectFunction)
    state.markSettled()
    do {
      let encoded = try V.encode(value, in: runtime)
      invokePromiseResolver(resolver: resolver, rejecter: rejecter, argument: encoded.pointee, in: runtime)
    } catch {
      invokePromiseRejecter(rejecter: rejecter, error: error, in: runtime)
    }
  }

  public func reject(_ error: any Error) {
    guard scheduler.mayBeAlive else {
      return
    }
    if !scheduler.supportsAsyncScheduling {
      let longLivedState = self.longLivedState
      _ = scheduler.runIfSync { runtime in
        guard !longLivedState.rejectFunction.isUndefined() else {
          return
        }
        let rejecter = expo.takeJSIValue(&longLivedState.rejectFunction)
        longLivedState.resolveFunction = .undefined()
        longLivedState.markSettled()
        invokePromiseRejecter(rejecter: rejecter, error: error, in: runtime)
      }
      return
    }

    // Tracked, because the error can hold JSI values, also inside another error (for example as its cause).
    let payload = PendingSettleBox(error)
    guard longLivedState.trackPendingPayload(payload) else {
      return
    }

    // `reject` is not isolated, so make sure to jump to JS thread.
    scheduler.schedule(priority: .immediate) { [longLivedState] runtime in
      longLivedState.untrackPendingPayload(payload)
      // If the promise is already settled, do nothing.
      guard let error = payload.take(), !longLivedState.rejectFunction.isUndefined() else {
        return
      }
      let rejecter = expo.takeJSIValue(&longLivedState.rejectFunction)
      longLivedState.resolveFunction = .undefined()
      longLivedState.markSettled()
      invokePromiseRejecter(rejecter: rejecter, error: error, in: runtime)
    }
  }

  /// The receiver `await()` suspends on. Created on the first call, together with the `then`
  /// callbacks that forward the promise's settlement to it; later calls return the same instance.
  /// Installing on an already settled promise is fine: `then` schedules the matching callback for it.
  @JavaScriptActor
  private func deferredPromiseForAwait() async throws -> DeferredPromise {
    if let deferredPromise = longLivedState.deferredPromise {
      return deferredPromise
    }
    // Without a runtime nothing can settle the promise, so throw instead of suspending for good. The
    // install below throws the same way when the runtime goes away before it runs.
    guard scheduler.mayBeAlive else {
      throw JavaScriptCallback.RuntimeLostError()
    }
    // Installing calls `then`, which is JavaScript, so it has to run on the runtime's JavaScript
    // thread, the same hop `resolve` and `reject` make. `@JavaScriptActor` does not get there on
    // its own: its executor runs jobs inline on the calling thread. `execute` runs the closure
    // inline when the caller is already on the JavaScript thread, and serializes concurrent first
    // `await()` callers so the `then` callbacks are installed only once.
    return try await scheduler.execute { [longLivedState] runtime in
      if let existing = longLivedState.deferredPromise {
        return existing
      }
      if longLivedState.object.isUndefined() {
        throw JavaScriptCallback.RuntimeLostError()
      }
      let deferredPromise = DeferredPromise()
      // A custom thenable can call a callback again after the promise settled. `DeferredPromise` ignores
      // that call, and its value is released here, on the JavaScript thread.
      let onFulfilled = runtime.createFunction { [weak deferredPromise] _, arguments, _, _ in
        guard let deferredPromise else { return }
        // Both refs are made here, on the JavaScript thread: the copy for later `await()` calls clones
        // the value, and the refs let `DeferredPromise` carry it off the JavaScript thread.
        let value: JavaScriptValue = arguments.count > 0 ? arguments[0] : .undefined()
        let kept = value.copy().ref()
        deferredPromise.resolve(DeferredPromise.SettledValue(handOut: value.ref(), kept: kept))
      }
      let onRejected = runtime.createFunction { [weak deferredPromise] _, arguments, _, runtime in
        guard let deferredPromise else { return }
        // Wrap the rejection value into a `JavaScriptError` here, on the JavaScript thread,
        // since building the error touches the runtime.
        let reason: JavaScriptValue = arguments.count > 0 ? arguments[0] : .undefined()
        let error = JavaScriptError(runtime, value: reason)
        deferredPromise.reject(error)
      }
      // Parameter packs take copyable elements only, so the callbacks move into a values buffer.
      let callbacks = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 2)
      callbacks.emplace(onFulfilled.takeValue(), at: 0)
      callbacks.emplace(onRejected.takeValue(), at: 1)
      if longLivedState.object.isUndefined() {
        throw JavaScriptCallback.RuntimeLostError()
      }
      let object = JavaScriptObject(runtime, longLivedState.object.getObject(runtime.pointee))
      // A wrapped thenable uses the `then` function that its initializer read. A deferred promise reads it
      // here. The read catches the error of a `then` getter that throws.
      var then = expo.takeJSIValue(&longLivedState.thenFunction)
      if then.isUndefined() {
        try throwCppErrorUnlessSucceeded(
          expo.getFunctionProperty(runtime.pointee, object.pointee, runtime.commonValues.thenPropName.pointee, &then),
          in: runtime.handle
        )
        guard !then.isUndefined() else {
          throw JavaScriptObject.PropertyNotFunctionError(name: "then")
        }
      }
      let thenFunction = JavaScriptValue(runtime.handle, then).getFunction()
      try thenFunction.call(this: object, arguments: callbacks)
      // Stored only once the callbacks are in place, so a failed install (e.g. `then` unavailable) is
      // retried by the next `await()` instead of leaving a receiver nothing will ever settle.
      if longLivedState.storeDeferredPromise(deferredPromise) {
        deferredPromise.releaseOnTeardown()
      }
      return deferredPromise
    }
  }
}

// MARK: - Single-owner promise settler

/// Single-owner settler used by `JavaScriptRuntime.createAsyncFunction` and `Task.encode`, where
/// the JS promise object is returned directly to JS (no `asValue()` clone) and no Swift caller
/// holds a `JavaScriptPromise`. Conforms to `LongLivedObject` directly and deregisters immediately
/// on settlement, avoiding a second `deinit` release hop and a separate state allocation.
///
/// Invariant: each caller must invoke at most one settlement method (`resolve`, `reject`, or
/// `rejectSynchronously`) on a given instance. `finish(in:)` relies on that invariant to deregister
/// from `longLivedObjects` without marking the queued payloads released, so a second settlement call
/// from another thread after `finish(in:)` would track a payload that `allowRelease()` would never sweep.
///
/// Trade-off: if the host scheduler drops a queued task while the runtime remains alive (for example
/// the `createAsyncFunction` task or a settle task from another thread, which React's `clearQueues()`
/// drops after a JS error), this settler stays registered in `longLivedObjects` with the payload of
/// that settle until runtime teardown, where `longLivedObjects.clear()` sweeps it safely.
@JavaScriptActor
internal final class PromiseSettler: LongLivedObject {
  private nonisolated let scheduler: JavaScriptRuntime.Scheduler
  private nonisolated let runtimeHandle: JavaScriptRuntimeHandle
  private var resolveFunction: facebook.jsi.Value = .undefined()
  private var rejectFunction: facebook.jsi.Value = .undefined()
  /// The payloads of the settle tasks that are queued for the JavaScript thread. Guarded by the
  /// scheduler's `promiseStateLock`.
  private nonisolated(unsafe) var pendingPayloads = PendingSettlePayloads()

  internal init(in runtime: borrowing JavaScriptRuntime) {
    self.scheduler = runtime.scheduler
    self.runtimeHandle = runtime.handle
  }

  private nonisolated func trackPendingPayload(_ ref: JavaScriptValue.Ref) -> Bool {
    return scheduler.promiseStateLock.withLock {
      pendingPayloads.track(ref)
    }
  }

  private nonisolated func untrackPendingPayload(_ ref: JavaScriptValue.Ref) {
    scheduler.promiseStateLock.withLock {
      pendingPayloads.untrack(ref)
    }
  }

  private nonisolated func trackPendingPayload(_ box: any PendingSettlePayload) -> Bool {
    return scheduler.promiseStateLock.withLock {
      pendingPayloads.track(box)
    }
  }

  private nonisolated func untrackPendingPayload(_ box: any PendingSettlePayload) {
    scheduler.promiseStateLock.withLock {
      pendingPayloads.untrack(box)
    }
  }

  internal func allowRelease() {
    resolveFunction = .undefined()
    rejectFunction = .undefined()
    let queued = scheduler.promiseStateLock.withLock {
      pendingPayloads.markReleased()
    }
    queued?.releaseAll()
  }

  internal func createPromise(in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    var promiseValue = facebook.jsi.Value.undefined()
    var resolveValue = facebook.jsi.Value.undefined()
    var rejectValue = facebook.jsi.Value.undefined()
    try runtime.createDeferredPromiseTriple(
      promiseOut: &promiseValue,
      resolveOut: &resolveValue,
      rejectOut: &rejectValue
    )
    resolveFunction = resolveValue
    rejectFunction = rejectValue
    return JavaScriptValue(runtimeHandle, promiseValue)
  }

  internal func register(in runtime: borrowing JavaScriptRuntime) {
    runtime.longLivedObjects.add(self)
  }

  internal func rejectSynchronously(_ error: any Error, in runtime: JavaScriptRuntime) {
    let rejecter = expo.takeJSIValue(&rejectFunction)
    resolveFunction = .undefined()
    invokePromiseRejecter(rejecter: rejecter, error: error, in: runtime)
  }

  internal nonisolated func resolve(_ value: consuming JavaScriptValue) {
    guard scheduler.mayBeAlive else {
      return
    }
    if scheduler.isOnJavaScriptThread() {
      JavaScriptActor.assumeIsolated {
        guard let runtime = runtimeHandle.runtime else {
          return
        }
        settleResolve(value, in: runtime)
      }
      return
    }
    let needsTracking = value.hasEngineHandle
    let valueRef = value.ref()
    if needsTracking && !trackPendingPayload(valueRef) {
      return
    }
    scheduler.schedule(priority: .immediate) { [self] runtime in
      if needsTracking {
        self.untrackPendingPayload(valueRef)
      }
      let taken = valueRef.take() ?? .undefined()
      self.settleResolve(taken, in: runtime)
    }
  }

  internal nonisolated func resolve<V: JavaScriptEncodable>(_ value: sending V) {
    guard scheduler.mayBeAlive else {
      return
    }
    if scheduler.isOnJavaScriptThread() {
      JavaScriptActor.assumeIsolated {
        guard let runtime = runtimeHandle.runtime else {
          return
        }
        settleResolve(encoding: value, in: runtime)
      }
      return
    }
    guard canHoldJSIValues(V.self) else {
      // A number, a bool or a string holds no JSI value, so the task can carry it.
      scheduler.schedule(priority: .immediate) { [self] runtime in
        self.settleResolve(encoding: value, in: runtime)
      }
      return
    }
    // Tracked, because the value can hold JSI values.
    let payload = PendingSettleBox(value)
    guard trackPendingPayload(payload) else {
      return
    }
    scheduler.schedule(priority: .immediate) { [self] runtime in
      self.untrackPendingPayload(payload)
      guard let value = payload.take() else {
        self.finish(in: runtime)
        return
      }
      self.settleResolve(encoding: value, in: runtime)
    }
  }

  internal nonisolated func reject(_ error: consuming any Error) {
    guard scheduler.mayBeAlive else {
      return
    }
    if scheduler.isOnJavaScriptThread() {
      JavaScriptActor.assumeIsolated {
        guard let runtime = runtimeHandle.runtime else {
          return
        }
        settleReject(error, in: runtime)
      }
      return
    }
    // Tracked, because the error can hold JSI values, also inside another error (for example as its cause).
    let payload = PendingSettleBox(error)
    guard trackPendingPayload(payload) else {
      return
    }
    scheduler.schedule(priority: .immediate) { [self] runtime in
      self.untrackPendingPayload(payload)
      guard let error = payload.take() else {
        self.finish(in: runtime)
        return
      }
      self.settleReject(error, in: runtime)
    }
  }

  private func settleResolve(_ argument: borrowing JavaScriptValue, in runtime: JavaScriptRuntime) {
    assert(argument.belongs(to: runtime), "Cannot resolve a promise with a value belonging to a different runtime")
    guard !resolveFunction.isUndefined() else {
      finish(in: runtime)
      return
    }
    let resolver = expo.takeJSIValue(&resolveFunction)
    let rejecter = expo.takeJSIValue(&rejectFunction)
    finish(in: runtime)
    invokePromiseResolver(resolver: resolver, rejecter: rejecter, argument: argument.pointee, in: runtime)
  }

  private func settleResolve<V: JavaScriptEncodable>(encoding value: V, in runtime: JavaScriptRuntime) {
    guard !resolveFunction.isUndefined() else {
      finish(in: runtime)
      return
    }
    let resolver = expo.takeJSIValue(&resolveFunction)
    let rejecter = expo.takeJSIValue(&rejectFunction)
    finish(in: runtime)
    do {
      let encoded = try V.encode(value, in: runtime)
      invokePromiseResolver(resolver: resolver, rejecter: rejecter, argument: encoded.pointee, in: runtime)
    } catch {
      invokePromiseRejecter(rejecter: rejecter, error: error, in: runtime)
    }
  }

  private func settleReject(_ error: any Error, in runtime: JavaScriptRuntime) {
    let rejecter = expo.takeJSIValue(&rejectFunction)
    finish(in: runtime)
    invokePromiseRejecter(rejecter: rejecter, error: error, in: runtime)
  }

  private func finish(in runtime: JavaScriptRuntime) {
    resolveFunction = .undefined()
    rejectFunction = .undefined()
    runtime.longLivedObjects.remove(self)
  }
}

// MARK: - Queued settle payloads

/// A payload that a settle call queues for the JavaScript thread, other than a `JavaScriptValue`. The
/// settle task takes it there. When the runtime goes away first, the teardown sweep releases it instead,
/// so its JSI values are destroyed while the runtime still exists.
internal protocol PendingSettlePayload: AnyObject, Sendable {
  /// Destroys the payload. The teardown sweep calls it while the JavaScript thread waits.
  func release()
}

/// Whether a value of type `T` can hold JSI values. A common number type, a bool or a string can't, so a
/// settle with one of them doesn't track its value, which saves a box and a lock for each settle. The types
/// are compared directly, because a check for a protocol conformance costs more than the box.
internal func canHoldJSIValues<T>(_ type: T.Type) -> Bool {
  return
    !(type == Double.self || type == Int.self || type == Bool.self || type == String.self
    || type == Float.self || type == Int32.self || type == Int64.self || type == UInt32.self || type == UInt64.self)
}

/// Holds a payload that is not a `JavaScriptValue`, for example an error or a value to encode.
///
/// The value has no lock: the settle task takes it on the JavaScript thread, and the teardown sweep
/// releases it while the JavaScript thread waits, so the two never run at the same time. The lock of
/// ``PendingSettlePayloads`` orders both with the thread that queued the value.
internal final class PendingSettleBox<Value>: PendingSettlePayload, @unchecked Sendable {
  nonisolated(unsafe) private var value: Value?

  init(_ value: sending Value) {
    self.value = value
  }

  func take() -> Value? {
    return value.take()
  }

  func release() {
    value = nil
  }
}

/// The payloads of the settle tasks that are queued for the JavaScript thread. The owner guards it with the
/// scheduler's `promiseStateLock`. One slot of each kind covers the usual single settle without an array.
///
/// Values are kept as `JavaScriptValue.Ref`, not as a ``PendingSettlePayload``: a cast of a type with a
/// non-copyable generic argument to an existential needs iOS 18.
internal struct PendingSettlePayloads {
  private var value: JavaScriptValue.Ref?
  private var otherValues: [JavaScriptValue.Ref]?
  private var box: (any PendingSettlePayload)?
  private var otherBoxes: [any PendingSettlePayload]?

  /// Whether the teardown sweep or the release of the owner ran. Nothing is tracked after that, because
  /// nothing would release it.
  private(set) var isReleased = false

  /// Returns `false` when the payloads are already released.
  mutating func track(_ ref: JavaScriptValue.Ref) -> Bool {
    guard !isReleased else {
      return false
    }
    if value == nil {
      value = ref
    } else if otherValues != nil {
      otherValues!.append(ref)
    } else {
      otherValues = [ref]
    }
    return true
  }

  /// Returns `false` when the payloads are already released.
  mutating func track(_ payload: any PendingSettlePayload) -> Bool {
    guard !isReleased else {
      return false
    }
    if box == nil {
      box = payload
    } else if otherBoxes != nil {
      otherBoxes!.append(payload)
    } else {
      otherBoxes = [payload]
    }
    return true
  }

  mutating func untrack(_ ref: JavaScriptValue.Ref) {
    let target = Self.address(of: ref)
    if let value, Self.address(of: value) == target {
      self.value = nil
      return
    }
    otherValues?.removeAll { Self.address(of: $0) == target }
  }

  mutating func untrack(_ payload: any PendingSettlePayload) {
    if box === payload {
      box = nil
      return
    }
    otherBoxes?.removeAll { $0 === payload }
  }

  /// Marks the payloads released and returns the ones that are still queued, or `nil` when none is. Call
  /// ``releaseAll()`` on the result outside the lock.
  mutating func markReleased() -> PendingSettlePayloads? {
    isReleased = true
    guard value != nil || otherValues != nil || box != nil || otherBoxes != nil else {
      return nil
    }
    var queued = self
    queued.isReleased = false
    self = PendingSettlePayloads()
    isReleased = true
    return queued
  }

  func releaseAll() {
    value?.release()
    for ref in otherValues ?? [] {
      ref.release()
    }
    box?.release()
    for payload in otherBoxes ?? [] {
      payload.release()
    }
  }

  private static func address(of ref: JavaScriptValue.Ref) -> UnsafeMutableRawPointer {
    return Unmanaged.passUnretained(ref).toOpaque()
  }
}

// MARK: - Shared settlement & deferred promise helpers

@JavaScriptActor
@inline(__always)
private func invokePromiseResolver(
  resolver: borrowing facebook.jsi.Value,
  rejecter: borrowing facebook.jsi.Value,
  argument: borrowing facebook.jsi.Value,
  in runtime: JavaScriptRuntime
) {
  do {
    // Call the actual resolver. If `await()` has installed the `then` callbacks, they forward
    // the settlement to `deferredPromise`.
    try throwCppErrorUnlessSucceeded(
      expo.callValueAsFunctionIgnoringResult(runtime.pointee, resolver, argument),
      in: runtime.handle
    )
  } catch {
    // The resolver call failed; reject with the error instead.
    invokePromiseRejecter(rejecter: rejecter, error: error, in: runtime)
  }
}

@JavaScriptActor
private func invokePromiseRejecter(
  rejecter: borrowing facebook.jsi.Value,
  error: any Error,
  in runtime: JavaScriptRuntime
) {
  guard !rejecter.isUndefined() else {
    return
  }
  // Convert the error to its JavaScript representation without eagerly reading `.stack` into a
  // `jsi::JSError`. Preserves an existing `JavaScriptError`'s wrapped value, an `expo.CppError`'s
  // original JS error, and a `JavaScriptThrowable`'s structured `code`.
  let errorValue = makeRejectionErrorValue(from: error, in: runtime)
  // The call can realistically only throw when the runtime is being torn down, where dropping
  // the settle is harmless because the JS world is going away.
  expo.callValueAsFunctionIgnoringErrors(runtime.pointee, rejecter, errorValue)
}

/// Creates a JS `Error` value directly without routing through `jsi::JSError` (which eagerly reads
/// `.message` and `.stack` back into C++ strings). Preserves an existing `JavaScriptError`'s wrapped
/// value, an `expo.CppError`'s original JS error, and a `JavaScriptThrowable`'s `code`.
@JavaScriptActor
private func makeRejectionErrorValue(from error: any Error, in runtime: JavaScriptRuntime) -> facebook.jsi.Value {
  let jsiRuntime = runtime.pointee
  if let jsError = error as? JavaScriptError, jsError.belongs(to: runtime) {
    return jsError.toJSIValue(in: jsiRuntime)
  }
  if let cppError = error as? expo.CppError {
    return cppError.asValue(jsiRuntime)
  }
  if let throwable = error as? JavaScriptThrowable {
    var result = facebook.jsi.Value.undefined()
    let code = throwable.code
    if code.isEmpty {
      throwable.message.withJSIUTF8 { msgUtf8, msgLen in
        result = expo.createErrorValue(jsiRuntime, msgUtf8, msgLen)
      }
    } else {
      let commonValues = runtime.commonValues
      throwable.message.withJSIUTF8 { msgUtf8, msgLen in
        code.withJSIUTF8 { codeUtf8, codeLen in
          result = expo.createErrorValueWithCode(
            jsiRuntime,
            msgUtf8,
            msgLen,
            commonValues.codePropName.pointee,
            codeUtf8,
            codeLen
          )
        }
      }
    }
    return result
  }
  var result = facebook.jsi.Value.undefined()
  String(describing: error).withJSIUTF8 { msgUtf8, msgLen in
    result = expo.createErrorValue(jsiRuntime, msgUtf8, msgLen)
  }
  return result
}

extension JavaScriptRuntime {
  /// Invokes `new Promise(executor)` using a cached native `HostFunction` executor that writes the
  /// engine's `resolve` and `reject` functions straight into the out-parameters.
  @JavaScriptActor
  fileprivate func createDeferredPromiseTriple(
    promiseOut: UnsafeMutablePointer<facebook.jsi.Value>,
    resolveOut: UnsafeMutablePointer<facebook.jsi.Value>,
    rejectOut: UnsafeMutablePointer<facebook.jsi.Value>
  ) throws {
    let commonValues = self.commonValues
    let makeExecutor = {
      return JavaScriptValue(self, expo.createDeferredPromiseExecutor(self.pointee))
    }
    try commonValues.withDeferredPromiseExecutor(makeExecutor) { (executor: borrowing JavaScriptValue) in
      try throwCppErrorUnlessSucceeded(
        expo.createDeferredPromiseTriple(
          self.pointee,
          commonValues.promisePropName.pointee,
          executor.pointee,
          promiseOut,
          resolveOut,
          rejectOut
        ),
        in: self.handle
      )
    }
  }
}
