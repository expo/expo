// Copyright 2022-present 650 Industries. All rights reserved.

@_spi(Internal) import ExpoModulesJSI
import os

/**
 An object that dispatches native events.

 A view has one for each event, and the view system installs its handler. A module and a shared object have one for all
 their events, `_eventDispatcher`: `_dispatch(_:_:)` and its variants send an event with the given name to the listeners of
 their JavaScript object.
 */
public final class EventDispatcher: @unchecked Sendable {
  /**
   Type of the event dispatcher handler.
   - Note: It must be marked as `@convention(block)` as long as we support Objective-C views and thus need to use `setValue(_:forKey:)`.
   */
  internal typealias Handler = @convention(block) ([String: Any]) -> Void

  /**
   A custom name of the dispatching event. The default name is usually a name of the property holding the dispatcher.
   */
  internal var customName: String?

  /**
   A function that is invoked to dispatch the event, no-op by default.
   Something that manages the events should override it.
   */
  internal var handler: Handler?

  public var onEventSent: (([String: Any]) -> Void)?

  /// What the events of a module or a shared object go to. Core sets it when the module or the shared object gets its
  /// JavaScript object and clears it when they part. Use it only under the lock of this dispatcher (`withLock`).
  private var target: EventTarget? = nil

  /// Whether an event without a target is dropped without a warning. A module has a target only while it has a
  /// JavaScript object, and a module without one has no listeners.
  private let isForModule: Bool

  /**
   Default initializer of the event dispatcher. Provide a custom name if you want the dispatcher
   to refer to an event with different name than the property holding the dispatcher.
   */
  public init(_ customName: String? = nil) {
    self.customName = customName
    self.isForModule = false
  }

  /// Creates the dispatcher of a module or a shared object.
  internal init(forModule isForModule: Bool) {
    self.isForModule = isForModule
  }

  // MARK: - Calling as function

  /**
   Dispatches the event with the given dictionary as a payload.
   */
  public func callAsFunction(_ payload: [String: Any]) {
    handler?(payload)
    onEventSent?(payload)
  }

  /**
   Dispatches the event with the given record as a payload.
   */
  public func callAsFunction(_ payload: Record) {
    handler?(payload.toDictionary())
    onEventSent?(payload.toDictionary())
  }

  /**
   Dispatches the event with an empty payload.
   */
  public func callAsFunction() {
    handler?([:])
    onEventSent?([:])
  }
}

// MARK: - Events of modules and shared objects

extension EventDispatcher {
  /// Schedules an event with the given name to be sent to the listeners of the JavaScript object.
  @inlinable
  public func _dispatch(_ event: String) {
    _dispatch(event, JavaScriptUndefined())
  }

  /// Schedules an event with the given name and payload to be sent to the listeners of the JavaScript object. A shared
  /// object also sends the event to its listeners in the other runtimes, converting the payload in each of them.
  @inlinable
  public func _dispatch<P: JavaScriptEncodable>(_ event: String, _ payload: sending P) {
    // Inlinable, so `P` and the scheduled closure specialize in the caller's module. Unspecialized, the payload is
    // boxed and `P.encode` goes through the witness table on every event. The non-generic parts are calls into this
    // module.
    guard let target = eventTarget(forEvent: event) else {
      return
    }
    if target.isInManyRuntimes {
      let sharedPayload = SharedEventPayload(payload)
      target.dispatchToAllRuntimes(event: event, payloadType: P.self) { runtime in
        return try P.encode(sharedPayload.value, in: runtime)
      }
      return
    }
    target.schedule { runtime in
      let jsPayload: JavaScriptValue
      do {
        jsPayload = try P.encode(payload, in: runtime)
      } catch {
        warnPayloadNotEncoded(event: event, payloadType: P.self, error: error)
        return
      }
      target.dispatch(event: event, payload: jsPayload, in: runtime)
    }
  }

