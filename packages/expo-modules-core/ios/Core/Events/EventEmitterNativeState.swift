// Copyright 2026-present 650 Industries. All rights reserved.

@_spi(Internal) import ExpoModulesJSI

/// Native state of a JS object that emits events. It keeps the event listeners of its primary runtime, the runtime of
/// the JS object, in a field that only the thread of that runtime uses, so emitting there takes no lock.
///
/// A JS object of `expo.EventEmitter` gets one when JS adds its first listener. A module object gets a subclass when
/// it is built, and a shared object gets a subclass when it is paired. The JS objects of a shared object in all
/// runtimes share one native state. Its primary runtime is the main runtime. The listeners of a runtime other than the
/// primary runtime are kept by that runtime, together with the JS object of the native state there (see
/// `PairedObjects`).
///
/// `@unchecked Sendable`: the listeners of a runtime are used only on the thread of that runtime.
internal class EventEmitterNativeState: JavaScriptNativeState, @unchecked Sendable {
  /// The runtime whose listeners are in `primaryListeners`.
  private let primaryRuntimeId: JavaScriptRuntime.ID?

  /// The listeners of the primary runtime. Used only on the thread of that runtime.
  @exclusivity(unchecked)
  private var primaryListeners: EventListeners?

  /// The schedulers of the runtimes other than the primary runtime that have listeners, by runtime ID. A native event
  /// goes to each of them. Use it only under the lock of `eventDispatcher`, so that the dispatcher reads whether it is
  /// empty under the lock that it takes for its target.
  @exclusivity(unchecked)
  private var listeningRuntimes: [JavaScriptRuntime.ID: JavaScriptRuntime.Scheduler] = [:]

  /// Whether `releaseOtherRuntimeValues()` ran. After that, the runtimes other than the primary runtime can't add
  /// listeners, because nothing would remove them. Use it only under the lock of `eventDispatcher`.
  @exclusivity(unchecked)
  private var isReleasedInOtherRuntimes = false

  /// The event dispatcher that sends the native events of the emitter. Its lock guards `listeningRuntimes`. It is `nil`
  /// for an object of `expo.EventEmitter`, which has no native events and listeners only in its own runtime.
  internal var eventDispatcher: EventDispatcher? {
    return nil
  }

  /// Whether the native events of the emitter still go to the listeners. A released shared object sends none.
  internal var acceptsEvents: Bool {
    return true
  }

  /// Creates a native state with a plain C++ state, for a JS object in the given runtime.
  internal init(primaryRuntimeId: JavaScriptRuntime.ID?) {
    self.primaryRuntimeId = primaryRuntimeId
    super.init()
  }

  /// Returns the listeners of the given runtime, or `nil` when the runtime has no listeners. Call it on the thread of
  /// that runtime.
  @JavaScriptActor
  internal final func listeners(in runtime: JavaScriptRuntime) -> EventListeners? {
    if runtime.id == primaryRuntimeId {
      return primaryListeners
    }
    return listeners(inOtherRuntime: runtime, creatingIfNeeded: false)
  }

  /// Returns the listeners of the given runtime, and creates them when the runtime has none. Returns `nil` when the
  /// runtime can't have listeners. Call it on the thread of that runtime.
  @JavaScriptActor
  internal final func listenersCreatingIfNeeded(in runtime: JavaScriptRuntime) -> EventListeners? {
    if runtime.id == primaryRuntimeId {
      if let primaryListeners {
        return primaryListeners
      }
      // When another runtime releases the shared object after this check, a task on this thread removes the listeners.
      guard acceptsEvents else {
        return nil
      }
      let created = EventListeners(in: runtime)
      primaryListeners = created
      return created
    }
    return listeners(inOtherRuntime: runtime, creatingIfNeeded: true)
  }

  /// Returns the listeners of a runtime other than the primary runtime, and creates them when `creatingIfNeeded` is
  /// `true`. Returns `nil` when the native state has no live JS object in that runtime.
  @JavaScriptActor
  private func listeners(inOtherRuntime runtime: JavaScriptRuntime, creatingIfNeeded: Bool) -> EventListeners? {
    return runtime.pairedObjects.listeners(for: self, creatingIfNeeded: creatingIfNeeded, in: runtime)
  }

