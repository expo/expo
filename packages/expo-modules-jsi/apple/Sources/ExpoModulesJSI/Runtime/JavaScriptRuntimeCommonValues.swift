// Copyright 2026-present 650 Industries. All rights reserved.

extension JavaScriptRuntime {
  /// Functions and property names that many conversions and calls use. They are cached under one key, so they
  /// take one slot in the cache of each runtime instead of one slot each.
  ///
  /// The property names are created together with the group. Each function is created on its first use: an
  /// engine can lack one of the globals, and a missing global must not break the users of the other functions.
  internal final class CommonValues {
    /// The functions of the group. Each case is the index of a slot.
    enum Function: Int, CaseIterable {
      // MARK: Global functions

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

      // MARK: Functions evaluated from source

      /// The factory of the classes created with `createClass`.
      case classFactory
      /// The `() => [promise, resolve, reject]` function.
      case deferredPromiseFactory
      /// The function that copies the entries of a JS `Set` into an array.
      case setEntries
    }

    /// The `then` property name.
    let thenPropName: JavaScriptPropNameID

    /// The empty property name, which a host function without a name gets.
    let emptyPropName: JavaScriptPropNameID

    // Unchecked exclusivity for the same reason as the runtime's `cache`: the slots are used only on the
    // JavaScript thread, and `function(_:_:)` doesn't keep an access open while it calls `make`.
    @exclusivity(unchecked)
    private var functions = ContiguousArray<JavaScriptFunction.Ref?>(repeating: nil, count: Function.allCases.count)

    init(_ runtime: borrowing JavaScriptRuntime) {
      thenPropName = JavaScriptPropNameID(runtime, string: "then")
      emptyPropName = JavaScriptPropNameID(runtime, string: "")
    }

    /// Returns the function in the slot of `function`, creating it with `make` on first use. If `make` throws,
    /// nothing is stored and the next call tries again.
    @JavaScriptActor
    func function(_ function: Function, _ make: () throws -> JavaScriptFunction) rethrows -> JavaScriptFunction.Ref {
      if let ref = functions[function.rawValue] {
        return ref
      }
      let ref = JavaScriptRef(try make())
      functions[function.rawValue] = ref
      return ref
    }
  }

  /// The common values of the runtime, created on first use.
  @JavaScriptActor
  internal var commonValues: CommonValues {
    return cached(CacheKeys.commonValues) {
      return CommonValues(self)
    }
  }

  /// Like ``withCached(_:_:_:)`` for a function of ``CommonValues``: `body` borrows the function, which `make`
  /// creates on first use. Returns what `body` returns.
  @JavaScriptActor
  internal func withCachedFunction<R: ~Copyable>(
    _ function: CommonValues.Function,
    _ make: () throws -> JavaScriptFunction,
    _ body: (borrowing JavaScriptFunction) throws -> R
  ) rethrows -> R {
    // The ref is created holding a value and nothing takes it out, so the unwrap can't fail.
    return try commonValues.function(function, make).withUnwrappedValue(body)!
  }
}
