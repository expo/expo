// Copyright 2022-present 650 Industries. All rights reserved.

import ExpoModulesJSI

public protocol AnySharedObject: AnyJavaScriptClass, AnyArgument {
  var sharedObjectId: SharedObjectId { get }
}

extension AnySharedObject {
  public static func getDynamicType() -> AnyDynamicType {
    return DynamicSharedObjectType(innerType: Self.self)
  }
}

open class SharedObject: AnySharedObject {
  /**
   An identifier of the native shared object that maps to the JavaScript object.
   When the object is not linked with any JavaScript object, its value is 0.
   */
  public internal(set) var sharedObjectId: SharedObjectId = 0

  /**
   An app context for which the shared object was created.
   */
  public internal(set) weak var appContext: AppContext?

  /// Sends the events of the object to the listeners of its JavaScript objects.
  public let _eventDispatcher = EventDispatcher(forModule: false)

  /**
   The native state that owns this `SharedObject` and bridges it to its JS counterpart, or `nil` when the object
   isn't paired. Populated by `SharedObjectRegistry.add` and used to recover the paired JS object without going
   through the registry's id table.

   The event dispatcher keeps it as the target of the events. The reference is strong: a weak reference would give the
   native state a side table, which makes every retain and release of it slower, also when a JS method finds it on its
   JS object. The native state holds this object too, so the registry ends the pair with `endPairing(with:)` when the
   object is released, when its JS objects are collected and when the registry is cleared.
   */
  internal var nativeState: SharedObjectNativeState? {
    return _eventDispatcher.sharedObjectNativeState
  }

  /// Pairs the object with the native state. Events go to its listeners on the main runtime.
  internal func pair(with nativeState: SharedObjectNativeState) {
    _eventDispatcher.pairSharedObject(with: nativeState)
  }

  /// Ends the pair with the native state: clears `nativeState` when it is the given native state. Another native state
  /// can be there already, when the object was paired again. Returns the reference that the pair held, so the caller
  /// can release it after it unlocks its own locks.
  @discardableResult
  internal func endPairing(with nativeState: SharedObjectNativeState) -> SharedObjectNativeState? {
    return _eventDispatcher.endSharedObjectPairing(with: nativeState)
  }

  /**
   The default public initializer of the shared object.
   */
  public init() {}

  /// The value of `nativeRefType` on the JavaScript object, or `nil` when the object does not conform to
  /// `AnySharedRef`.
  internal var sharedRefType: String? {
    guard Self.conformsToAnySharedRef(Swift.type(of: self)) else {
      return nil
    }
    return (self as? AnySharedRef)?.nativeRefType
  }

  /// Whether each `SharedObject` class conforms to `AnySharedRef`. A failing `as? AnySharedRef` walks the
  /// whole class hierarchy on every call, so the result is looked up once per class.
  private static let anySharedRefConformances = Mutex([ObjectIdentifier: Bool]())

  private static func conformsToAnySharedRef(_ type: SharedObject.Type) -> Bool {
    let key = ObjectIdentifier(type)
    return anySharedRefConformances.withLock { conformances in
      if let conforms = conformances[key] {
        return conforms
      }
      let conforms = type is AnySharedRef.Type
      conformances[key] = conforms
      return conforms
    }
  }

  /**
   A function that will be called before the object is removed from the registry.
   */
  open func sharedObjectWillRelease() {}

  /**
   A function that will be called after the object is removed from the registry.
   */
  open func sharedObjectDidRelease() {}

  /**
   Override this function to inform the JavaScript runtime that there is additional
   memory associated with a given JavaScript object that is not visible to the GC.
   This can be used if an object is known to exclusively retain some native memory,
   and may be used to guide decisions about when to run garbage collection.
   */
  open func getAdditionalMemoryPressure() -> Int {
    // The memory pressure is `0` by default. We can potentially use `class_getInstanceSize`,
    // but it only returns a size of the type which is usually relatively small
    // as it does not include virtual allocations such as binary data and images.
    // Thus, it makes more sense to just skip setting the pressure and make it opt-in.
    return 0
  }

  /**
   Returns the JavaScript value associated with the native shared object.
   */
  public func getJavaScriptValue() -> JavaScriptValue? {
    return appContext?.sharedObjectRegistry.toJavaScriptValue(self)
  }

  /**
   Returns the JavaScript shared object associated with the native shared object.
   */
  public func getJavaScriptObject() -> JavaScriptObject? {
    return appContext?.sharedObjectRegistry.toJavaScriptObject(self)
  }