  /// Whether the runtime is the primary runtime of this native state.
  internal final func isPrimaryRuntime(_ runtime: JavaScriptRuntime) -> Bool {
    return runtime.id == primaryRuntimeId
  }

  /// Called after the runtime got its first listener of any event. Records that a runtime other than the primary
  /// runtime has listeners, so that the native events go there too. Returns `false` when the runtime can't have
  /// listeners anymore (see `releaseOtherRuntimeValues()`). Then it has removed the listeners of the runtime, and the
  /// caller must not use them.
  @JavaScriptActor
  internal final func didAddFirstListener(in runtime: JavaScriptRuntime) -> Bool {
    guard runtime.id != primaryRuntimeId, let eventDispatcher else {
      return true
    }
    let scheduler = runtime.scheduler
    let isListening: Bool = eventDispatcher.withLock {
      if isReleasedInOtherRuntimes {
        return false
      }
      listeningRuntimes[runtime.id] = scheduler
      return true
    }
    if !isListening {
      removeValues(inOtherRuntime: runtime)
    }
    return isListening
  }

  /// Called after the runtime lost its last listener of any event. Records that a runtime other than the primary
  /// runtime has no listeners, so that the native events don't go there.
  @JavaScriptActor
  internal final func didRemoveLastListener(in runtime: JavaScriptRuntime) {
    guard runtime.id != primaryRuntimeId, let eventDispatcher else {
      return
    }
    let removedScheduler: JavaScriptRuntime.Scheduler? = eventDispatcher.withLock {
      return listeningRuntimes.removeValue(forKey: runtime.id)
    }
    withExtendedLifetime(removedScheduler) {}
  }

  /// Whether a runtime other than the primary runtime has listeners. Call it only under the lock of `eventDispatcher`.
  internal final var hasListeningRuntimesUnderLock: Bool {
    return !listeningRuntimes.isEmpty
  }

  /// Returns the schedulers of the runtimes other than the primary runtime that have listeners. Forgets the runtimes
  /// that are gone.
  internal final func listeningRuntimeSchedulers() -> [JavaScriptRuntime.Scheduler] {
    guard let eventDispatcher else {
      return []
    }
    return eventDispatcher.withLock {
      if listeningRuntimes.values.contains(where: { !$0.mayBeAlive }) {
        listeningRuntimes = listeningRuntimes.filter { _, scheduler in
          return scheduler.mayBeAlive
        }
      }
      return Array(listeningRuntimes.values)
    }
  }

  /// Removes the JS objects and the listeners that the runtimes with listeners, other than the primary runtime, keep
  /// for this native state, on the thread of each runtime. Call it when the native events stop going to the JS objects
  /// of this native state: a shared object is released, or a module releases its module object. A JS object that has
  /// no native state anymore can't remove its listeners, and a listener that captures its JS object would keep both
  /// until the runtime is destroyed. After that, these runtimes can't add listeners (see `didAddFirstListener(in:)`).
  internal final func releaseOtherRuntimeValues() {
    guard let eventDispatcher else {
      return
    }
    let schedulers = eventDispatcher.withLock {
      defer {
        listeningRuntimes.removeAll()
        isReleasedInOtherRuntimes = true
      }
      return Array(listeningRuntimes.values)
    }
    for scheduler in schedulers {
      // The task holds the native state, so no new native state gets its identifier before the task runs.
      scheduler.schedule { runtime in
        self.removeValues(inOtherRuntime: runtime)
      }
    }
  }

  /// Calls the listeners of the event in a runtime other than the primary runtime with the payload that `encode`
  /// creates, and the JS object in that runtime as `this`. It converts the payload only when the event has listeners
  /// there.
  @JavaScriptActor
  internal final func dispatchEvent(
    event: String,
    inOtherRuntime runtime: JavaScriptRuntime,
    encode: () throws -> JavaScriptValue
  ) throws {
    guard acceptsEvents else {
      return
    }
    // One read of the paired objects gives both the JS object and its listeners.
    let hasListeners = try withJavaScriptObject(inOtherRuntime: runtime) { target, listeners in
      guard let listeners, !listeners.isEmpty else {
        return false
      }
      if let eventListeners = listeners.listeners(of: event) {
        EventListeners.call(eventListeners, this: target, payload: try encode(), in: runtime)
      }
      return true
    }
    if hasListeners != true {
      // The JS object of the runtime was collected with its listeners, so the runtime doesn't need the events anymore.
      didRemoveLastListener(in: runtime)
    }
  }

