// Copyright 2024-present 650 Industries. All rights reserved.

@_spi(Internal) import ExpoModulesJSI

/**
 A protocol for native objects that have an associated JavaScript object capable of receiving events.
 Conformers only need to provide the JavaScript object to send events to - the `emit` overloads that
 schedule onto the runtime, convert payloads and dispatch to JS are provided by the extension below.
 */
public protocol EventEmitter: AnyObject {
  /**
   An app context for which the emitter was created.
   */
  var appContext: AppContext? { get }

  /**
   Lends the JavaScript object the events should be emitted to for the duration of `body`. Called on
   the JS thread right before dispatching, so it reflects the object's current association with the JS
   runtime. Returns `nil` without invoking `body` when the emitter is not associated with a JS object -
   the object is non-copyable, so it can only be borrowed, never handed out.
   */
  @JavaScriptActor
  func withEventTarget<R>(_ body: (borrowing JavaScriptObject) throws -> R) rethrows -> R?
}

public extension EventEmitter {
  /**
   Schedules an event with the given name to be emitted to the associated JavaScript object.
   */
  @inlinable
  func emit(event: String) {
    emit(event: event, payload: JavaScriptUndefined())
  }

  /**
   Schedules an event with the given name and a pre-converted JavaScript payload to be emitted
   to the associated JavaScript object. This is the lowest-level emit overload - use it when the
   value is already a `JavaScriptValue` to skip the native-to-JS conversion step.

   The payload is a value of the main runtime, so only the listeners in the main runtime get the event.
   */
  func emit(event: String, payload: consuming JavaScriptValue) {
    if let eventDispatcher = ownEventDispatcher {
      eventDispatcher._dispatch(event, javaScriptValue: payload)
      return
    }
    guard let runtime = eventRuntime(forEvent: event) else {
      return
    }
    // The emitter is not necessarily `Sendable` - some modules hold non-sendable state — so we can't let
    // the compiler send `self` into the `@JavaScriptActor` region. Wrapping it in an `@unchecked Sendable`
    // reference is safe here because the scheduled closure only reaches the JS object through it.
    let emitter = WeakEventEmitterReference(value: self)
    // The payload is moved into a `JavaScriptRef` so the scheduled closure can capture it.
    let payload = payload.ref()

    runtime.schedule {
      // The event is dispatched once, so the payload can be moved out of the ref.
      guard let payload = payload.take() else {
        return
      }
      dispatchEvent(event: event, payload: payload, from: emitter, in: runtime)
    }
  }

  /**
   Schedules an event with the given name and payload to be emitted to the associated JavaScript object.
   A shared object also sends the event to its listeners in the other runtimes, converting the payload in each of them.
   */
  @inlinable
  func emit<P: JavaScriptEncodable>(event: String, payload: sending P) {
    // Inlinable, so `P` and the scheduled closure specialize in the caller's module. Unspecialized, the
    // payload is boxed and `P.encode` goes through the witness table on every event. The non-generic
    // parts are calls into this module.
    if let eventDispatcher = ownEventDispatcher {
      eventDispatcher._dispatch(event, payload)
      return
    }
    guard let runtime = eventRuntime(forEvent: event) else {
      return
    }
    // See the note in `emit(event:payload:)` above.
    let emitter = WeakEventEmitterReference(value: self)
    runtime.schedule {
      let jsPayload: JavaScriptValue
      do {
        jsPayload = try P.encode(payload, in: runtime)
      } catch {
        warnPayloadNotEncoded(event: event, payloadType: P.self, error: error)
        return
      }
      dispatchEvent(event: event, payload: jsPayload, from: emitter, in: runtime)
    }
  }