  /// Schedules an event with the given name and payload, converting the payload with `encode`, which writes it into a
  /// slot like `JavaScriptEncodable.encode(_:into:in:)`. It is for payload types that can't conform to
  /// `JavaScriptEncodable`, such as tuples.
  @inlinable
  public func _dispatch<P>(
    _ event: String,
    _ payload: sending P,
    encode: @escaping @JavaScriptActor @Sendable (P, borrowing JavaScriptValue.Slot, borrowing JavaScriptRuntime) throws
      -> Void
  ) {
    guard let target = eventTarget(forEvent: event) else {
      return
    }
    if target.isInManyRuntimes {
      let sharedPayload = SharedEventPayload(payload)
      target.dispatchToAllRuntimes(event: event, payloadType: P.self) { runtime in
        return try JavaScriptValue.encoding(in: runtime) { slot in
          try encode(sharedPayload.value, slot, runtime)
        }
      }
      return
    }
    target.schedule { runtime in
      let jsPayload: JavaScriptValue
      do {
        jsPayload = try JavaScriptValue.encoding(in: runtime) { slot in
          try encode(payload, slot, runtime)
        }
      } catch {
        warnPayloadNotEncoded(event: event, payloadType: P.self, error: error)
        return
      }
      target.dispatch(event: event, payload: jsPayload, in: runtime)
    }
  }

  /// Sends an event with the given name. On the JavaScript thread, the listeners run before this function returns; on
  /// any other thread, the event is scheduled, the same as with `_dispatch`. It never blocks.
  @inlinable
  public func _dispatchInline(_ event: String) {
    _dispatchInline(event, JavaScriptUndefined())
  }

  /// Sends an event with the given name and payload. On the JavaScript thread, the payload is converted and the
  /// listeners run before this function returns; on any other thread, the event is scheduled, the same as with
  /// `_dispatch`. It never blocks.
  ///
  /// Listeners that run inline can call back into the emitter before this function returns, so dispatch after the
  /// emitter's state is up to date. On the JavaScript thread, the event can reach the listeners before events that
  /// `_dispatch` scheduled earlier. An event sent before the emitter is paired with its JavaScript object, for example
  /// from a shared object's initializer, is dropped. Only the listeners in the main runtime get the event.
  @inlinable
  public func _dispatchInline<P: JavaScriptEncodable & ~Copyable>(_ event: String, _ payload: consuming sending P) {
    _dispatchInline(event, payload) { payload, slot, runtime in
      try P.encode(payload, into: slot, in: runtime)
    }
  }

  /// Sends an event like `_dispatchInline(_:_:)`, converting the payload with `encode`. It is for payload types that
  /// can't conform to `JavaScriptEncodable`, such as tuples.
  @inlinable
  public func _dispatchInline<P: ~Copyable>(
    _ event: String,
    _ payload: consuming sending P,
    encode: @escaping @JavaScriptActor @Sendable (consuming P, borrowing JavaScriptValue.Slot, borrowing JavaScriptRuntime)
      throws -> Void
  ) {
    guard let target = eventTarget(forEvent: event) else {
      return
    }
    var payload: P? = payload
    if let runtime = target.unretainedRuntimeIfOnJavaScriptThread() {
      // Sends right away, without the closure and the box that scheduling needs. The runtime outlives a synchronous
      // call on its JavaScript thread, so it's borrowed without a retain.
      JavaScriptActor.assumeIsolated {
        runtime._withUnsafeGuaranteedRef { runtime in
          target.dispatch(event: event, payload: &payload, encode: encode, in: runtime)
        }
      }
      return
    }
    // An escaping closure can't consume a captured non-copyable value, so the payload moves into a box.
    let box = EventPayloadBox(payload)

    target.schedule { runtime in
      target.dispatch(event: event, payload: &box.value, encode: encode, in: runtime)
    }
  }

  /// Sends an event with the given name. The listeners run before this function returns, on any thread: a call from
  /// another thread blocks until the JavaScript thread runs them.
  @available(*, noasync)
  @inlinable
  public func _dispatchBlocking(_ event: String) {
    _dispatchBlocking(event, JavaScriptUndefined())
  }