  /// Called after `emitter`, a JS object in `runtime`, got the first listener of the event (`isListening` is `true`),
  /// or lost the last one. `eventValue` is the event name as a JS string. It calls the observing functions of the JS
  /// object, when it has them. A getter or an observing function can throw, so they run in C++, which catches the
  /// error, and this method rethrows it.
  @JavaScriptActor
  internal func listeningDidChange(
    _ emitter: borrowing JavaScriptObject,
    event: String,
    eventValue: borrowing JavaScriptBorrowedValue,
    isListening: Bool,
    in runtime: JavaScriptRuntime
  ) throws {
    let names = EventEmitterPropNames.of(runtime)
    let listeningName = isListening ? names.startListening : names.stopListening
    let observingName = isListening ? names.startObserving : names.stopObserving
    let errorPointer = runtime.withUnsafePointee { runtimePointer in
      return emitter.withUnsafePointee { objectPointer in
        return listeningName.withUnsafePointee { listeningNamePointer in
          return observingName.withUnsafePointee { observingNamePointer in
            return eventValue.withUnsafePointee { eventPointer in
              return callObservingFunctions(
                runtimePointer: runtimePointer,
                objectPointer: objectPointer,
                firstNamePointer: listeningNamePointer,
                secondNamePointer: observingNamePointer,
                eventPointer: eventPointer
              )
            }
          }
        }
      }
    }
    try throwJSError(caughtAt: errorPointer, in: runtime)
  }

  /// Removes all listeners of the primary runtime, without calling the observing functions. Call it on the thread of
  /// that runtime, or while the runtime is destroyed, because it releases the listener functions.
  internal func removePrimaryListeners() {
    primaryListeners = nil
  }

  // MARK: - Other runtimes

  /// Records `jsObject`, which has this native state, as the JS object of this native state in `runtime`, a runtime
  /// other than the primary runtime. That runtime keeps it weakly, together with its listeners.
  @JavaScriptActor
  internal final func setJavaScriptObject(_ jsObject: borrowing JavaScriptObject, inOtherRuntime runtime: JavaScriptRuntime) {
    runtime.pairedObjects.set(jsObject, for: self)
  }

  /// Returns the JS object of this native state in `runtime`, a runtime other than the primary runtime, or `nil` when
  /// it has none there or the object was garbage-collected.
  @JavaScriptActor
  internal final func javaScriptObject(inOtherRuntime runtime: JavaScriptRuntime) -> JavaScriptObject? {
    return runtime.pairedObjects.object(for: self)
  }

  /// Calls `body` with the live JS object of this native state in `runtime`, a runtime other than the primary runtime,
  /// and its listeners, and returns what `body` returns. Returns `nil` without calling `body` when there is no live JS
  /// object there.
  @JavaScriptActor
  internal final func withJavaScriptObject<R>(
    inOtherRuntime runtime: JavaScriptRuntime,
    _ body: (borrowing JavaScriptObject, EventListeners?) throws -> R
  ) rethrows -> R? {
    return try runtime.pairedObjects.withObject(for: self, body)
  }

  /// Removes the JS object of this native state in `runtime`, a runtime other than the primary runtime, and its
  /// listeners. Call it on the thread of that runtime.
  @JavaScriptActor
  internal final func removeValues(inOtherRuntime runtime: JavaScriptRuntime) {
    runtime.pairedObjects.remove(self)
  }
}

/// The property names that the event emitter reads, made once for each runtime.
internal final class EventEmitterPropNames {
  let startListening: JavaScriptPropNameID
  let stopListening: JavaScriptPropNameID
  let startObserving: JavaScriptPropNameID
  let stopObserving: JavaScriptPropNameID
  let constructor: JavaScriptPropNameID

  private init(_ runtime: borrowing JavaScriptRuntime) {
    startListening = JavaScriptPropNameID(runtime, string: "__expo_onStartListeningToEvent")
    stopListening = JavaScriptPropNameID(runtime, string: "__expo_onStopListeningToEvent")
    startObserving = JavaScriptPropNameID(runtime, string: "startObserving")
    stopObserving = JavaScriptPropNameID(runtime, string: "stopObserving")
    constructor = JavaScriptPropNameID(runtime, string: "constructor")
  }

