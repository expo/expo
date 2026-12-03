// Copyright 2026-present 650 Industries. All rights reserved.

extension JavaScriptRuntime {
  /// Functions and other values that many conversions and calls use, kept together in the runtime's cache.
  ///
  /// The property names and `Object.prototype` are created together with the group. Each function is created on its
  /// first use: an engine can lack one of the globals, and a missing global must not break the users of the other
  /// functions.
  internal final class CommonValues {
    /// The global functions of the group.
    enum GlobalFunction {
      /// `Array.from`.
      case arrayFrom
      /// The global `BigInt` function.
      case bigInt
      /// The global `DataView` constructor.
      case dataView
      /// The global `Map` constructor.
      case map
      /// The global `Set` constructor.
      case set
      /// The global `Uint8Array` constructor.
      case uint8Array
      /// The global `WeakMap` constructor.
      case weakMap
      /// The global `WeakSet` constructor.
      case weakSet

      /// Reads the function from the global object. Throws when the global is missing or is not a function.
      @JavaScriptActor
      fileprivate func make(in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptFunction {
        let global = runtime.global()
        switch self {
        case .arrayFrom:
          return try global.getPropertyAsObject("Array").getPropertyAsFunction("from")
        case .bigInt:
          return try global.getPropertyAsFunction("BigInt")
        case .dataView:
          return try global.getPropertyAsFunction("DataView")
        case .map:
          return try global.getPropertyAsFunction("Map")
        case .set:
          return try global.getPropertyAsFunction("Set")
        case .uint8Array:
          return try global.getPropertyAsFunction("Uint8Array")
        case .weakMap:
          return try global.getPropertyAsFunction("WeakMap")
        case .weakSet:
          return try global.getPropertyAsFunction("WeakSet")
        }
      }
    }

    /// The functions of the group that are evaluated from source. The code that uses each function has its source.
    enum SourceFunction {
      /// The factory of the classes created with `createClass`.
      case classFactory
      /// The function that copies the entries of a JS `Set` into an array.
      case setEntries
    }

    /// The `then` property name.
    let thenPropName: JavaScriptPropNameID

    /// The `Promise` property name. The global `Promise` itself is read on each use, because a polyfill may replace it.
    let promisePropName: JavaScriptPropNameID

    /// The empty property name, which a host function without a name gets.
    let emptyPropName: JavaScriptPropNameID

    /// The `code` property name, which a promise rejection error with a code gets.
    let codePropName: JavaScriptPropNameID

    /// `Object.prototype`. It is read from a new object, so JavaScript code that replaces `global.Object` doesn't
    /// change it.
    let objectPrototype: JavaScriptValue

    // The functions are stored inline, without a box or an array, so a call reads its function directly. Unchecked
    // exclusivity for the same reason as the runtime's `cache`: the functions are used only on the JavaScript thread,
    // and a function is stored only while no call borrows it.
    @exclusivity(unchecked) private var arrayFrom: JavaScriptFunction?
    @exclusivity(unchecked) private var bigInt: JavaScriptFunction?
    @exclusivity(unchecked) private var dataView: JavaScriptFunction?
    @exclusivity(unchecked) private var map: JavaScriptFunction?
    @exclusivity(unchecked) private var set: JavaScriptFunction?
    @exclusivity(unchecked) private var uint8Array: JavaScriptFunction?
    @exclusivity(unchecked) private var weakMap: JavaScriptFunction?
    @exclusivity(unchecked) private var weakSet: JavaScriptFunction?
    @exclusivity(unchecked) private var classFactory: JavaScriptFunction?
    @exclusivity(unchecked) private var deferredPromiseExecutor: JavaScriptValue?
    @exclusivity(unchecked) private var setEntries: JavaScriptFunction?

    @JavaScriptActor
    init(_ runtime: borrowing JavaScriptRuntime) {
      thenPropName = JavaScriptPropNameID(runtime, string: "then")
      promisePropName = JavaScriptPropNameID(runtime, string: "Promise")
      emptyPropName = JavaScriptPropNameID(runtime, string: "")
      codePropName = JavaScriptPropNameID(runtime, string: "code")
      objectPrototype = runtime.createObject().getPrototype()
    }