  /// Schedules an event with the given name and payload to be emitted to the associated JavaScript object,
  /// converting the payload with `encode`, which writes it into a slot like
  /// `JavaScriptEncodable.encode(_:into:in:)`. The `@Event` macro uses it for payload types that can't
  /// conform to `JavaScriptEncodable`, such as tuples.
  @inlinable
  func emit<P>(
    event: String,
    payload: sending P,
    encode: @escaping @JavaScriptActor @Sendable (P, borrowing JavaScriptValue.Slot, borrowing JavaScriptRuntime) throws
      -> Void
  ) {
    if let eventDispatcher = ownEventDispatcher {
      eventDispatcher._dispatch(event, payload, encode: encode)
      return
    }
    guard let runtime = eventRuntime(forEvent: event) else {
      return
    }
    // See the note in `emit(event:payload:)` above.
    let emitter = WeakEventEmitterReference(value: self)
    runtime.schedule {
      let jsPayload: JavaScriptValue
      do {
        jsPayload = try JavaScriptValue.encoding(in: runtime) { slot in
          try encode(payload, slot, runtime)
        }
      } catch {
        warnPayloadNotEncoded(event: event, payloadType: P.self, error: error)
        return
      }
      dispatchEvent(event: event, payload: jsPayload, from: emitter, in: runtime)
    }
  }

  /**
   Schedules an event with the given name and payload to be emitted to the associated JavaScript object.
   Payloads that are `JavaScriptEncodable` use the `emit(event:payload:)` overload for them, which converts
   them statically.

   Only the listeners in the main runtime get the event: the conversions of these payloads create some values in the
   main runtime, whichever runtime they are given.
   */
  @_disfavoredOverload
  func emit<P: AnyArgument>(event: String, payload: sending P) {
    if let eventDispatcher = ownEventDispatcher {
      eventDispatcher._dispatch(event, dynamicPayload: payload)
      return
    }
    guard let appContext, let runtime = try? appContext.runtime else {
      warnRuntimeLost(event: event, emitterType: type(of: self))
      return
    }
    // See the note in `emit(event:payload:)` above.
    let emitter = WeakEventEmitterReference(value: self)

    runtime.schedule { [weak appContext] in
      guard let appContext else {
        return
      }
      let jsPayload: JavaScriptValue
      do {
        jsPayload = try (~P.self).castToJS(payload, appContext: appContext, in: runtime)
      } catch {
        warnPayloadNotEncoded(event: event, payloadType: P.self, error: error)
        return
      }
      dispatchEvent(event: event, payload: jsPayload, from: emitter, in: runtime)
    }
  }
}

public extension EventEmitter {
  /// Emits an event with the given name to the associated JavaScript object. On the JavaScript thread,
  /// the listeners run before this function returns; on any other thread, the event is scheduled, the
  /// same as with `emit`. It never blocks. The `@Event(.inline)` macro calls it.
  @inlinable
  func emitInline(event: String) {
    emitInline(event: event, payload: JavaScriptUndefined())
  }

  /// Emits an event with the given name and payload to the associated JavaScript object. On the
  /// JavaScript thread, the payload is converted and the listeners run before this function returns; on
  /// any other thread, the event is scheduled, the same as with `emit`. It never blocks.
  ///
  /// Listeners that run inline can call back into the emitter before this function returns, so emit
  /// after the emitter's state is up to date. On the JavaScript thread, the event can reach the
  /// listeners before events that `emit` scheduled earlier. An event emitted before the emitter is paired
  /// with its JavaScript object, for example from a shared object's initializer, is dropped. Only the
  /// listeners in the main runtime get the event.
  @inlinable
  func emitInline<P: JavaScriptEncodable & ~Copyable>(event: String, payload: consuming sending P) {
    emitInline(event: event, payload: payload) { payload, slot, runtime in
      try P.encode(payload, into: slot, in: runtime)
    }
  }