  /// Returns the names of the runtime, and makes them on the first call.
  @JavaScriptActor
  static func of(_ runtime: JavaScriptRuntime) -> EventEmitterPropNames {
    return runtime.coreRuntimeCache.eventEmitterPropNames {
      EventEmitterPropNames(runtime)
    }
  }
}

/// Throws the value that an `EXJSUtils` function caught, as a `JavaScriptError` that rethrows the value unchanged to
/// JS, and destroys the value. Does nothing when the pointer is `nil`.
@JavaScriptActor
internal func throwJSError(caughtAt errorPointer: UnsafeMutableRawPointer?, in runtime: JavaScriptRuntime) throws {
  guard let errorPointer else {
    return
  }
  defer {
    destroyJSValue(errorPointer)
  }
  let value = JavaScriptBorrowedValue(runtime, unsafeValuePointer: UnsafeRawPointer(errorPointer)).copied(in: runtime)
  throw JavaScriptError(runtime, value: value)
}

/// The event listeners of one runtime. Used only on the thread of that runtime.
internal final class EventListeners {
  /// The `facebook::jsi::Runtime` of the listeners. The listeners are used only while their runtime exists.
  private let runtimePointer: UnsafeMutableRawPointer

  /// The listeners of each event that has any. An emitter usually has listeners of a few events, so a linear search
  /// is faster than hashing the event name.
  @exclusivity(unchecked)
  private var events = ContiguousArray<EventEntry>()

  internal init(in runtime: JavaScriptRuntime) {
    runtimePointer = runtime.withUnsafePointee { $0 }
  }

  /// An event that has listeners. A class, because the JS name isn't copyable.
  private final class EventEntry {
    let name: String

    /// The name as a JS string of the runtime of the listeners, from the `addListener` call that added the event. The
    /// JS methods find the event by it, so they don't decode the name that they get.
    let jsName: JavaScriptValue

    @exclusivity(unchecked)
    var listeners: ContiguousArray<JavaScriptEventListener>

    init(name: String, jsName: consuming JavaScriptValue, listener: JavaScriptEventListener) {
      self.name = name
      self.jsName = jsName
      self.listeners = [listener]
    }
  }

  /// Finds the entry of the event. It compares the UTF-8 bytes of the names, like JavaScript compares strings. Swift
  /// `==` treats canonically equivalent strings as equal, so it would merge `"\u{E9}"` and `"e\u{301}"` into one event.
  private func index(of event: String) -> Int? {
    var event = event
    return event.withUTF8 { eventBytes in
      for index in events.indices {
        // A copy of a short string, which Swift stores inline, takes no reference counting.
        var name = events[index].name
        let isEqual = name.withUTF8 { nameBytes in
          return nameBytes.elementsEqual(eventBytes)
        }
        if isEqual {
          return index
        }
      }
      return nil
    }
  }

  /// Finds the entry of the event whose JS name is strictly equal to `event`, a JS string of the runtime of the
  /// listeners. The engine compares the strings, usually by pointer, because it interns string literals.
  private func index(of event: borrowing JavaScriptBorrowedValue) -> Int? {
    return events.withUnsafeBufferPointer { entries in
      for index in entries.indices where event.isEqual(to: entries[index].jsName) {
        return index
      }
      return nil
    }
  }

  /// Returns the listeners of the event, or `nil` when it has none. The array is a copy, so the listeners that calls
  /// add or remove don't change it.
  internal func listeners(of event: String) -> ContiguousArray<JavaScriptEventListener>? {
    guard let index = index(of: event) else {
      return nil
    }
    return events[index].listeners
  }

  /// Whether there are no listeners of any event. An event without listeners has no entry.
  internal var isEmpty: Bool {
    return events.isEmpty
  }

  /// Returns the number of listeners of the event, a JS string.
  internal func count(of event: borrowing JavaScriptBorrowedValue) -> Int {
    guard let index = index(of: event) else {
      return 0
    }
    return events[index].listeners.count
  }