  /// Sends an event with the given name and payload. The payload is converted and the listeners run before this
  /// function returns, on any thread: on the JavaScript thread they run inline, and a call from another thread blocks
  /// until the JavaScript thread runs them.
  ///
  /// A call from another thread waits for the task that the JavaScript thread is running, so a call from the main
  /// thread freezes the UI while the JavaScript thread is busy, for example while it loads the bundle. It deadlocks
  /// when the JavaScript thread is waiting for the calling thread, for example when a synchronous function waits for
  /// the main thread with `DispatchQueue.main.sync` while the main thread dispatches. The event is scheduled with
  /// immediate priority, so it can reach the listeners before events that `_dispatch` scheduled earlier. Use
  /// `_dispatchInline(_:_:)` when the caller doesn't need to wait. Only the listeners in the main runtime get the event.
  ///
  /// `noasync` covers direct calls only. An `@Event(.blocking)` property reaches this method from the closure it
  /// returns, so calling the property from an `async` function compiles and blocks a thread of the cooperative pool.
  @available(*, noasync)
  @inlinable
  public func _dispatchBlocking<P: JavaScriptEncodable & ~Copyable>(_ event: String, _ payload: consuming sending P) {
    _dispatchBlocking(event, payload) { payload, slot, runtime in
      try P.encode(payload, into: slot, in: runtime)
    }
  }

  /// Sends an event like `_dispatchBlocking(_:_:)`, converting the payload with `encode`. It is for payload types that
  /// can't conform to `JavaScriptEncodable`, such as tuples.
  @available(*, noasync)
  @inlinable
  public func _dispatchBlocking<P: ~Copyable>(
    _ event: String,
    _ payload: consuming sending P,
    encode: @escaping @JavaScriptActor @Sendable (consuming P, borrowing JavaScriptValue.Slot, borrowing JavaScriptRuntime)
      throws -> Void
  ) {
    guard let target = eventTarget(forEvent: event) else {
      return
    }
    var payload: P? = payload
    if let runtime = target.unretainedRuntimeIfOnJavaScriptThread() {
      // See the note in `_dispatchInline(_:_:encode:)` above.
      JavaScriptActor.assumeIsolated {
        runtime._withUnsafeGuaranteedRef { runtime in
          target.dispatch(event: event, payload: &payload, encode: encode, in: runtime)
        }
      }
      return
    }
    // See the note in `_dispatchInline(_:_:encode:)` above.
    let box = EventPayloadBox(payload)

    target.execute(event: event) { runtime in
      target.dispatch(event: event, payload: &box.value, encode: encode, in: runtime)
    }
  }

  /// Schedules an event with a payload that is already a value of the main runtime. Only the listeners in the main
  /// runtime get the event.
  internal func _dispatch(_ event: String, javaScriptValue payload: consuming JavaScriptValue) {
    guard let target = eventTarget(forEvent: event) else {
      return
    }
    // The payload is moved into a `JavaScriptRef` so the scheduled closure can capture it.
    let payload = payload.ref()

    target.schedule { runtime in
      // The event is dispatched once, so the payload can be moved out of the ref.
      guard let payload = payload.take() else {
        return
      }
      target.dispatch(event: event, payload: payload, in: runtime)
    }
  }

  /// Schedules an event with a payload that converts dynamically, for example a dictionary. Only the listeners in the
  /// main runtime get the event: the conversions of these payloads create some values in the main runtime, whichever
  /// runtime they are given.
  internal func _dispatch<P: AnyArgument>(_ event: String, dynamicPayload payload: sending P) {
    guard let target = eventTarget(forEvent: event) else {
      return
    }
    target.schedule { runtime in
      guard let appContext = target.appContext else {
        return
      }
      let jsPayload: JavaScriptValue
      do {
        jsPayload = try (~P.self).castToJS(payload, appContext: appContext, in: runtime)
      } catch {
        warnPayloadNotEncoded(event: event, payloadType: P.self, error: error)
        return
      }
      target.dispatch(event: event, payload: jsPayload, in: runtime)
    }
  }

