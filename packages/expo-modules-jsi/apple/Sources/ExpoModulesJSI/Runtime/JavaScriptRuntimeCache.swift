// Copyright 2026-present 650 Industries. All rights reserved.

import os

extension JavaScriptRuntime {
  /// Values cached by a runtime, stored by their keys' indices. Isolated to the JavaScript thread
  /// together with the runtime that owns it. Values are read and created through
  /// ``JavaScriptRuntime/cached(_:_:)``.
  public struct Cache: ~Copyable {
    /// A key for a value that a runtime creates once and then reuses, such as a JavaScript constructor
    /// or a property name. Declare keys as `static let`s and pass them to ``JavaScriptRuntime/cached(_:_:)``.
    ///
    /// Each key gets a fixed index from a process-wide counter when it is created, so a lookup reads one
    /// array slot instead of hashing a string. Every runtime keeps its own values for the same keys.
    ///
    /// Each key takes a slot in the cache of every runtime that uses a key with a higher index, so keep the values
    /// of one package or area together in one object under one key, rather than one key for each value.
    @frozen
    public struct Key<Value: AnyObject>: Sendable {
      // `Key` is `@frozen` so that another module passes the key in a register, without its metadata and value
      // witnesses. A new stored property changes the ABI.
      internal let index: Int

      public init() {
        self.index = nextCacheKeyIndex.withLock { index in
          defer { index += 1 }
          return index
        }
      }
    }

    // A slot per key index, up to the highest index used so far in this runtime. Slots of keys that
    // haven't been used here yet are `nil`. `ContiguousArray` stores the references directly, without
    // the bridging checks that `Array` can do for class elements on Apple platforms.
    private var storage = ContiguousArray<AnyObject?>()

    // MARK: - Values of this package
    //
    // This package keeps its own values in stored properties, so they take no key and no slot in `storage`. Each one
    // is created on its first use in the runtime and kept until the runtime is torn down. A cached global keeps the
    // value it had on first use, so cache only values that JavaScript code is not expected to replace. For example,
    // don't cache a global that a polyfill may install or swap, such as `Promise`.

    /// Functions and property names that many conversions and calls use.
    internal var commonValues: CommonValues?

    /// The global `Date` constructor and the `Date` functions that the conversions call.
    internal var dateFunctions: DateFunctions?

    /// `Reflect.defineProperty` and the property names of a descriptor.
    internal var definePropertyFunction: DefinePropertyFunction?

    /// The global `Symbol` function, `Symbol.for`, and the well-known symbols read so far.
    internal var symbols: JavaScriptSymbol.Cache?

    /// The intrinsic `TypedArray.prototype` getters (`Symbol.toStringTag`, `byteLength`, `byteOffset`, `length`,
    /// `buffer`).
    internal var typedArrayGetters: JavaScriptTypedArray.Getters?

    internal func value<Value>(for key: Key<Value>) -> Value? {
      guard key.index < storage.count, let value = storage[key.index] else {
        return nil
      }
      // The key's type guarantees the type of the value stored under it.
      return unsafeDowncast(value, to: Value.self)
    }

    internal func unretainedValue<Value>(for key: Key<Value>) -> Unmanaged<Value>? {
      guard key.index < storage.count, let value = storage[key.index] else {
        return nil
      }
      // The key's type guarantees the type of the value stored under it.
      return Unmanaged.passUnretained(unsafeDowncast(value, to: Value.self))
    }

    internal mutating func store<Value>(_ value: Value, for key: Key<Value>) {
      if key.index >= storage.count {
        storage.append(contentsOf: repeatElement(nil, count: key.index - storage.count + 1))
      }
      storage[key.index] = value
    }

    /// Releases all cached values. They often hold JSI objects, which must be destroyed before the
    /// runtime they belong to.
    internal mutating func clear() {
      // A new cache also releases the stored properties, including ones that are added later. No cached value uses
      // another one, so the order of the release doesn't matter. The old values are released before the new cache is
      // stored, so the deinit of a cached value must not use the cache.
      self = Cache()
    }
  }

  /// Returns the value cached under `key`, creating it with `make` the first time the key is used in
  /// this runtime. If `make` throws, nothing is cached and the next call tries again.
  ///
  /// `make` may look up other cached values, for example to build a prototype from a cached
  /// constructor.
  @JavaScriptActor
  public func cached<Value>(_ key: Cache.Key<Value>, _ make: () throws -> Value) rethrows -> Value {
    if let value = cache.value(for: key) {
      return value
    }
    // Call `make` without accessing the cache, so that the lookups it does itself don't overlap with
    // an access in progress here.
    let value = try make()
    cache.store(value, for: key)
    return value
  }

  /// Returns the value cached under `key` without retaining it, or `nil` when there is none. The cache keeps the value
  /// until the runtime is destroyed, and it never replaces a value.
  @_spi(Internal)
  @JavaScriptActor
  public func unretainedCachedValue<Value>(for key: Cache.Key<Value>) -> Unmanaged<Value>? {
    return cache.unretainedValue(for: key)
  }

  /// Like ``cached(_:_:)`` for a non-copyable value such as a `JavaScriptFunction`, which can't be a
  /// cache value itself: the value is kept in a `JavaScriptRef` under `key` and `body` borrows it.
  /// Returns what `body` returns.
  @JavaScriptActor
  public func withCached<Value: JavaScriptType & ~Copyable, R: ~Copyable>(
    _ key: Cache.Key<JavaScriptRef<Value>>,
    _ make: () throws -> Value,
    _ body: (borrowing Value) throws -> R
  ) rethrows -> R {
    let ref = try cached(key) {
      return JavaScriptRef(try make())
    }
    // The ref is created holding a value and nothing takes it out, so the unwrap can't fail.
    return try ref.withUnwrappedValue(body)!
  }
}

/// The index for the next created ``JavaScriptRuntime/Cache/Key``. Keys can be created on any thread,
/// for example by initializing a `static let`, so the counter is behind a lock. That costs nothing on
/// the lookup path, since each key takes an index only once.
private let nextCacheKeyIndex = OSAllocatedUnfairLock(initialState: 0)