  /// Adds a listener of the event, a JS string. `functionPointer` points to the `facebook::jsi::Value` of the listener
  /// function. Returns the name of the event when it is its first listener.
  internal func add(
    functionAt functionPointer: UnsafeRawPointer,
    to event: borrowing JavaScriptBorrowedValue,
    in runtime: JavaScriptRuntime
  ) throws -> String? {
    let listener = JavaScriptEventListener(functionAt: functionPointer, runtimePointer: runtimePointer)
    guard let index = index(of: event) else {
      let name = try event.asString()
      events.append(EventEntry(name: name, jsName: event.copied(in: runtime), listener: listener))
      return name
    }
    events[index].listeners.append(listener)
    return nil
  }

  /// Removes every copy of the listener of the event, a JS string. `functionPointer` points to the
  /// `facebook::jsi::Value` of the listener function. Returns the name of the event when it removed its last listener.
  internal func remove(functionAt functionPointer: UnsafeRawPointer, from event: borrowing JavaScriptBorrowedValue)
    -> String?
  {
    guard let index = index(of: event) else {
      return nil
    }
    let entry = events[index]
    entry.listeners.removeAll { listener in
      return isJSEventListenerFunction(
        runtimePointer: runtimePointer,
        listenerPointer: listener.pointer,
        valuePointer: functionPointer
      )
    }
    guard entry.listeners.isEmpty else {
      return nil
    }
    events.remove(at: index)
    return entry.name
  }

  /// Removes all listeners of the event, a JS string. Returns the name of the event when it had listeners.
  internal func removeAll(from event: borrowing JavaScriptBorrowedValue) -> String? {
    guard let index = index(of: event) else {
      return nil
    }
    return events.remove(at: index).name
  }

  /// Calls the listeners, which `listeners(of:)` returned, with `this` and one argument, the payload.
  internal static func call(
    _ listeners: ContiguousArray<JavaScriptEventListener>,
    this: borrowing JavaScriptObject,
    payload: borrowing JavaScriptValue,
    in runtime: JavaScriptRuntime
  ) {
    payload.withUnsafePointee { payloadPointer in
      call(listeners, this: this, argumentsPointer: payloadPointer, argumentCount: 1, in: runtime)
    }
  }

  /// Calls the listeners of the event, a JS string, with `this` and the arguments, `argumentCount` values of
  /// `facebook::jsi::Value` that `argumentsPointer` points to. `thisValuePointer` points to the `facebook::jsi::Value`
  /// of `this`. Like `call(_:this:payload:in:)`, it calls the listeners that the event has before the first call.
  internal func call(
    _ event: borrowing JavaScriptBorrowedValue,
    thisValuePointer: UnsafeRawPointer,
    argumentsPointer: UnsafeRawPointer?,
    argumentCount: Int
  ) {
    guard let index = index(of: event) else {
      return
    }
    for listener in events[index].listeners {
      callJSEventListener(
        runtimePointer: runtimePointer,
        listenerPointer: listener.pointer,
        thisValuePointer: thisValuePointer,
        argumentsPointer: argumentsPointer,
        argumentCount: argumentCount
      )
    }
  }

  /// Calls the listeners. `listeners` is a copy, so the listeners that the calls add or remove don't change it: a
  /// listener added during the emit isn't called, and a removed one is called one last time, as in Node.js. A listener
  /// that throws doesn't stop the others, and its error goes to the React Native error handler.
  private static func call(
    _ listeners: ContiguousArray<JavaScriptEventListener>,
    this: borrowing JavaScriptObject,
    argumentsPointer: UnsafeRawPointer?,
    argumentCount: Int,
    in runtime: JavaScriptRuntime
  ) {
    runtime.withUnsafePointee { runtimePointer in
      this.withUnsafePointee { thisPointer in
        for listener in listeners {
          callJSEventListener(
            runtimePointer: runtimePointer,
            listenerPointer: listener.pointer,
            thisPointer: thisPointer,
            argumentsPointer: argumentsPointer,
            argumentCount: argumentCount
          )
        }
      }
    }
  }
}

/// A listener function, kept as a `facebook::jsi::Function` that the C++ helpers call without a copy. A class, so
/// arrays of listeners can be copied.
internal final class JavaScriptEventListener {
  /// The `facebook::jsi::Function` of the listener.
  internal let pointer: UnsafeMutableRawPointer

