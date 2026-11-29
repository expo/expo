// Copyright 2026-present 650 Industries. All rights reserved.

extension JavaScriptRuntime {
  /// Keys of all values that the package caches in each runtime. Each value is created on first use in a
  /// runtime and reused until the runtime is torn down.
  ///
  /// A cached global keeps the value it had on first use, so cache only values that JavaScript code is not
  /// expected to replace. For example, don't cache a global that a polyfill may install or swap, such as
  /// `Promise`.
  ///
  /// Each key takes a slot in the cache of every runtime that uses a key with a higher index, so add a new value
  /// to an existing group, such as ``CommonValues``, rather than a new key.
  internal struct CacheKeys {
    /// Functions and property names that many conversions and calls use.
    static let commonValues = Cache.Key<CommonValues>()

    /// The global `Date` constructor and the `Date` functions that the conversions call.
    static let date = Cache.Key<DateFunctions>()

    /// `Reflect.defineProperty` and the property names of a descriptor.
    static let reflectDefineProperty = Cache.Key<DefinePropertyFunction>()

    /// The global `Symbol` function, `Symbol.for`, and the well-known symbols read so far.
    static let symbol = Cache.Key<JavaScriptSymbol.Cache>()

    /// The intrinsic `TypedArray.prototype` getters (`Symbol.toStringTag`, `byteLength`, `byteOffset`,
    /// `length`, `buffer`).
    static let typedArrayGetters = Cache.Key<JavaScriptTypedArray.Getters>()
  }
}