  /// The target of an event sent now, or `nil` when the event is dropped. Logs a warning when a shared object isn't
  /// paired or the runtime has been lost.
  @usableFromInline
  internal func eventTarget(forEvent event: String) -> EventTargetReference? {
    let lookup: EventTargetLookup = withLock {
      switch target {
      case .some(.module(let nativeState)):
        // The listening runtimes of the native state are behind this lock too.
        let kind: EventTargetReference.Kind = nativeState.hasListeningRuntimesUnderLock ? .moduleInManyRuntimes : .module
        return .found(EventTargetReference(object: nativeState, scheduler: nativeState.scheduler, kind: kind))
      case .some(.sharedObject(let nativeState)):
        guard let scheduler = nativeState.mainRuntimeScheduler else {
          return .runtimeLost(emitterType: type(of: nativeState.native))
        }
        // The listening runtimes of the native state are behind this lock too.
        let kind: EventTargetReference.Kind =
          nativeState.hasListeningRuntimesUnderLock ? .sharedObjectInManyRuntimes : .sharedObject
        return .found(EventTargetReference(object: nativeState, scheduler: scheduler, kind: kind))
      case .none:
        return .missing
      }
    }
    switch lookup {
    case .found(let reference):
      return reference
    case .runtimeLost(let emitterType):
      warnRuntimeLost(event: event, emitterType: emitterType)
      return nil
    case .missing:
      if !isForModule {
        warnEventTargetLost(event: event)
      }
      return nil
    }
  }

  // MARK: - Targets

  /// Sends the events of the module to the listeners of the JavaScript objects that have the given native state: the
  /// module object of the main runtime, and of each attached runtime that has listeners. The native state keeps the
  /// module object of the main runtime, so the holder ends the target with `endModuleTarget(holderId:)` before that
  /// runtime is destroyed or when the registry drops the holder.
  internal func setModuleTarget(_ nativeState: ModuleEventEmitterNativeState) {
    replaceTarget(with: .module(nativeState))
  }

  /// Stops sending the events of the module to the native state that the holder with the given ID made, unless the
  /// target is another native state already.
  internal func endModuleTarget(holderId: UInt64) {
    let oldTarget: EventTarget? = withLock {
      guard moduleNativeStateUnderLock?.holderId == holderId else {
        return nil
      }
      return target.take()
    }
    // The old target can be deallocated here, so it is released after the lock is unlocked.
    _ = consume oldTarget
  }

  /// The native state that the events of the module go to, or `nil` when the module has no module object.
  internal var moduleNativeState: ModuleEventEmitterNativeState? {
    return withLock {
      return moduleNativeStateUnderLock
    }
  }

  /// The native state that the shared object is paired with, or `nil` when it isn't paired.
  internal var sharedObjectNativeState: SharedObjectNativeState? {
    return withLock {
      return sharedObjectNativeStateUnderLock
    }
  }

  /// Pairs the shared object with the native state: sends the events to its listeners, on the main runtime. The native
  /// state owns the shared object, which owns this dispatcher, so the registry ends the pair with
  /// `endSharedObjectPairing(with:)`.
  internal func pairSharedObject(with nativeState: SharedObjectNativeState) {
    replaceTarget(with: .sharedObject(nativeState))
  }

  /// Ends the pair with the native state, unless the shared object was paired with another native state already.
  /// Returns the reference to the native state that the pair held, so the caller can release it after it unlocks its
  /// own locks.
  internal func endSharedObjectPairing(with nativeState: SharedObjectNativeState) -> SharedObjectNativeState? {
    let oldTarget: EventTarget? = withLock {
      guard sharedObjectNativeStateUnderLock === nativeState else {
        return nil
      }
      return target.take()
    }
    switch consume oldTarget {
    case .some(.sharedObject(let nativeState)):
      return nativeState
    case .some(.module):
      return nil
    case .none:
      return nil
    }
  }

  /// Replaces the target. The old target can be deallocated, so it is released after the lock is unlocked.
  private func replaceTarget(with newTarget: consuming EventTarget) {
    var replacement: EventTarget? = consume newTarget
    withLock {
      swap(&target, &replacement)
    }
    _ = consume replacement
  }