  /// Emits an event like `emitInline(event:payload:)`, converting the payload with `encode`. The
  /// `@Event(.inline)` macro uses it for payload types that can't conform to `JavaScriptEncodable`, such
  /// as tuples.
  @inlinable
  func emitInline<P: ~Copyable>(
    event: String,
    payload: consuming sending P,
    encode: @escaping @JavaScriptActor @Sendable (consuming P, borrowing JavaScriptValue.Slot, borrowing JavaScriptRuntime)
      throws -> Void
  ) {
    if let eventDispatcher = ownEventDispatcher {
      eventDispatcher._dispatchInline(event, payload, encode: encode)
      return
    }
    guard let runtime = eventRuntime(forEvent: event) else {
      return
    }
    // See the note in `emit(event:payload:)` above.
    let emitter = WeakEventEmitterReference(value: self)
    var payload: P? = payload
    if runtime.isOnJavaScriptThread() {
      // Emits right away, without the closure and the box that scheduling needs.
      JavaScriptActor.assumeIsolated {
        emitEventNow(event: event, payload: &payload, encode: encode, from: emitter, in: runtime)
      }
      return
    }
    // An escaping closure can't consume a captured non-copyable value, so the payload moves into a box.
    let box = EventPayloadBox(payload)

    runtime.schedule {
      emitEventNow(event: event, payload: &box.value, encode: encode, from: emitter, in: runtime)
    }
  }

  /// Emits an event with the given name to the associated JavaScript object. The listeners run before
  /// this function returns, on any thread: a call from another thread blocks until the JavaScript thread
  /// runs them. The `@Event(.blocking)` macro calls it.
  @available(*, noasync)
  @inlinable
  func emitBlocking(event: String) {
    emitBlocking(event: event, payload: JavaScriptUndefined())
  }

  /// Emits an event with the given name and payload to the associated JavaScript object. The payload is
  /// converted and the listeners run before this function returns, on any thread: on the JavaScript
  /// thread they run inline, and a call from another thread blocks until the JavaScript thread runs them.
  ///
  /// A call from another thread waits for the task that the JavaScript thread is running, so a call from
  /// the main thread freezes the UI while the JavaScript thread is busy, for example while it loads the
  /// bundle. It deadlocks when the JavaScript thread is waiting for the calling thread, for example when
  /// a synchronous function waits for the main thread with `DispatchQueue.main.sync` while the main
  /// thread emits. The event is scheduled with immediate priority, so it can reach the listeners before
  /// events that `emit` scheduled earlier. Use `emitInline(event:payload:)` when the caller doesn't need
  /// to wait. Only the listeners in the main runtime get the event.
  ///
  /// `noasync` covers direct calls only. An `@Event(.blocking)` property calls this method from the
  /// closure it returns, so calling the property from an `async` function compiles and blocks a thread
  /// of the cooperative pool.
  @available(*, noasync)
  @inlinable
  func emitBlocking<P: JavaScriptEncodable & ~Copyable>(event: String, payload: consuming sending P) {
    emitBlocking(event: event, payload: payload) { payload, slot, runtime in
      try P.encode(payload, into: slot, in: runtime)
    }
  }

  /// Emits an event like `emitBlocking(event:payload:)`, converting the payload with `encode`. The
  /// `@Event(.blocking)` macro uses it for payload types that can't conform to `JavaScriptEncodable`,
  /// such as tuples.
  @available(*, noasync)
  @inlinable
  func emitBlocking<P: ~Copyable>(
    event: String,
    payload: consuming sending P,
    encode: @escaping @JavaScriptActor @Sendable (consuming P, borrowing JavaScriptValue.Slot, borrowing JavaScriptRuntime)
      throws -> Void
  ) {
    if let eventDispatcher = ownEventDispatcher {
      eventDispatcher._dispatchBlocking(event, payload, encode: encode)
      return
    }
    guard let runtime = eventRuntime(forEvent: event) else {
      return
    }
    // See the note in `emit(event:payload:)` above.
    let emitter = WeakEventEmitterReference(value: self)
    var payload: P? = payload
    if runtime.isOnJavaScriptThread() {
      // See the note in `emitInline(event:payload:encode:)` above.
      JavaScriptActor.assumeIsolated {
        emitEventNow(event: event, payload: &payload, encode: encode, from: emitter, in: runtime)
      }
      return
    }
    // See the note in `emitInline(event:payload:encode:)` above.
    let box = EventPayloadBox(payload)

    do {
      try runtime.execute {
        emitEventNow(event: event, payload: &box.value, encode: encode, from: emitter, in: runtime)
      }
    } catch {
      warnRuntimeLost(event: event, emitterType: type(of: self))
    }
  }
}