  /// The native state, or `nil` if the object was released. A released native state can outlive the
  /// release on a JS object that couldn't drop it (for example a frozen one).
  internal var unreleasedNativeState: SharedObjectNativeState? {
    guard let nativeState, !nativeState.isReleased else {
      return nil
    }
    return nativeState
  }

  /// The JS object paired with this object in the given runtime, read off its native state. Returns
  /// `nil` when the object isn't paired in that runtime or was released.
  internal func object(in runtime: borrowing JavaScriptRuntime) -> JavaScriptObject? {
    return unreleasedNativeState?.javaScriptObject(in: runtime)
  }

  /**
   Backwards-compatible overload that forwards to `emit(event:payload:)`. Existing single-argument
   call sites keep working unchanged; the parameter has been renamed to `payload` to make the
   single-payload semantics explicit, so callers should migrate the label.
   */
  @available(*, deprecated, renamed: "emit(event:payload:)", message: "Use `emit(event:payload:)` and pass a single value (typically a dictionary). Multi-argument event emission is no longer supported.")
  public func emit<P: AnyArgument>(event: String, arguments: sending P) {
    emit(event: event, payload: arguments)
  }

  // MARK: - Macro-synthesized JSI hooks

  /// The name of the class in JavaScript. Overridden by the `@SharedObject` macro with the class name
  /// or the `@SharedObject("CustomName")` argument. A module registers the class through `_classTypes`.
  open class var _jsName: String {
    return unqualifiedTypeName(self)
  }

  /// The class whose `@SharedObject` macro gives this class its JavaScript class: the class itself, or its nearest
  /// superclass with the macro. `nil` when no class in the chain has the macro. Overridden by the `@SharedObject` macro
  /// with the type of the class, written as its name, so a subclass without the macro inherits the value.
  open class var _jsClassType: (any AnyJavaScriptClass.Type)? {
    return nil
  }

  /// The nearest superclass with the `@SharedObject` macro, whose JavaScript class the JavaScript class of this class
  /// extends, or `nil` for the base `SharedObject` or `SharedRef` class. Overridden by the `@SharedObject` macro with
  /// `super._jsClassType`, which skips the superclasses without the macro.
  open class var _jsSuperclassType: (any AnyJavaScriptClass.Type)? {
    return nil
  }

  /// Binds the class's `@JS` members onto its JavaScript prototype. Overridden by the `@SharedObject`
  /// macro; a `class func`, so a call through `AnyJavaScriptClass` resolves per subclass.
  @JavaScriptActor
  open class func _decorateClass(prototype: borrowing JavaScriptObject, in runtime: JavaScriptRuntime) throws {}

  /// Binds the class's `static` and `class` `@JS` members onto its JavaScript constructor. Overridden by
  /// the `@SharedObject` macro.
  @JavaScriptActor
  open class func _decorateClass(constructor: borrowing JavaScriptObject, in runtime: JavaScriptRuntime) throws {}

  /// Builds a native instance from the JS constructor arguments, or `nil` to use the DSL `Constructor`
  /// path. Overridden by the `@SharedObject` macro from the class's `@JS init`.
  @JavaScriptActor
  open class func _constructInstance(this: borrowing JavaScriptValue, arguments: borrowing JavaScriptValuesBuffer, in runtime: JavaScriptRuntime) throws -> (any AnyJavaScriptClass)? {
    return nil
  }
}

extension SharedObject: EventEmitter {
  @JavaScriptActor
  public func withEventTarget<R>(_ body: (borrowing JavaScriptObject) throws -> R) rethrows -> R? {
    // The same lookup as `getJavaScriptObject()`, without going through the registry, since it runs
    // for every emitted event.
    guard let runtime = try? appContext?.runtime, let target = object(in: runtime) else {
      return nil
    }
    return try body(target)
  }
}

// MARK: - Recovering the native object from JS

/// A receiver reference decoded on the JavaScript thread for `@MainActor` `@JS` functions on `@SharedObject` classes.
/// A paired shared object resolves directly without touching `NativeViewRegistry`; a React view host instance captures
/// `__nativeTag` and `AppContext` so `call(_:)` resolves the mounted SwiftUI `ViewState` after hopping to the main
/// actor, matching `NativeViewReference.call(_:)`.
public struct SharedObjectReference<Object: SharedObject>: @unchecked Sendable {
  private let object: Object?
  private let viewTag: Int
  private weak let appContext: AppContext?