  /// The native state of the module target. Use it only under the lock. A `switch` borrows the target, while `if case`
  /// would consume it, which a stored property of a class doesn't allow.
  private var moduleNativeStateUnderLock: ModuleEventEmitterNativeState? {
    switch target {
    case .some(.module(let nativeState)):
      return nativeState
    case .some(.sharedObject):
      return nil
    case .none:
      return nil
    }
  }

  /// The native state of the shared object target. Use it only under the lock.
  private var sharedObjectNativeStateUnderLock: SharedObjectNativeState? {
    switch target {
    case .some(.sharedObject(let nativeState)):
      return nativeState
    case .some(.module):
      return nil
    case .none:
      return nil
    }
  }

  /// Runs `body` under the lock of this dispatcher. It guards the target, and the listening runtimes of the native
  /// state of the target.
  internal func withLock<R: ~Copyable>(_ body: () -> R) -> R {
    return EventDispatcherLock.withLock(for: self, body)
  }
}

/// The result of reading the target of a dispatcher under its lock. The warnings are logged after the lock is unlocked.
private enum EventTargetLookup {
  case found(EventTargetReference)
  case runtimeLost(emitterType: Any.Type)
  case missing
}

/// What an event dispatcher of a module or a shared object sends events to. Non-copyable, so a target is only moved:
/// a copy would retain and release its references, also under the locks that end a pair.
internal enum EventTarget: ~Copyable {
  /// The native state of the module objects of a module. It keeps the scheduler of the main runtime.
  case module(ModuleEventEmitterNativeState)

  /// The native state of a paired shared object. It keeps the scheduler of the main runtime.
  case sharedObject(SharedObjectNativeState)
}

/// What the scheduled closures of a dispatcher keep to reach the JavaScript object, captured by value, so it is stored
/// in the closure context without an allocation of its own.
///
/// It never keeps the emitter itself alive. An emitter can emit from its `deinit`, for example a shared object that
/// stops its work there, and a strong reference to it that outlives `deinit` crashes. Both are reached through the
/// native state of their JavaScript objects. The native state of a shared object owns it, and the registry ends the
/// target before the shared object can be in `deinit`. The native state of a module keeps the module weakly.
///
/// Frozen, because with library evolution inlinable code can't create a value of a type whose layout isn't fixed. The
/// objects are typed as `AnyObject`, because declarations that inlinable code uses can't name an SPI type or an
/// internal type.
@frozen
@usableFromInline
internal struct EventTargetReference: @unchecked Sendable {
  @frozen
  @usableFromInline
  internal enum Kind {
    case module
    case sharedObject
    /// A shared object that has listeners in runtimes other than the main runtime too.
    case sharedObjectInManyRuntimes
    /// A module that has listeners in runtimes other than the main runtime too. Keep it last: inlined code in other
    /// binaries compares the tags of the cases above.
    case moduleInManyRuntimes
  }

  /// A `ModuleEventEmitterNativeState` or a `SharedObjectNativeState`.
  @usableFromInline
  internal let object: AnyObject

  /// The `JavaScriptRuntime.Scheduler` of the runtime that the JavaScript object is in.
  @usableFromInline
  internal let scheduler: AnyObject

  @usableFromInline
  internal let kind: Kind

  internal init(object: AnyObject, scheduler: JavaScriptRuntime.Scheduler, kind: Kind) {
    self.object = object
    self.scheduler = scheduler
    self.kind = kind
  }

  /// Whether the emitter has listeners in runtimes other than the main runtime too.
  @inlinable
  internal var isInManyRuntimes: Bool {
    return kind == .moduleInManyRuntimes || kind == .sharedObjectInManyRuntimes
  }

  private var runtimeScheduler: JavaScriptRuntime.Scheduler {
    return unsafeDowncast(scheduler, to: JavaScriptRuntime.Scheduler.self)
  }