    /// Calls `body` with the global `function`, which is read from the global object on first use. Throws when the
    /// global is missing; nothing is stored then, and the next call tries again.
    @JavaScriptActor
    func withFunction<R: ~Copyable>(
      _ function: GlobalFunction,
      in runtime: borrowing JavaScriptRuntime,
      _ body: (borrowing JavaScriptFunction) throws -> R
    ) throws -> R {
      switch function {
      case .arrayFrom:
        if arrayFrom == nil { arrayFrom = try function.make(in: runtime) }
        return try Self.borrow(arrayFrom, body)
      case .bigInt:
        if bigInt == nil { bigInt = try function.make(in: runtime) }
        return try Self.borrow(bigInt, body)
      case .dataView:
        if dataView == nil { dataView = try function.make(in: runtime) }
        return try Self.borrow(dataView, body)
      case .map:
        if map == nil { map = try function.make(in: runtime) }
        return try Self.borrow(map, body)
      case .set:
        if set == nil { set = try function.make(in: runtime) }
        return try Self.borrow(set, body)
      case .uint8Array:
        if uint8Array == nil { uint8Array = try function.make(in: runtime) }
        return try Self.borrow(uint8Array, body)
      case .weakMap:
        if weakMap == nil { weakMap = try function.make(in: runtime) }
        return try Self.borrow(weakMap, body)
      case .weakSet:
        if weakSet == nil { weakSet = try function.make(in: runtime) }
        return try Self.borrow(weakSet, body)
      }
    }

    /// Calls `body` with `function`, which `make` creates on first use. If `make` throws, nothing is stored and the
    /// next call tries again.
    @JavaScriptActor
    func withFunction<R: ~Copyable>(
      _ function: SourceFunction,
      _ make: () throws -> JavaScriptFunction,
      _ body: (borrowing JavaScriptFunction) throws -> R
    ) rethrows -> R {
      switch function {
      case .classFactory:
        if classFactory == nil { classFactory = try make() }
        return try Self.borrow(classFactory, body)
      case .setEntries:
        if setEntries == nil { setEntries = try make() }
        return try Self.borrow(setEntries, body)
      }
    }

    /// Calls `body` with the native executor that `new Promise(executor)` gets (see `createDeferredPromiseTriple`),
    /// which `make` creates on first use. It is kept as a value, so the constructor call gets it without a clone.
    @JavaScriptActor
    func withDeferredPromiseExecutor<R: ~Copyable>(
      _ make: () -> JavaScriptValue,
      _ body: (borrowing JavaScriptValue) throws -> R
    ) rethrows -> R {
      if deferredPromiseExecutor == nil {
        deferredPromiseExecutor = make()
      }
      switch deferredPromiseExecutor {
      case .some(let executor):
        return try body(executor)
      case .none:
        preconditionFailure("The cached deferred promise executor is missing")
      }
    }

    private static func borrow<R: ~Copyable>(
      _ function: borrowing JavaScriptFunction?,
      _ body: (borrowing JavaScriptFunction) throws -> R
    ) rethrows -> R {
      switch function {
      case .some(let function):
        return try body(function)
      case .none:
        // The callers store the function before they borrow it.
        preconditionFailure("The cached function is missing")
      }
    }
  }

  /// The common values of the runtime, created on first use.
  @JavaScriptActor
  internal var commonValues: CommonValues {
    if let values = cache.commonValues {
      return values
    }
    let values = CommonValues(self)
    cache.commonValues = values
    return values
  }

  /// Calls `body` with a global function of ``CommonValues``, which is read from the global object on first use.
  /// Returns what `body` returns. Throws when the global is missing.
  @JavaScriptActor
  internal func withCachedFunction<R: ~Copyable>(
    _ function: CommonValues.GlobalFunction,
    _ body: (borrowing JavaScriptFunction) throws -> R
  ) throws -> R {
    return try commonValues.withFunction(function, in: self, body)
  }

  /// Like ``withCached(_:_:_:)`` for a function of ``CommonValues`` that is evaluated from source: `body` borrows the
  /// function, which `make` creates on first use. Returns what `body` returns.
  @JavaScriptActor
  internal func withCachedFunction<R: ~Copyable>(
    _ function: CommonValues.SourceFunction,
    _ make: () throws -> JavaScriptFunction,
    _ body: (borrowing JavaScriptFunction) throws -> R
  ) rethrows -> R {
    return try commonValues.withFunction(function, make, body)
  }
}