/// Holds an event payload until the JavaScript thread takes it, so a closure that escapes can carry a
/// non-copyable payload. The payload is taken once, on the JavaScript thread.
@usableFromInline
internal final class EventPayloadBox<P: ~Copyable>: @unchecked Sendable {
  @usableFromInline
  var value: P?

  // Not `@inlinable`: with library evolution, an inlinable initializer of a class must delegate to
  // another initializer.
  @usableFromInline
  init(_ value: consuming P?) {
    self.value = consume value
  }
}

/// Takes the payload out of `payload` and converts it with `encode`. Returns `nil` after logging a warning when the
/// conversion fails.
@JavaScriptActor
@inlinable
internal func encodeEventPayload<P: ~Copyable>(
  event: String,
  payload: inout P?,
  encode: (consuming P, borrowing JavaScriptValue.Slot, borrowing JavaScriptRuntime) throws -> Void,
  in runtime: JavaScriptRuntime
) -> JavaScriptValue? {
  guard payload != nil else {
    return nil
  }
  do {
    // A closure can't consume a captured non-copyable value, but it can take it out of an optional.
    return try JavaScriptValue.encoding(in: runtime) { slot in
      try encode(payload.take()!, slot, runtime)
    }
  } catch {
    warnNonCopyablePayloadNotEncoded(event: event, payloadType: P.self, error: error)
    return nil
  }
}

/// Takes the payload out of `payload`, converts it with `encode` and sends it to the JavaScript object of
/// the emitter. Logs a warning when the conversion fails.
@JavaScriptActor
@inlinable
internal func emitEventNow<P: ~Copyable>(
  event: String,
  payload: inout P?,
  encode: (consuming P, borrowing JavaScriptValue.Slot, borrowing JavaScriptRuntime) throws -> Void,
  from emitter: WeakEventEmitterReference,
  in runtime: JavaScriptRuntime
) {
  guard let jsPayload = encodeEventPayload(event: event, payload: &payload, encode: encode, in: runtime) else {
    return
  }
  dispatchEvent(event: event, payload: jsPayload, from: emitter, in: runtime)
}

/// A weak reference to an event emitter that is neither a shared object nor a module, which the scheduled `emit`
/// closures capture. It never keeps the emitter alive: an emitter can emit from its `deinit`, and a strong reference to
/// it that outlives `deinit` crashes. The weak reference is `nil` while the emitter is in `deinit`, and it is read only
/// at dispatch.
@frozen
@usableFromInline
internal struct WeakEventEmitterReference: @unchecked Sendable {
  @usableFromInline
  weak var value: (any EventEmitter)?

  @inlinable
  init(value: any EventEmitter) {
    self.value = value
  }
}

extension EventEmitter {
  /// The event dispatcher of a module or a shared object, or `nil` for any other emitter. Inlinable, so in an inlinable
  /// `emit` the kind of emitter is known at compile time.
  @inlinable
  internal var ownEventDispatcher: EventDispatcher? {
    if let module = self as? BaseModule {
      return module._eventDispatcher
    }
    if let sharedObject = self as? SharedObject {
      return sharedObject._eventDispatcher
    }
    return nil
  }
}