  /// Creates a listener of the function that `functionPointer`, a pointer to a `facebook::jsi::Value`, points to.
  internal init(functionAt functionPointer: UnsafeRawPointer, runtimePointer: UnsafeMutableRawPointer) {
    pointer = createJSEventListener(runtimePointer: runtimePointer, functionPointer: functionPointer)
  }

  // Like a `JavaScriptValue`, a listener must be released while its runtime exists.
  deinit {
    destroyJSEventListener(pointer)
  }
}

/// The JS objects that a runtime pairs with the native states of event emitters whose primary runtime is another
/// runtime, and their event listeners. Each runtime keeps its own in its cache, so they are used only on the thread of
/// that runtime and are released together with the runtime.
internal final class PairedObjects {
  /// The JS object of a native state, held weakly, and its event listeners.
  private final class Pairing {
    let object: JavaScriptWeakObject.Ref
    var listeners: EventListeners?

    init(object: JavaScriptWeakObject.Ref) {
      self.object = object
    }
  }

  private var pairings: [ObjectIdentifier: Pairing] = [:]

  /// The number of objects above which `set(_:for:)` removes the objects that were garbage-collected, together with
  /// their listeners.
  private var pruneThreshold = 64

  func set(_ jsObject: borrowing JavaScriptObject, for nativeState: EventEmitterNativeState) {
    if pairings.count >= pruneThreshold {
      pairings = pairings.filter { _, pairing in
        return pairing.object.withValue { $0?.lock() != nil } ?? false
      }
      pruneThreshold = max(64, pairings.count * 2)
    }
    pairings[ObjectIdentifier(nativeState)] = Pairing(object: jsObject.createWeak().ref())
  }

  /// Removes the JS object of the native state and its listeners.
  func remove(_ nativeState: EventEmitterNativeState) {
    pairings[ObjectIdentifier(nativeState)] = nil
  }

  func object(for nativeState: EventEmitterNativeState) -> JavaScriptObject? {
    guard let pairing = pairings[ObjectIdentifier(nativeState)] else {
      return nil
    }
    return object(of: pairing, for: nativeState)
  }

  /// Calls `body` with the live JS object of the native state and its listeners, and returns what `body` returns.
  /// Returns `nil` without calling `body` when the native state has no live JS object here.
  func withObject<R>(
    for nativeState: EventEmitterNativeState,
    _ body: (borrowing JavaScriptObject, EventListeners?) throws -> R
  ) rethrows -> R? {
    guard
      let pairing = pairings[ObjectIdentifier(nativeState)],
      let object = object(of: pairing, for: nativeState)
    else {
      return nil
    }
    return try body(object, pairing.listeners)
  }

  /// Returns the listeners of the JS object of the native state, and creates them when `creatingIfNeeded` is `true`.
  /// Returns `nil` when the native state has no live JS object here.
  func listeners(
    for nativeState: EventEmitterNativeState,
    creatingIfNeeded: Bool,
    in runtime: JavaScriptRuntime
  ) -> EventListeners? {
    guard let pairing = pairings[ObjectIdentifier(nativeState)], object(of: pairing, for: nativeState) != nil else {
      return nil
    }
    if pairing.listeners == nil && creatingIfNeeded {
      pairing.listeners = EventListeners(in: runtime)
    }
    return pairing.listeners
  }

  private func object(of pairing: Pairing, for nativeState: EventEmitterNativeState) -> JavaScriptObject? {
    guard let jsObject = pairing.object.withValue({ $0?.lock() }) else {
      return nil
    }
    // A new native state can get the identifier of a deallocated one, so check that the JS object
    // still holds this native state.
    guard jsObject.getNativeState() === nativeState else {
      return nil
    }
    return jsObject
  }
}

extension JavaScriptRuntime {
  /// The JS objects that this runtime pairs with the native states of event emitters. A native event reads them on
  /// every call, so the runtime's cache is read without a retain.
  @JavaScriptActor
  fileprivate var pairedObjects: PairedObjects {
    if let cache = unretainedCoreRuntimeCache {
      return cache._withUnsafeGuaranteedRef { $0.pairedObjects }
    }
    return coreRuntimeCache.pairedObjects
  }
}