  /// Schedules `body` on the JavaScript thread. It is dropped when the runtime is gone.
  @usableFromInline
  internal func schedule(_ body: @escaping @JavaScriptActor (JavaScriptRuntime) -> Void) {
    runtimeScheduler.schedule(body)
  }

  /// Runs `body` on the JavaScript thread and waits until it returns. Logs a warning when the runtime is gone.
  @available(*, noasync)
  @usableFromInline
  internal func execute(event: String, _ body: @escaping @JavaScriptActor (JavaScriptRuntime) -> Void) {
    do {
      try runtimeScheduler.execute(body)
    } catch {
      warnRuntimeLost(event: event, emitterType: emitterType)
    }
  }

  /// The runtime, not retained, when called on its JavaScript thread, or `nil` on any other thread or when the runtime
  /// is gone. A scheduled event is dropped when the runtime is gone.
  @usableFromInline
  internal func unretainedRuntimeIfOnJavaScriptThread() -> Unmanaged<JavaScriptRuntime>? {
    return try? runtimeScheduler.unretainedLiveRuntimeIfOnJavaScriptThread()
  }

  /// The type of the module or the shared object, for warnings.
  internal var emitterType: Any.Type {
    switch kind {
    case .module, .moduleInManyRuntimes:
      return unsafeDowncast(object, to: ModuleEventEmitterNativeState.self).moduleType
    case .sharedObject, .sharedObjectInManyRuntimes:
      return type(of: unsafeDowncast(object, to: SharedObjectNativeState.self).native)
    }
  }

  /// The app context of the module or the shared object.
  internal var appContext: AppContext? {
    switch kind {
    case .module, .moduleInManyRuntimes:
      return unsafeDowncast(object, to: ModuleEventEmitterNativeState.self).appContext
    case .sharedObject, .sharedObjectInManyRuntimes:
      return unsafeDowncast(object, to: SharedObjectNativeState.self).native.appContext
    }
  }

  /// Sends a converted event payload to the listeners in the main runtime.
  @JavaScriptActor
  @usableFromInline
  internal func dispatch(event: String, payload: borrowing JavaScriptValue, in runtime: JavaScriptRuntime) {
    switch kind {
    case .module, .moduleInManyRuntimes:
      unsafeDowncast(object, to: ModuleEventEmitterNativeState.self).dispatchEvent(event: event, payload: payload, in: runtime)
    case .sharedObject, .sharedObjectInManyRuntimes:
      unsafeDowncast(object, to: SharedObjectNativeState.self).dispatchEvent(event: event, payload: payload, in: runtime)
    }
  }

  /// Takes the payload out of `payload`, converts it with `encode` and sends it to the listeners in the main runtime.
  /// Logs a warning when the conversion fails.
  @JavaScriptActor
  @inlinable
  internal func dispatch<P: ~Copyable>(
    event: String,
    payload: inout P?,
    encode: (consuming P, borrowing JavaScriptValue.Slot, borrowing JavaScriptRuntime) throws -> Void,
    in runtime: JavaScriptRuntime
  ) {
    guard let jsPayload = encodeEventPayload(event: event, payload: &payload, encode: encode, in: runtime) else {
      return
    }
    dispatch(event: event, payload: jsPayload, in: runtime)
  }

  /// Sends an event to the listeners of a module or a shared object in all runtimes, on the thread of each runtime: the
  /// main runtime and the other runtimes that have listeners. `encode` converts the payload in a runtime, in another
  /// runtime only when the event has listeners there.
  @usableFromInline
  internal func dispatchToAllRuntimes(
    event: String,
    payloadType: Any.Type,
    encode: @escaping @JavaScriptActor @Sendable (JavaScriptRuntime) throws -> JavaScriptValue
  ) {
    let nativeState = unsafeDowncast(object, to: EventEmitterNativeState.self)
    for scheduler in nativeState.listeningRuntimeSchedulers() {
      scheduler.schedule { runtime in
        do {
          try nativeState.dispatchEvent(event: event, inOtherRuntime: runtime) {
            return try encode(runtime)
          }
        } catch {
          warnPayloadNotEncoded(event: event, payloadType: payloadType, error: error)
        }
      }
    }
    runtimeScheduler.schedule { runtime in
      let payload: JavaScriptValue
      do {
        payload = try encode(runtime)
      } catch {
        warnPayloadNotEncoded(event: event, payloadType: payloadType, error: error)
        return
      }
      self.dispatch(event: event, payload: payload, in: runtime)
    }
  }
}