  internal init(object: Object) {
    self.object = object
    self.viewTag = 0
    self.appContext = nil
  }

  internal init(viewTag: Int, appContext: AppContext?) {
    self.object = nil
    self.viewTag = viewTag
    self.appContext = appContext
  }

  /// Resolves the shared object (or mounted SwiftUI `ViewState` on the main actor) and calls `body` with it.
  @MainActor
  public func call<Result: ~Copyable>(
    _ body: @MainActor (Object) async throws -> sending Result
  ) async throws -> sending Result {
    let target: Object
    if let object {
      target = object
    } else {
      target = try SharedObject._nativeFromViewRegistry(tag: viewTag, appContext: appContext, as: Object.self)
    }
    return try await body(target)
  }
}

extension SharedObject {
  /// Recovers the native shared object paired with the given JS object, reading it off the object's
  /// `SharedObjectNativeState`. Callers holding a `JavaScriptValue` or borrowed `JavaScriptBorrowedValue`
  /// convert it first via `asObject()` / `asObject(in:)`.
  ///
  /// Returns the base `SharedObject`. Callers wanting a concrete subclass use the `as:` overload, which
  /// performs a checked downcast.
  ///
  /// Throws `NotFoundException` when the object carries no native state or its native object was released.
  @JavaScriptActor
  public static func native(from jsObject: borrowing JavaScriptObject) throws -> SharedObject {
    guard let nativeState = jsObject.getNativeState(as: SharedObjectNativeState.self), !nativeState.isReleased else {
      throw NotFoundException()
    }
    return nativeState.native
  }

  /// Recovers the native shared object and casts it to the given subclass, e.g.
  /// `SharedObject.native(from: jsObject, as: Cache.self)`. The target type is an explicit argument
  /// rather than inferred from the return type, so the checked cast can never be skipped by omitting a
  /// contextual type. `@inlinable` so the `as?` specializes in the caller's module as a plain
  /// concrete-class cast. Throws `TypeMismatchException` when the paired native object isn't `type`.
  @JavaScriptActor
  @inlinable
  public static func native<SharedObjectType: SharedObject>(
    from jsObject: borrowing JavaScriptObject,
    as type: SharedObjectType.Type
  ) throws -> SharedObjectType {
    let native = try native(from: jsObject)
    guard let typed = native as? SharedObjectType else {
      throw TypeMismatchException((expected: SharedObjectType.self, actual: Swift.type(of: native)))
    }
    return typed
  }

  /// Recovers the native shared object paired with `jsObject`, or resolves a mounted SwiftUI view's `ViewState`
  /// when `jsObject` is a React host instance carrying `__nativeTag`. The fast path (an object paired via
  /// `SharedObjectNativeState`) never touches the runtime or the view registry.
  @JavaScriptActor
  @inlinable
  public static func native<SharedObjectType: SharedObject>(
    from jsObject: borrowing JavaScriptObject,
    in runtime: borrowing JavaScriptRuntime,
    as type: SharedObjectType.Type
  ) throws -> SharedObjectType {
    if let native = try _nativeIfPaired(from: jsObject) {
      guard let typed = native as? SharedObjectType else {
        throw TypeMismatchException((expected: SharedObjectType.self, actual: Swift.type(of: native)))
      }
      return typed
    }
    return try _nativeFromViewHost(jsObject, in: runtime, as: type)
  }

  /// Decodes a receiver reference on the JavaScript thread for `@MainActor` `@JS` bindings.
  /// Paired `SharedObject` instances resolve immediately without touching `NativeViewRegistry`; React view host
  /// instances capture `__nativeTag` and `AppContext` so `call(_:)` resolves the mounted `ViewState` on the main
  /// actor (allowing calls from `useEffect` / `useLayoutEffect` and rejecting if the view unmounts first).
  @JavaScriptActor
  public static func reference<SharedObjectType: SharedObject>(
    from jsObject: borrowing JavaScriptObject,
    in runtime: borrowing JavaScriptRuntime,
    as type: SharedObjectType.Type
  ) throws -> SharedObjectReference<SharedObjectType> {
    if let native = try _nativeIfPaired(from: jsObject) {
      guard let typed = native as? SharedObjectType else {
        throw TypeMismatchException((expected: SharedObjectType.self, actual: Swift.type(of: native)))
      }
      return SharedObjectReference(object: typed)
    }
    let viewTag = try _viewTag(from: jsObject, in: runtime, as: type)
    return SharedObjectReference(viewTag: viewTag, appContext: AppContext.from(runtime: runtime))
  }