extension EventEmitter {
  /// The runtime to schedule an event on, or `nil` after logging a warning when it has been lost.
  @usableFromInline
  internal func eventRuntime(forEvent event: String) -> JavaScriptRuntime? {
    guard let appContext, let runtime = try? appContext.runtime else {
      warnRuntimeLost(event: event, emitterType: type(of: self))
      return nil
    }
    return runtime
  }
}

/// Logs that the runtime was lost before an event could be emitted.
@usableFromInline
internal func warnRuntimeLost(event: String, emitterType: Any.Type) {
  log.warn("Trying to send event '\(event)' to \(emitterType), but the JS runtime has been lost")
}

/// Logs that the payload of an event couldn't be converted, so the event is not emitted.
@usableFromInline
internal func warnPayloadNotEncoded(event: String, payloadType: Any.Type, error: any Error) {
  log.warn(
    "Failed to convert payload for event '\(event)' on \(payloadType); the event will not be emitted: \(error)"
  )
}

/// Logs that the payload of an event couldn't be converted, like `warnPayloadNotEncoded`, for a payload
/// type that may be non-copyable: such a metatype doesn't convert to `Any.Type`.
@usableFromInline
internal func warnNonCopyablePayloadNotEncoded(event: String, payloadType: any (~Copyable).Type, error: any Error) {
  log.warn(
    "Failed to convert payload for event '\(event)' on \(payloadType); the event will not be emitted: \(error)"
  )
}

/// Sends a pre-converted event payload to the JavaScript object of the given emitter. Logs a warning
/// when the emitter is no longer associated with a JavaScript object.
@JavaScriptActor
@usableFromInline
internal func dispatchEvent(
  event: String,
  payload: borrowing JavaScriptValue,
  from emitter: WeakEventEmitterReference,
  in runtime: JavaScriptRuntime
) {
  if let emitter = emitter.value {
    dispatchEventToTarget(event: event, payload: payload, from: emitter, in: runtime)
  } else {
    warnEventTargetLost(event: event)
  }
}

/// A payload that the closures of an event sent to several runtimes share. The closures encode it on the threads of
/// their runtimes at the same time, so encoding must only read it. Encoding a shared object pairs it with a JS object of
/// the runtime, which `SharedObjectRegistry.add` does under one lock.
@frozen
@usableFromInline
internal struct SharedEventPayload<P>: @unchecked Sendable {
  @usableFromInline
  let value: P

  @inlinable
  init(_ value: P) {
    self.value = value
  }
}

/// Sends a pre-converted event payload to the JavaScript object that `withEventTarget` of the emitter lends. Logs a
/// warning when the emitter is no longer associated with a JavaScript object.
@JavaScriptActor
@usableFromInline
internal func dispatchEventToTarget(
  event: String,
  payload: borrowing JavaScriptValue,
  from emitter: any EventEmitter,
  in runtime: JavaScriptRuntime
) {
  let dispatched = emitter.withEventTarget { target in
    dispatchEvent(event: event, payload: payload, to: target, in: runtime)
    return true
  }
  if dispatched == nil {
    warnEventTargetLost(event: event)
  }
}

/// Logs that the emitter is no longer associated with a JavaScript object, so the event is not emitted.
@usableFromInline
internal func warnEventTargetLost(event: String) {
  log.warn("Trying to send event '\(event)' to JS, but the JS object is no longer associated with the native instance")
}

/// Calls the listeners of the event that the native state of `target` keeps, with the payload and `target` as `this`.
/// Must run on the JS thread; the public `emit` overloads schedule onto the runtime before calling in.
@JavaScriptActor
internal func dispatchEvent(event: String, payload: borrowing JavaScriptValue, to target: borrowing JavaScriptObject, in runtime: JavaScriptRuntime) {
  let nativeState = target.getNativeState(as: EventEmitterNativeState.self)
  guard let eventListeners = nativeState?.listeners(in: runtime)?.listeners(of: event) else {
    return
  }
  EventListeners.call(eventListeners, this: target, payload: payload, in: runtime)
}