/// The locks of event dispatchers, picked by the address of the dispatcher. A lock of its own would cost an allocation
/// for every shared object. A lock is never held while another one is taken, so two dispatchers that share a lock can't
/// deadlock.
internal enum EventDispatcherLock {
  private static let count = 64

  // The locks are never deallocated, and an `os_unfair_lock` is safe to use from any thread.
  private nonisolated(unsafe) static let locks: UnsafeMutablePointer<os_unfair_lock> = {
    let locks = UnsafeMutablePointer<os_unfair_lock>.allocate(capacity: count)
    locks.initialize(repeating: os_unfair_lock(), count: count)
    return locks
  }()

  static func withLock<R: ~Copyable>(for dispatcher: EventDispatcher, _ body: () -> R) -> R {
    // Objects are aligned to 16 bytes, so the low bits of the address are always zero.
    let index = Int(truncatingIfNeeded: UInt(bitPattern: ObjectIdentifier(dispatcher)) >> 4) & (count - 1)
    let lock = locks + index
    os_unfair_lock_lock(lock)
    defer {
      os_unfair_lock_unlock(lock)
    }
    return body()
  }
}

/**
 Installs convenient event dispatchers for the given event and view.
 The provided handler can be specific to Paper or Fabric.
 */
internal func installEventDispatcher<ViewType>(forEvent eventName: String, onView view: ViewType, handler: @escaping EventDispatcher.Handler) {
  if let eventDispatcher = findEventDispatcher(forEvent: eventName, onView: view) {
    eventDispatcher.handler = handler
  } else if let view = view as? UIView, view.responds(to: Selector(eventName)) {
    // This is to handle events in legacy views written in Objective-C.
    // Note that the property should be of type EXDirectEventBlock.
    view.setValue(handler, forKey: eventName)
  } else {
    log.warn("Couldn't find the property for event '\(eventName)' in '\(type(of: view))' class")
  }
}

/**
 Positions of `EventDispatcher` properties among the `Mirror` children of a view, by the view type and the event name.
 */
internal let eventDispatcherIndices = Mutex<[ObjectIdentifier: [String: Int]]>([:])

/**
 Finds the view's property that is of type `EventDispatcher` and refers to the given event name.
 */
private func findEventDispatcher<ViewType>(forEvent eventName: String, onView view: ViewType) -> EventDispatcher? {
  let children = Mirror(reflecting: view).children
  let viewTypeId = ObjectIdentifier(type(of: view))

  // The search below reads each child before the match. All views of a type have the same stored properties,
  // so first read only the child at the position that the search found for an earlier view.
  // That child must pass the same check, so a wrong position only costs a search.
  if let index = eventDispatcherIndices.withLock({ $0[viewTypeId]?[eventName] }), index < children.count {
    let child = children[children.index(children.startIndex, offsetBy: index)]
    if isEventDispatcherWithName(child, eventName) {
      return child.value as? EventDispatcher
    }
  }
  for (index, child) in children.enumerated() where isEventDispatcherWithName(child, eventName) {
    eventDispatcherIndices.withLock { $0[viewTypeId, default: [:]][eventName] = index }
    return child.value as? EventDispatcher
  }
  return nil
}

/**
 Checks whether the mirror child refers to the event dispatcher with the given event name.
 */
internal func isEventDispatcherWithName(_ mirrorChild: Mirror.Child, _ eventName: String) -> Bool {
  guard let eventDispatcher = mirrorChild.value as? EventDispatcher else {
    return false
  }
  return eventDispatcher.customName != nil ? eventDispatcher.customName == eventName : mirrorChild.label == eventName
}