  @JavaScriptActor
  @usableFromInline
  internal static func _nativeIfPaired(from jsObject: borrowing JavaScriptObject) throws -> SharedObject? {
    guard let nativeState = jsObject.getNativeState(as: SharedObjectNativeState.self) else {
      return nil
    }
    guard !nativeState.isReleased else {
      throw NotFoundException()
    }
    return nativeState.native
  }

  @JavaScriptActor
  @usableFromInline
  internal static func _nativeFromViewHost<SharedObjectType: SharedObject>(
    _ jsObject: borrowing JavaScriptObject,
    in runtime: borrowing JavaScriptRuntime,
    as type: SharedObjectType.Type
  ) throws -> SharedObjectType {
    let viewTag = try _viewTag(from: jsObject, in: runtime, as: type)
    return try _nativeFromViewRegistry(tag: viewTag, appContext: AppContext.from(runtime: runtime), as: type)
  }

  @JavaScriptActor
  internal static func _viewTag<SharedObjectType: SharedObject>(
    from jsObject: borrowing JavaScriptObject,
    in runtime: borrowing JavaScriptRuntime,
    as type: SharedObjectType.Type
  ) throws -> Int {
    guard type == SharedObject.self || type is any _ViewRegistryResolvable.Type else {
      throw NotFoundException()
    }
    let nativeTag = runtime.coreRuntimeCache.nativeTagPropName {
      JavaScriptPropNameID(runtime, string: "__nativeTag")
    }
    let tag = jsObject.getProperty(nativeTag)
    guard tag.isNumber() else {
      throw NotFoundException()
    }
    guard let viewTag = Int(exactly: tag.getDouble()) else {
      throw InvalidNativeViewReferenceException(type._jsName)
    }
    return viewTag
  }

  internal static func _nativeFromViewRegistry<SharedObjectType: SharedObject>(
    tag viewTag: Int,
    appContext: AppContext?,
    as type: SharedObjectType.Type
  ) throws -> SharedObjectType {
    guard let appContext else {
      throw Exceptions.AppContextLost()
    }
    guard let entry = appContext.nativeViewRegistry.mountedEntry(tag: viewTag) else {
      throw NativeViewNotFoundException((view: type._jsName, tag: viewTag))
    }
    guard case .swiftUI(let state, _) = entry, let typed = state as? SharedObjectType else {
      throw NativeViewTypeMismatchException((expected: type._jsName, actual: entry.viewName, tag: viewTag))
    }
    return typed
  }

  /// Thrown when a JS object has no paired native object, for example a foreign JS object that carries
  /// no `SharedObjectNativeState`.
  internal final class NotFoundException: Exception, @unchecked Sendable {
    override var code: String {
      "ERR_NATIVE_SHARED_OBJECT_NOT_FOUND"
    }

    override var reason: String {
      "Unable to find the native shared object associated with given JavaScript object"
    }
  }

  /// Thrown when the native shared object paired with a JS object exists but isn't the expected subclass.
  /// `@usableFromInline` so `native(from:)`'s inlinable generic overloads can throw it.
  @usableFromInline
  internal final class TypeMismatchException: GenericException<(expected: Any.Type, actual: Any.Type)>, @unchecked Sendable {
    override var code: String {
      "ERR_NATIVE_SHARED_OBJECT_TYPE_MISMATCH"
    }

    override var reason: String {
      "Expected the native shared object to be '\(param.expected)', but found '\(param.actual)'"
    }
  }
}

extension SharedObjectNativeState {
  /// Calls the listeners of the event in the given runtime with the payload, and the JS object in that runtime as
  /// `this`. Logs a warning when the native object was released or has no JS object in that runtime.
  @JavaScriptActor
  internal func dispatchEvent(event: String, payload: borrowing JavaScriptValue, in runtime: JavaScriptRuntime) {
    guard !isReleased else {
      warnEventTargetLost(event: event)
      return
    }
    // Only a JS object can add listeners, so without listeners there is nothing to look up.
    guard let eventListeners = listeners(in: runtime)?.listeners(of: event) else {
      return
    }
    guard let target = javaScriptObject(in: runtime) else {
      warnEventTargetLost(event: event)
      return
    }
    EventListeners.call(eventListeners, this: target, payload: payload, in: runtime)
  }
}
