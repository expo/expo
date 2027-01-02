// Copyright 2022-present 650 Industries. All rights reserved.

#pragma once

#ifdef __cplusplus

#include <cassert>
#include <cstring>
#include <new>
#include <swift/bridging>
#include <type_traits>
#include <utility>
#include <TargetConditionals.h>
#if defined(__ARM_NEON)
#include <arm_neon.h>
#endif

// `jsi.h` only forward-declares `jsi::Instrumentation`.
#include <jsi/instrumentation.h>

#include "HostFunctionClosure.h"
#include "CppError.h"
#include "IRuntimeCompat.h"
#include "MappedFileBuffer.h"
#include "MemoryBuffer.h"
#include "Public/NativeState.h"
#include "TypedArray.h"

namespace jsi = facebook::jsi;

// All pointers in this header are non-null by default. Use `_Nullable` for
// pointers that may legitimately be null (e.g. `getNativeState` return value).
#pragma clang assume_nonnull begin

namespace expo {

/**
 Upcasts a `jsi::Runtime&` to a `jsi::IRuntime&`. RN 0.86 split the JSI API into
 the abstract `IRuntime` base and concrete `Runtime` derived class — most
 value/object/function methods now take `IRuntime&`. Swift's C++ interop does
 not auto-upcast between two `SwiftImportAs: reference` types, so Swift can't
 pass a `Runtime` reference where `IRuntime` is expected without this helper.
 */
inline jsi::IRuntime &iruntime(jsi::Runtime &runtime) noexcept {
  return runtime;
}

inline jsi::Value valueFromFunction(jsi::IRuntime &runtime, const jsi::Function &function) {
  return jsi::Value(runtime, function);
}

// Clones the function's handle into an object. The intermediate value is a C++ temporary, so its
// rvalue `getObject` moves the handle on instead of cloning it a second time.
inline jsi::Object objectFromFunction(jsi::IRuntime &runtime, const jsi::Function &function) {
  return jsi::Value(runtime, function).getObject(runtime);
}

// Clones the array's handle into an object. The intermediate value is a C++ temporary, so its
// rvalue `getObject` moves the handle on instead of cloning it a second time.
inline jsi::Object objectFromArray(jsi::IRuntime &runtime, const jsi::Array &array) {
  return jsi::Value(runtime, array).getObject(runtime);
}

// `jsi::Object::create` takes the prototype as a value, so the prototype's handle is cloned into one.
inline jsi::Object createObjectWithPrototype(jsi::IRuntime &runtime, const jsi::Object &prototype) {
  return jsi::Object::create(runtime, jsi::Value(runtime, prototype));
}

// `jsi::Object::setProperty` is a template function that Swift does not support. We need to provide specialized versions.
// They take a `jsi::PropNameID` rather than a `const char *`: JSI treats a `const char *` name as ASCII,
// which mangles non-ASCII property names coming from Swift strings.
inline void setProperty(jsi::IRuntime &runtime, const jsi::Object &object, const jsi::PropNameID &name, const jsi::Value &value) {
  object.setProperty(runtime, name, value);
}

inline void setProperty(jsi::IRuntime &runtime, const jsi::Array &array, const jsi::PropNameID &name, const jsi::Value &value) {
  array.setProperty(runtime, name, value);
}

inline void setValueAtIndex(jsi::IRuntime &runtime, const jsi::Array &array, size_t index, const jsi::Value &value) {
  array.setValueAtIndex(runtime, index, value);
}

/**
 Destroys `count` values in place. `jsi::Value::~Value()` is out-of-line in the engine library, so it's
 called only for a value that holds an engine handle.
 */
inline void destroyValues(jsi::Value *_Nonnull values, size_t count) noexcept {
  for (size_t i = 0; i < count; i++) {
    jsi::Value &value = values[i];
    if (!value.isUndefined() && !value.isNull() && !value.isBool() && !value.isNumber()) {
      value.~Value();
    }
  }
}

/**
 Creates an array for `pushValues` to fill with `length` values. React Native 0.86 added `IRuntime::push`,
 so there the array starts empty and grows with each push. On older versions it starts with all `length`
 slots, which `pushValues` sets by index.
 */
inline jsi::Array createArrayForPushing(jsi::IRuntime &runtime, size_t length) {
#if defined(REACT_NATIVE_VERSION_MAJOR) && defined(REACT_NATIVE_VERSION_MINOR) && \
    (REACT_NATIVE_VERSION_MAJOR > 0 || REACT_NATIVE_VERSION_MINOR >= 86)
  (void)length;
  return jsi::Array(runtime, 0);
#else
  return jsi::Array(runtime, length);
#endif
}

/**
 Pushes `count` values to the end of an array from `createArrayForPushing` that already holds `index` values,
 then destroys them, so the memory can take the next values. On React Native 0.86 and later this is one engine
 call.
 */
inline void pushValues(
  jsi::IRuntime &runtime,
  const jsi::Array &array,
  size_t index,
  jsi::Value *_Nonnull values,
  size_t count
) {
#if defined(REACT_NATIVE_VERSION_MAJOR) && defined(REACT_NATIVE_VERSION_MINOR) && \
    (REACT_NATIVE_VERSION_MAJOR > 0 || REACT_NATIVE_VERSION_MINOR >= 86)
  (void)index;
  runtime.push(array, values, count);
#else
  for (size_t i = 0; i < count; i++) {
    array.setValueAtIndex(runtime, index + i, values[i]);
  }
#endif
  destroyValues(values, count);
}

inline void setArrayLength(jsi::IRuntime &runtime, const jsi::Array &array, long length) {
  auto oldLength = (int)array.size(runtime);
  auto newLength = (int)length;

  if (newLength != oldLength) {
    array.setProperty(runtime, "length", jsi::Value(newLength));
  }
  if (newLength > oldLength) {
    array.getPropertyAsFunction(runtime, "fill").callWithThis(runtime, array, {
      jsi::Value::undefined(),
      jsi::Value(oldLength),
      jsi::Value(newLength)
    });
  }
}

inline jsi::Value getProperty(jsi::IRuntime &runtime, const jsi::Array &array, const jsi::PropNameID &name) {
  return array.getProperty(runtime, name);
}

#if TARGET_OS_OSX
// react-native-macos (RN 0.81) lacks `jsi::Object::getProperty(Runtime&, const Value&)`,
// so Swift can't look up a property by a JS Value. Provide a `const char*`-keyed wrapper
// to use when iterating own property names.
// TODO: remove when react-native-macos catches up to RN 0.85.
inline jsi::Value getProperty(jsi::IRuntime &runtime, const jsi::Object &object, const char *name) {
  return object.getProperty(runtime, name);
}
#endif

inline jsi::Value valueFromArray(jsi::IRuntime &runtime, const jsi::Array &array) {
  return jsi::Value(runtime, array);
}

// Move the handle of an object, an array, a function, an array buffer, a BigInt or a symbol into a
// new value, without the clone of the copying counterparts. The source is left empty, so it must not
// be used afterwards.
inline jsi::Value takeValueFromObject(jsi::Object &object) noexcept {
  return jsi::Value(std::move(object));
}

inline jsi::Value takeValueFromArray(jsi::Array &array) noexcept {
  return jsi::Value(std::move(array));
}

inline jsi::Value takeValueFromFunction(jsi::Function &function) noexcept {
  return jsi::Value(std::move(function));
}

inline jsi::Value takeValueFromArrayBuffer(jsi::ArrayBuffer &arrayBuffer) noexcept {
  return jsi::Value(std::move(arrayBuffer));
}

inline jsi::Value takeValueFromBigInt(jsi::BigInt &bigInt) noexcept {
  return jsi::Value(std::move(bigInt));
}

inline jsi::Value takeValueFromSymbol(jsi::Symbol &symbol) noexcept {
  return jsi::Value(std::move(symbol));
}

// Clones a value's handle into an array, a function, or an array buffer. `value.getObject(runtime)`
// clones the handle once, and the rvalue `getArray`, `getFunction`, and `getArrayBuffer` move it on.
// Calling the two steps from Swift clones it twice, since Swift only calls the `const&` overloads.
inline jsi::Array arrayFromValue(jsi::IRuntime &runtime, const jsi::Value &value) {
  return value.getObject(runtime).getArray(runtime);
}

inline jsi::Function functionFromValue(jsi::IRuntime &runtime, const jsi::Value &value) {
  return value.getObject(runtime).getFunction(runtime);
}

inline jsi::ArrayBuffer arrayBufferFromValue(jsi::IRuntime &runtime, const jsi::Value &value) {
  return value.getObject(runtime).getArrayBuffer(runtime);
}

// Moves the `jsi::String` out of the temporary value returned by `getValueAtIndex`, skipping the
// handle clone that Swift's `const&` call to `getString` performs.
inline jsi::String stringAtIndex(jsi::IRuntime &runtime, const jsi::Array &array, size_t index) {
  return array.getValueAtIndex(runtime, index).getString(runtime);
}

inline const jsi::Value valueFromError(jsi::IRuntime &runtime, const jsi::JSError &error) {
  return jsi::Value(runtime, error.value());
}

inline std::string messageFromError(const jsi::JSError &error) {
  return error.getMessage();
}

inline jsi::JSError errorFromValue(jsi::IRuntime &runtime, jsi::Value value) {
  return jsi::JSError(runtime, std::move(value));
}

inline std::shared_ptr<const jsi::Buffer> makeSharedStringBuffer(const std::string &source) noexcept {
  return std::make_shared<jsi::StringBuffer>(source);
}

inline jsi::Function createHostFunction(jsi::IRuntime &runtime, const jsi::PropNameID &propName, HostFunctionClosure *closure) {
  auto closurePtr = std::shared_ptr<HostFunctionClosure>(closure);
  return jsi::Function::createFromHostFunction(runtime, propName, 0, [closurePtr](jsi::Runtime &runtime, const jsi::Value &thisValue, const jsi::Value *_Nonnull args, size_t count) -> jsi::Value {
    jsi::Value result;
    // If the Swift closure stored a pending error, rethrow its JSError directly
    // to preserve all properties (message, code, stack, etc.).
    if (closurePtr->call(thisValue, args, count, result)) {
      CppError::rethrowCurrent();
    }
    return result;
  });
}

inline jsi::Function createHostFunction(jsi::IRuntime &runtime, const char *name, HostFunctionClosure *closure) {
  jsi::PropNameID propName = jsi::PropNameID::forAscii(runtime, name);
  return createHostFunction(runtime, propName, closure);
}

/**
 Returns whether `object` is backed by any `jsi::HostObject` subclass — this includes
 host objects created by `expo::HostObject::makeObject`, by other React Native subsystems,
 and by JS engines themselves. Wraps the templated `jsi::Object::isHostObject<T>` so the
 check is callable from Swift, where C++ function templates cannot be imported directly.
 */
inline bool isHostObject(jsi::IRuntime &runtime, const jsi::Object &object) {
  return object.isHostObject<jsi::HostObject>(runtime);
}

inline jsi::Value evaluateJavaScript(jsi::IRuntime &runtime, const std::shared_ptr<const jsi::Buffer>& buffer, const std::string& sourceURL) {
  return expo::CppError::tryCatch(runtime, [&] {
    return runtime.evaluateJavaScript(buffer, sourceURL);
  });
}

// Evaluates a file that holds JavaScript source or Hermes bytecode. The buffer is made inside `tryCatch`,
// because it throws when it cannot open or map the file.
inline jsi::Value evaluateJavaScriptFile(jsi::IRuntime &runtime, const char *path, const char *sourceURL) {
  return expo::CppError::tryCatch(runtime, [&] {
    return runtime.evaluateJavaScript(std::make_shared<MappedFileBuffer>(path), sourceURL);
  });
}

/// Creates a `jsi::Value` by parsing a UTF-8 JSON buffer directly in the engine.
/// Passes a non-null sentinel byte and length 0 when `json` is null so an empty buffer throws a JS
/// `SyntaxError` rather than passing a null pointer or reading past the sentinel.
inline jsi::Value createValueFromJsonUtf8(
  jsi::IRuntime &runtime,
  const void *_Nullable json,
  size_t length
) {
  static constexpr uint8_t empty = 0;
  return expo::CppError::tryCatch(runtime, [&] {
    return jsi::Value::createFromJsonUtf8(
      runtime,
      json ? static_cast<const uint8_t *>(json) : &empty,
      json ? length : 0
    );
  });
}

// `jsi::Instrumentation` is not imported into Swift, so reach it from here.
inline void collectGarbage(jsi::IRuntime &runtime, const std::string &cause) {
  runtime.instrumentation().collectGarbage(cause);
}

// MARK: - Result slots

// Construct a host callback's result in place in the engine's result slot. `::new (slot) T(...)` is
// placement new: it runs the constructor on existing memory and allocates nothing. These `jsi::Value`
// constructors are inline, so each helper is two stores, whereas a move-assignment into the slot
// calls `Value::~Value()` and `Value::Value(Value&&)`, both out-of-line in the engine library.
//
// Placement new does not destroy the slot's previous contents, so the slot must hold a value that
// owns nothing; an object or string there would leak its engine handle. Both callers,
// `createHostFunction` and `HostObject::get`, pass a default-constructed slot. The Swift side,
// `JavaScriptValue.write(_:to:)`, picks the helper by kind for a value without a runtime and moves
// any other value's handle into the slot the same way, through `emplaceMovedValue`.
inline void emplaceUndefined(jsi::Value *_Nonnull slot) noexcept {
  ::new (slot) jsi::Value();
}

inline void emplaceNull(jsi::Value *_Nonnull slot) noexcept {
  ::new (slot) jsi::Value(nullptr);
}

inline void emplaceBool(jsi::Value *_Nonnull slot, bool value) noexcept {
  ::new (slot) jsi::Value(value);
}

inline void emplaceNumber(jsi::Value *_Nonnull slot, double value) noexcept {
  ::new (slot) jsi::Value(value);
}

/**
 Creates a string from UTF-8 bytes straight in the slot. Placement new, like the helpers above: the slot must
 hold a value that owns nothing. The `jsi::String` is moved into the value with the inline constructors, so
 the only engine call is the one that creates the string.
 */
inline void emplaceStringFromUtf8(jsi::Value *_Nonnull slot, jsi::IRuntime &runtime, const uint8_t *_Nonnull utf8, size_t length) {
  ::new (slot) jsi::Value(jsi::String::createFromUtf8(runtime, utf8, length));
}

/**
 Moves the value at `source` into the engine's result slot. Placement new, like the `emplace*`
 helpers above: the slot must hold a value that owns nothing. `source` is left holding a null
 pointer, so destroying it afterwards releases nothing.
 */
inline void emplaceMovedValue(jsi::Value *_Nonnull slot, jsi::Value *_Nonnull source) noexcept {
  ::new (slot) jsi::Value(std::move(*source));
}

/**
 Moves the object at `source` into the slot as an object value. Placement new, like the helpers above: the slot
 must hold a value that owns nothing. `source` is left holding a null pointer, so destroying it afterwards
 releases nothing.
 */
inline void emplaceMovedObject(jsi::Value *_Nonnull slot, jsi::Object *_Nonnull source) noexcept {
  ::new (slot) jsi::Value(std::move(*source));
}

/**
 Same as `emplaceMovedObject`, for an array.
 */
inline void emplaceMovedArray(jsi::Value *_Nonnull slot, jsi::Array *_Nonnull source) noexcept {
  ::new (slot) jsi::Value(std::move(*source));
}

/**
 Moves the value at `source` into the slot. Placement new, like the helpers above: the slot must hold a
 value that owns nothing. A value without an engine handle (undefined, null, a boolean or a number) is
 copied with the inline constructors, which skips the out-of-line `jsi::Value` move.
 */
inline void emplaceValue(jsi::Value *_Nonnull slot, jsi::Value *_Nonnull source) noexcept {
  if (source->isNumber()) {
    ::new (slot) jsi::Value(source->getNumber());
  } else if (source->isBool()) {
    ::new (slot) jsi::Value(source->getBool());
  } else if (source->isNull()) {
    ::new (slot) jsi::Value(nullptr);
  } else if (source->isUndefined()) {
    ::new (slot) jsi::Value();
  } else {
    ::new (slot) jsi::Value(std::move(*source));
  }
}

/**
 Copies a `jsi::Value` without going through the out-of-line `jsi::Value(IRuntime&, const Value&)`
 constructor for primitive kinds (`number`, `bool`, `null`, `undefined`). Pointer kinds clone their
 engine handle via `jsi::Value(runtime, source)`.
 */
inline jsi::Value copyValue(jsi::IRuntime &runtime, const jsi::Value &source) {
  if (source.isNumber()) {
    return jsi::Value(source.getNumber());
  }
  if (source.isBool()) {
    return jsi::Value(source.getBool());
  }
  if (source.isNull()) {
    return jsi::Value(nullptr);
  }
  if (source.isUndefined()) {
    return jsi::Value();
  }
  return jsi::Value(runtime, source);
}

/**
 Creates a string value straight from UTF-8 bytes. The `jsi::String` returned by `createFromUtf8`
 is moved into the value, so the engine allocates one handle. Going through `jsi::Value(runtime,
 const jsi::String &)` from Swift instead clones the handle and then releases the original.
 */
inline jsi::Value createStringValueFromUtf8(jsi::IRuntime &runtime, const uint8_t *_Nonnull utf8, size_t length) {
  return jsi::Value(jsi::String::createFromUtf8(runtime, utf8, length));
}

inline jsi::Value callFunction(jsi::IRuntime &runtime, const jsi::Function &function, const jsi::Value *_Nullable args, size_t count) {
  return expo::CppError::tryCatch(runtime, [&] {
    return function.call(runtime, args, count);
  });
}

/**
 Calls `function` and moves its result into `result`. Returns `false` when the call throws, so the caller reads
 the error from `CppError::takeCurrent()` only then.
 */
inline bool callFunctionInto(jsi::IRuntime &runtime, const jsi::Function &function, const jsi::Value *_Nullable args, size_t count, jsi::Value *_Nonnull result) {
  return expo::CppError::tryCatchSucceeded(runtime, [&] {
    *result = function.call(runtime, args, count);
  });
}

inline bool getPropertyInto(
  jsi::IRuntime &runtime,
  const jsi::Object &object,
  const jsi::PropNameID &name,
  jsi::Value *_Nonnull result
) {
  return expo::CppError::tryCatchSucceeded(runtime, [&] {
    *result = object.getProperty(runtime, name);
  });
}

inline bool getPropertyInto(
  jsi::IRuntime &runtime,
  const jsi::Object &object,
  const jsi::String &name,
  jsi::Value *_Nonnull result
) {
  return expo::CppError::tryCatchSucceeded(runtime, [&] {
    *result = object.getProperty(runtime, name);
  });
}

inline bool getPropertyNamesInto(
  jsi::IRuntime &runtime,
  const jsi::Object &object,
  jsi::Value *_Nonnull result
) {
  return expo::CppError::tryCatchSucceeded(runtime, [&] {
    *result = jsi::Value(object.getPropertyNames(runtime));
  });
}

inline bool getValueAtIndexInto(
  jsi::IRuntime &runtime,
  const jsi::Array &array,
  size_t index,
  jsi::Value *_Nonnull result
) {
  return expo::CppError::tryCatchSucceeded(runtime, [&] {
    *result = array.getValueAtIndex(runtime, index);
  });
}

inline jsi::Value callFunctionWithThis(jsi::IRuntime &runtime, const jsi::Function &function, const jsi::Object &jsThis, const jsi::Value *_Nullable args, size_t count) {
  return expo::CppError::tryCatch(runtime, [&] {
    return function.callWithThis(runtime, jsThis, args, count);
  });
}

/**
 Calls `defineProperty`, the runtime's `Reflect.defineProperty`, on `object` with a new descriptor that holds
 `value` (when `hasValue` is set) and all three attributes. `Reflect.defineProperty` keeps an attribute that
 the descriptor leaves out when the property exists, so a `false` attribute is written too. Taking the function
 and the descriptor keys from the caller lets it create them once per runtime, and building the descriptor and
 the arguments here avoids a round trip through Swift for each of them.
 */
inline void defineProperty(
  jsi::IRuntime &runtime,
  const jsi::Function &defineProperty,
  const jsi::PropNameID &configurableKey,
  const jsi::PropNameID &enumerableKey,
  const jsi::PropNameID &writableKey,
  const jsi::PropNameID &valueKey,
  const jsi::Object &object,
  const uint8_t *_Nonnull nameUtf8,
  size_t nameLength,
  const jsi::Value &value,
  bool hasValue,
  bool writable,
  bool enumerable,
  bool configurable
) {
  expo::CppError::tryCatch(runtime, [&] {
    jsi::Object descriptor(runtime);
    descriptor.setProperty(runtime, configurableKey, configurable);
    descriptor.setProperty(runtime, enumerableKey, enumerable);
    descriptor.setProperty(runtime, writableKey, writable);
    if (hasValue) {
#if defined(REACT_NATIVE_VERSION_MAJOR) && defined(REACT_NATIVE_VERSION_MINOR) && \
    (REACT_NATIVE_VERSION_MAJOR > 0 || REACT_NATIVE_VERSION_MINOR >= 86)
      // `Object::setProperty` clones a `const Value &` before it sets it; `setPropertyValue` doesn't. Before
      // React Native 0.86, `setPropertyValue` is protected.
      runtime.setPropertyValue(descriptor, valueKey, value);
#else
      descriptor.setProperty(runtime, valueKey, value);
#endif
    }
    defineProperty.call(runtime, object, jsi::String::createFromUtf8(runtime, nameUtf8, nameLength), descriptor);
    return jsi::Value::undefined();
  });
}

inline jsi::Value callAsConstructor(jsi::IRuntime &runtime, const jsi::Function &function, const jsi::Value *_Nullable args, size_t count) {
  return expo::CppError::tryCatch(runtime, [&] {
    return function.callAsConstructor(runtime, args, count);
  });
}

// MARK: - String

/**
 Invokes `callback` with the engine's internal representation of `string`, chunk by chunk
 (see `jsi::Runtime::getStringData` docs). On RN 0.86+ the method is public on `IRuntime` and is
 called directly. On older versions (e.g. react-native-macos 0.81) it is a protected member of
 `jsi::Runtime`, which Swift cannot call, so this wrapper routes through the public
 `jsi::String::getStringData` template helper instead. That adds one extra indirect call per chunk,
 negligible next to the copy/transcode of the chunk itself.
 The callback's pointer parameters mirror the unannotated `jsi.h` signature, so the same Swift
 function can be passed to either.
 */
inline void getStringData(
  jsi::IRuntime &runtime,
  const jsi::String &string,
  void *ctx,
  void (*callback)(void *_Nullable ctx, bool ascii, const void *_Nullable data, size_t num)
) {
#if defined(REACT_NATIVE_VERSION_MAJOR) && defined(REACT_NATIVE_VERSION_MINOR) && \
    (REACT_NATIVE_VERSION_MAJOR > 0 || REACT_NATIVE_VERSION_MINOR >= 86)
  runtime.getStringData(string, ctx, callback);
#else
  auto forward = [ctx, callback](bool ascii, const void *data, size_t num) {
    callback(ctx, ascii, data, num);
  };
  string.getStringData(runtime, forward);
#endif
}

/**
 Same as `getStringData`, but for a `jsi::PropNameID`.
 */
inline void getPropNameIdData(
  jsi::IRuntime &runtime,
  const jsi::PropNameID &propNameId,
  void *ctx,
  void (*callback)(void *_Nullable ctx, bool ascii, const void *_Nullable data, size_t num)
) {
#if defined(REACT_NATIVE_VERSION_MAJOR) && defined(REACT_NATIVE_VERSION_MINOR) && \
    (REACT_NATIVE_VERSION_MAJOR > 0 || REACT_NATIVE_VERSION_MINOR >= 86)
  runtime.getPropNameIdData(propNameId, ctx, callback);
#else
  auto forward = [ctx, callback](bool ascii, const void *data, size_t num) {
    callback(ctx, ascii, data, num);
  };
  propNameId.getPropNameIdData(runtime, forward);
#endif
}

/**
 Whether every one of the `count` UTF-16 code units is ASCII. Stops at the first block with a
 non-ASCII unit, so text that starts with one costs almost nothing.
 */
inline bool isAsciiUtf16(const uint16_t *units, size_t count) noexcept {
  size_t index = 0;
#if defined(__ARM_NEON)
  for (; index + 32 <= count; index += 32) {
    uint16x8_t a = vorrq_u16(vld1q_u16(units + index), vld1q_u16(units + index + 8));
    uint16x8_t b = vorrq_u16(vld1q_u16(units + index + 16), vld1q_u16(units + index + 24));
    if (vmaxvq_u16(vorrq_u16(a, b)) > 0x7F) {
      return false;
    }
  }
#endif
  uint16_t accumulated = 0;
  for (; index < count; index++) {
    accumulated |= units[index];
  }
  return accumulated <= 0x7F;
}

/**
 Writes the low byte of each of the `count` UTF-16 code units to `output`. For ASCII-only units,
 that is their UTF-8 encoding.
 */
inline void narrowUtf16(const uint16_t *units, size_t count, uint8_t *output) noexcept {
  size_t index = 0;
#if defined(__ARM_NEON)
  for (; index + 16 <= count; index += 16) {
    uint8x8_t low = vmovn_u16(vld1q_u16(units + index));
    uint8x8_t high = vmovn_u16(vld1q_u16(units + index + 8));
    vst1q_u8(output + index, vcombine_u8(low, high));
  }
#endif
  for (; index < count; index++) {
    output[index] = static_cast<uint8_t>(units[index]);
  }
}

template <typename T>
class Borrowed;

/**
 Reaches the protected `jsi::Runtime` statics that let a derived class wrap a `PointerValue` in a
 `jsi::Pointer` subclass. Never instantiated: it derives from `jsi::Runtime` only for that access.
 Restricted to `Borrowed<T>` so callers can't accidentally construct a non-owning `T` whose
 destructor would release the borrowed handle.
 */
class PointerValueAccess : public jsi::Runtime {
 public:
  PointerValueAccess() = delete;

 private:
  template <typename T>
  friend class Borrowed;

  template <typename T>
  static T borrow(const jsi::Value &value) noexcept {
    static_assert(
      std::is_same_v<jsi::Object, T> ||
        std::is_same_v<jsi::String, T> ||
        std::is_same_v<jsi::BigInt, T> ||
        std::is_same_v<jsi::Symbol, T>,
      "jsi::Value cannot hold this jsi::Pointer subclass"
    );
    // Gate on `DEBUG` as well as `!NDEBUG`: Swift's Clang importer does not define `NDEBUG` in
    // Release builds, so bare `assert(...)` would compile into Release and block inlining.
#if defined(DEBUG) && !defined(NDEBUG)
    if constexpr (std::is_same_v<jsi::Object, T>) {
      assert(value.isObject() && "Borrowed<jsi::Object> requires an object jsi::Value");
    } else if constexpr (std::is_same_v<jsi::String, T>) {
      assert(value.isString() && "Borrowed<jsi::String> requires a string jsi::Value");
    } else if constexpr (std::is_same_v<jsi::BigInt, T>) {
      assert(value.isBigInt() && "Borrowed<jsi::BigInt> requires a BigInt jsi::Value");
    } else if constexpr (std::is_same_v<jsi::Symbol, T>) {
      assert(value.isSymbol() && "Borrowed<jsi::Symbol> requires a Symbol jsi::Value");
    }
#endif
    return make<T>(const_cast<PointerValue *>(getPointerValue(value)));
  }

  template <typename T>
  static T borrow(const jsi::Pointer &pointer) noexcept {
    static_assert(std::is_base_of_v<jsi::Pointer, T>, "T must derive from jsi::Pointer");
    return make<T>(const_cast<PointerValue *>(getPointerValue(pointer)));
  }
} __attribute__((availability(swift, unavailable)));

/**
 Non-owning view of a `jsi::Pointer` subclass (`jsi::Object`, `jsi::String`, `jsi::BigInt`,
 `jsi::TypedArray`) borrowed from an existing `jsi::Value` or `jsi::Object` without cloning its
 handle. `value_` is a variant member of an anonymous union, so `~Borrowed() noexcept {}` skips
 calling `~T()` and leaves the underlying `PointerValue` owned by the source. The source must
 outlive the `Borrowed<T>`.
 */
template <typename T>
class Borrowed {
  static_assert(std::is_base_of_v<jsi::Pointer, T>, "Borrowed<T> requires a jsi::Pointer subclass");

 public:
  explicit Borrowed(const jsi::Value &value) noexcept
    : value_(PointerValueAccess::borrow<T>(value)) {}

  template <typename U = T, std::enable_if_t<std::is_base_of_v<jsi::Object, U>, int> = 0>
  explicit Borrowed(const jsi::Object &object) noexcept
    : value_(PointerValueAccess::borrow<T>(object)) {}

  Borrowed(const jsi::Value &&) = delete;
  Borrowed(const jsi::Object &&) = delete;

  ~Borrowed() noexcept {}

  Borrowed(const Borrowed &) = delete;
  Borrowed &operator=(const Borrowed &) = delete;
  // Swift's `SWIFT_NONCOPYABLE` C++ interop requires a move constructor to import a non-copyable
  // value type. Moving only copies the non-owning `PointerValue*` and leaves `other` inert (`~Borrowed()` is empty).
  Borrowed(Borrowed &&other) noexcept
    : value_(PointerValueAccess::borrow<T>(other.value_)) {}
  Borrowed &operator=(Borrowed &&) = delete;

  const T &operator*() const noexcept {
    return value_;
  }

  const T *_Nonnull operator->() const noexcept {
    return &value_;
  }

  // Takes a pointer to a pinned `Borrowed` (e.g. from Swift's `withUnsafeBytes(of:)`), so Swift
  // callers cannot obtain a raw pointer into an unpinned temporary `Borrowed`.
  static const T *_Nonnull unsafePointer(const Borrowed *_Nonnull borrowed) noexcept {
    return &borrowed->value_;
  }

 private:
  union {
    T value_;
  };
} SWIFT_NONCOPYABLE;

using BorrowedObject = Borrowed<jsi::Object>;
using BorrowedBigInt = Borrowed<jsi::BigInt>;
using BorrowedString = Borrowed<jsi::String>;

inline bool isTypedArrayValue([[maybe_unused]] jsi::IRuntime &runtime, [[maybe_unused]] const jsi::Value &value) noexcept {
#if EXPO_JSI_HAS_RN_086
  if (!value.isObject()) {
    return false;
  }
  Borrowed<jsi::Object> object(value);
  try {
    return runtime.isTypedArray(*object);
  } catch (const jsi::JSIException &) {
    return false;
  }
#else
  abortUnsupportedRNVersion(__func__);
#endif
}

/**
 * Reads `byteLength`, `byteOffset`, and `length` from a TypedArray object using JSI's RN 0.86+
 * `IRuntime` TypedArray accessors. Only call when `hasNativeTypedArraySupport()` is `true` and
 * `jsObj` has been verified as a TypedArray.
 */
inline TypedArrayProperties getNativeTypedArrayProperties(
  [[maybe_unused]] jsi::IRuntime &runtime,
  [[maybe_unused]] const jsi::Object &jsObj
) {
#if EXPO_JSI_HAS_RN_086
  Borrowed<jsi::TypedArray> ta(jsObj);
  return {
    runtime.byteLength(*ta),
    runtime.byteOffset(*ta),
    runtime.length(*ta),
  };
#else
  abortUnsupportedRNVersion(__func__);
#endif
}

/**
 * Returns the backing `ArrayBuffer` of a TypedArray using JSI's RN 0.86+ accessor.
 * Only call when `hasNativeTypedArraySupport()` is `true` and `jsObj` has been verified as a TypedArray.
 */
inline jsi::ArrayBuffer getNativeTypedArrayBuffer(
  [[maybe_unused]] jsi::IRuntime &runtime,
  [[maybe_unused]] const jsi::Object &jsObj
) {
#if EXPO_JSI_HAS_RN_086
  return runtime.buffer(*Borrowed<jsi::TypedArray>(jsObj));
#else
  abortUnsupportedRNVersion(__func__);
#endif
}

/**
 * If `value` is a `Uint8Array` (RN 0.86+), invokes `callback` with its raw data pointer and byte
 * length while keeping its backing `ArrayBuffer` alive, and returns `true`. Otherwise returns `false`
 * without calling `callback`. Avoids handle clones and JS property lookups on Hermes V1, and catches
 * `jsi::JSIException` so engines using `jsi::Runtime`'s default fallbacks return `false` safely.
 */
inline bool withUint8ArrayBytes(
  [[maybe_unused]] jsi::IRuntime &runtime,
  [[maybe_unused]] const jsi::Value &value,
  [[maybe_unused]] void *ctx,
  [[maybe_unused]] void (*callback)(void *_Nonnull ctx, const uint8_t *_Nullable data, size_t byteLength)
) noexcept {
#if EXPO_JSI_HAS_RN_086
  if (!value.isObject()) {
    return false;
  }
  Borrowed<jsi::Object> object(value);
  try {
    if (!runtime.isUint8Array(*object)) {
      return false;
    }
    Borrowed<jsi::TypedArray> ta(*object);
    size_t byteLength = runtime.byteLength(*ta);
    if (byteLength == 0) {
      callback(ctx, nullptr, 0);
      return true;
    }
    size_t byteOffset = runtime.byteOffset(*ta);
    jsi::ArrayBuffer buffer = runtime.buffer(*ta);
    uint8_t *base = buffer.data(runtime);
    callback(ctx, base != nullptr ? base + byteOffset : nullptr, byteLength);
    return true;
  } catch (const jsi::JSIException &) {
    return false;
  }
#else
  abortUnsupportedRNVersion(__func__);
#endif
}

// MARK: - Promises & Errors

/**
 Moves the value out of `*source` and leaves `undefined` in its place, without cloning handles.
 */
inline jsi::Value takeJSIValue(jsi::Value *_Nonnull source) noexcept {
  return std::exchange(*source, jsi::Value::undefined());
}

/**
 Calls a `jsi::Value` holding a function with one argument, discarding the return value.
 Borrows the function handle without cloning it or cloning `arg`.
 */
inline bool callValueAsFunctionIgnoringResult(
  jsi::IRuntime &runtime,
  const jsi::Value &functionValue,
  const jsi::Value &arg
) {
  return expo::CppError::tryCatchSucceeded(runtime, [&] {
    if (!functionValue.isObject()) {
      throw jsi::JSError(runtime, "Value is not a function");
    }
    Borrowed<jsi::Object> object(functionValue);
    if (!object->isFunction(runtime)) {
      throw jsi::JSError(runtime, "Value is not a function");
    }
    Borrowed<jsi::Function> function(*object);
    (void)function->call(runtime, &arg, size_t{1});
  });
}

/**
 Calls a `jsi::Value` holding a function with one argument, discarding both the return value and
 any thrown exception without populating `CppError`'s thread-local slot.
 */
inline void callValueAsFunctionIgnoringErrors(
  jsi::IRuntime &runtime,
  const jsi::Value &functionValue,
  const jsi::Value &arg
) noexcept {
  try {
    if (!functionValue.isObject()) {
      return;
    }
    Borrowed<jsi::Object> object(functionValue);
    if (!object->isFunction(runtime)) {
      return;
    }
    Borrowed<jsi::Function> function(*object);
    (void)function->call(runtime, &arg, size_t{1});
  } catch (...) {
  }
}

/**
 Reads `object[name]` and moves it to `*functionOut` when it is a function, without a clone. Leaves
 `*functionOut` unchanged otherwise. Returns `false` when reading the property throws, for example in a
 getter. The error is stored in `CppError` then.
 */
inline bool getFunctionProperty(
  jsi::IRuntime &runtime,
  const jsi::Object &object,
  const jsi::PropNameID &name,
  jsi::Value *_Nonnull functionOut
) {
  return expo::CppError::tryCatchSucceeded(runtime, [&] {
    jsi::Value property = object.getProperty(runtime, name);
    if (property.isObject() && Borrowed<jsi::Object>(property)->isFunction(runtime)) {
      *functionOut = std::move(property);
    }
  });
}

struct DeferredPromiseSlots {
  const jsi::IRuntime *_Nonnull runtime;
  jsi::Value *_Nonnull resolveOut;
  jsi::Value *_Nonnull rejectOut;
  bool captured = false;
} __attribute__((availability(swift, unavailable)));

inline DeferredPromiseSlots *_Nullable &currentDeferredPromiseSlots() noexcept __attribute__((availability(swift, unavailable))) {
  static thread_local DeferredPromiseSlots *slots = nullptr;
  return slots;
}

/**
 Creates a reusable native `Promise` executor `HostFunction` wrapped in a `jsi::Value` so callers
 can pass `&executor` directly to `callAsConstructor` without cloning on each promise creation.
 When invoked during `createDeferredPromiseTriple`, it stores the engine's `resolve` and `reject`
 arguments once into the active stack slots for the matching runtime.

 All promises of a runtime share this executor. A `Promise` polyfill that keeps an executor from an
 earlier `new Promise` and calls it while a later promise is under construction gives the later promise
 the settle functions of the earlier one. The later promise then never settles from native code. A
 JavaScript factory with one closure for each promise would avoid that, but costs a closure, a JavaScript
 call and an array for each promise.
 */
inline jsi::Value createDeferredPromiseExecutor(jsi::IRuntime &runtime) {
  return jsi::Value(jsi::Function::createFromHostFunction(
    runtime,
    jsi::PropNameID::forAscii(runtime, "deferredPromiseExecutor", 23),
    2,
    [](jsi::Runtime &rt, const jsi::Value &, const jsi::Value *_Nullable args, size_t count) -> jsi::Value {
      if (
        auto *slots = currentDeferredPromiseSlots();
        slots != nullptr &&
        !slots->captured &&
        slots->runtime == static_cast<const jsi::IRuntime *>(&rt)
      ) {
        slots->captured = true;
        if (args != nullptr) {
          if (count >= 1) {
            *slots->resolveOut = jsi::Value(rt, args[0]);
          }
          if (count >= 2) {
            *slots->rejectOut = jsi::Value(rt, args[1]);
          }
        }
      }
      return jsi::Value::undefined();
    }
  ));
}

/**
 Calls `new Promise(executor)` using the current global `Promise` constructor and the cached native
 executor, writing the resulting promise, resolve, and reject values directly into the out-parameters.
 */
inline bool createDeferredPromiseTriple(
  jsi::IRuntime &runtime,
  const jsi::PropNameID &promiseKey,
  const jsi::Value &executor,
  jsi::Value *_Nonnull promiseOut,
  jsi::Value *_Nonnull resolveOut,
  jsi::Value *_Nonnull rejectOut
) {
  return expo::CppError::tryCatchSucceeded(runtime, [&] {
    jsi::Value promiseCtorVal = runtime.global().getProperty(runtime, promiseKey);
    if (!promiseCtorVal.isObject()) {
      throw jsi::JSError(runtime, "Promise constructor is not available");
    }
    Borrowed<jsi::Object> ctorObj(promiseCtorVal);
    if (!ctorObj->isFunction(runtime)) {
      throw jsi::JSError(runtime, "Promise constructor is not a function");
    }
    Borrowed<jsi::Function> ctor(*ctorObj);

    DeferredPromiseSlots slots{&runtime, resolveOut, rejectOut};
    DeferredPromiseSlots *_Nullable &current = currentDeferredPromiseSlots();
    DeferredPromiseSlots *_Nullable previous = current;
    current = &slots;
    struct ScopeGuard {
      DeferredPromiseSlots *_Nullable &slot;
      DeferredPromiseSlots *_Nullable prev;
      ~ScopeGuard() noexcept {
        slot = prev;
      }
    } guard{current, previous};

    *promiseOut = ctor->callAsConstructor(runtime, &executor, size_t{1});
    if (!slots.captured) {
      throw jsi::JSError(
        runtime,
        "Could not create a promise that native code can settle: the global Promise constructor did not "
        "call its executor synchronously. Use the built-in Promise, or a polyfill that calls the executor "
        "while it constructs the promise."
      );
    }
  });
}

/**
 Creates a JS `Error` value with the given UTF-8 message, skipping `jsi::JSError`'s eager `.stack`
 and `.message` C++ string readback on RN 0.86+. Never throws into Swift.
 */
inline jsi::Value createErrorValue(
  jsi::IRuntime &runtime,
  const uint8_t *_Nonnull messageUtf8,
  size_t messageLength
) noexcept {
#if EXPO_JSI_HAS_RN_086
  try {
    return runtime.createError(jsi::String::createFromUtf8(runtime, messageUtf8, messageLength));
  } catch (...) {
    try {
      return jsi::Value(jsi::String::createFromUtf8(runtime, messageUtf8, messageLength));
    } catch (...) {
      return jsi::Value::undefined();
    }
  }
#else
  try {
    std::string message = messageLength == 0
      ? std::string()
      : std::string(reinterpret_cast<const char *>(messageUtf8), messageLength);
    return jsi::Value(runtime, jsi::JSError(runtime, std::move(message)).value());
  } catch (...) {
    return jsi::Value::undefined();
  }
#endif
}

/**
 Creates a JS `Error` value with the given UTF-8 message and attaches a string `code` property.
 Never throws into Swift.
 */
inline jsi::Value createErrorValueWithCode(
  jsi::IRuntime &runtime,
  const uint8_t *_Nonnull messageUtf8,
  size_t messageLength,
  const jsi::PropNameID &codeKey,
  const uint8_t *_Nonnull codeUtf8,
  size_t codeLength
) noexcept {
  jsi::Value errorValue = createErrorValue(runtime, messageUtf8, messageLength);
  if (codeLength > 0 && errorValue.isObject()) {
    try {
      Borrowed<jsi::Object> errorObject(errorValue);
      jsi::Value codeValue(jsi::String::createFromUtf8(runtime, codeUtf8, codeLength));
      errorObject->setProperty(runtime, codeKey, std::move(codeValue));
    } catch (...) {
    }
  }
  return errorValue;
}

// MARK: - Memory pressure

/**
 * Sets the external memory pressure of the object. An amount that the runtime rejects is ignored.
 */
inline void setExternalMemoryPressure(jsi::IRuntime &runtime, const jsi::Object &object, size_t amount) noexcept {
  try {
    object.setExternalMemoryPressure(runtime, amount);
  } catch (...) {
    // The pressure is only a hint. Hermes throws for amounts above 32 bits or over its external
    // memory limit, and a C++ exception that reaches Swift terminates the app.
  }
}

// MARK: - ArrayBuffer

/**
 * Converts a `jsi::ArrayBuffer` to a `jsi::Value`. Needed because Swift/C++ interop
 * does not implicitly upcast `ArrayBuffer` to `Object` for the `Value` constructor.
 */
inline jsi::Value valueFromArrayBuffer(jsi::IRuntime &runtime, const jsi::ArrayBuffer &arrayBuffer) {
  return jsi::Value(runtime, arrayBuffer);
}

/**
 * Clones an existing `jsi::ArrayBuffer` handle without going through a JS property lookup.
 */
inline jsi::ArrayBuffer cloneArrayBuffer(jsi::IRuntime &runtime, const jsi::ArrayBuffer &arrayBuffer) {
  return jsi::Value(runtime, arrayBuffer).getObject(runtime).getArrayBuffer(runtime);
}

/**
 * Returns the size of the array buffer storage in bytes.
 */
inline size_t arrayBufferSize(jsi::IRuntime &runtime, const jsi::ArrayBuffer &arrayBuffer) {
  return arrayBuffer.size(runtime);
}

/**
 * Returns a pointer to the underlying data of the array buffer.
 */
inline uint8_t *arrayBufferData(jsi::IRuntime &runtime, const jsi::ArrayBuffer &arrayBuffer) {
  return arrayBuffer.data(runtime);
}

/**
 * Creates a new array buffer of the given size. When `initializeToZero` is false, the memory is left
 * uninitialized and the caller must write every byte before JavaScript can read the buffer. When
 * `reportsMemory` is false, the caller must report the memory to the garbage collector itself.
 */
inline jsi::ArrayBuffer createArrayBuffer(jsi::IRuntime &runtime, size_t size, bool initializeToZero, bool reportsMemory) {
  uint8_t *data = initializeToZero ? new uint8_t[size]() : new uint8_t[size];
  auto buffer = std::make_shared<MemoryBuffer>(data, size, [data]() { delete[] data; });
  jsi::ArrayBuffer arrayBuffer(runtime, std::move(buffer));
  // Hermes does not count the memory of a buffer that it did not allocate, so without this
  // pressure the garbage collector does not run for these buffers alone. Only this array buffer
  // owns the memory.
  if (reportsMemory && size > 0) {
    setExternalMemoryPressure(runtime, arrayBuffer, size);
  }
  return arrayBuffer;
}

/**
 * Creates a `Uint8Array` of `size` bytes and sets `data` to its memory, which may be uninitialized: the
 * caller must write every byte before JavaScript can read the array. `uint8ArrayConstructor` is the
 * global `Uint8Array` constructor. The garbage collector counts the memory of the new array.
 */
inline jsi::Value createUint8Array(
  jsi::IRuntime &runtime,
  const jsi::Function &uint8ArrayConstructor,
  size_t size,
  uint8_t *_Nullable *_Nonnull data
) {
  return expo::CppError::tryCatch(runtime, [&] {
    // The memory is reported only after the `Uint8Array` exists. A report can start a young-generation
    // collection at the next allocation, and the buffer that this function holds would survive it and
    // move to the old generation, which a slower collection frees.
    jsi::ArrayBuffer buffer = createArrayBuffer(runtime, size, false, false);
    *data = buffer.data(runtime);
    jsi::Value array = uint8ArrayConstructor.callAsConstructor(runtime, buffer);
    if (size > 0) {
      setExternalMemoryPressure(runtime, buffer, size);
    }
    return array;
  });
}

/**
 * Fast path for creating a small `Uint8Array` (<= 8 KB) directly via JSI without looking up the
 * global `Uint8Array` constructor. Only call when `hasNativeTypedArraySupport()` is `true` and
 * `size <= 8 * 1024`.
 */
inline jsi::Value createNativeSmallUint8Array(
  [[maybe_unused]] jsi::IRuntime &runtime,
  [[maybe_unused]] size_t size,
  [[maybe_unused]] uint8_t *_Nullable *_Nonnull data
) {
#if EXPO_JSI_HAS_RN_086
  return expo::CppError::tryCatch(runtime, [&] {
    jsi::Uint8Array array(runtime, size);
    *data = array.buffer(runtime).data(runtime);
    return jsi::Value(std::move(array));
  });
#else
  abortUnsupportedRNVersion(__func__);
#endif
}

/**
 * Creates a new array buffer that wraps the given native data pointer.
 * The cleanup function is called (with the cleanup context) when the ArrayBuffer is deallocated.
 */
inline jsi::ArrayBuffer createArrayBuffer(
  jsi::IRuntime &runtime,
  uint8_t *data,
  size_t size,
  void *_Nonnull cleanupContext,
  void (* _Nonnull cleanupFunction)(void * _Nonnull)
) {
  // The cleanup context must not be null — the cleanup function is never called without it,
  // which would leak the data. The Swift caller always provides a retained Unmanaged pointer.
  assert(cleanupContext != nullptr && "cleanupContext must not be null; cleanup would be skipped and data leaked");

  auto buffer = std::make_shared<MemoryBuffer>(data, size, [cleanupContext, cleanupFunction]() {
    cleanupFunction(cleanupContext);
  });
  return jsi::ArrayBuffer(runtime, std::move(buffer));
}

// MARK: - Zero-copy ArrayBuffer borrowing

struct BorrowedBuffer {
  uint8_t *_Nullable data;
  size_t size;
  void *_Nullable retainer;
};

/**
 * Borrows a native-backed ArrayBuffer. The returned data pointer and size are
 * captured at borrow time, so resizable or detached buffers are not supported.
 * A non-null retainer must be passed to releaseBorrowedBuffer exactly once.
 * The {nullptr, 0, nullptr} failure result must not be released.
 */
inline BorrowedBuffer tryBorrowMutableBuffer(
  jsi::IRuntime &runtime, const jsi::ArrayBuffer &arrayBuffer
) {
#if defined(REACT_NATIVE_VERSION_MAJOR) && defined(REACT_NATIVE_VERSION_MINOR) && \
    (REACT_NATIVE_VERSION_MAJOR > 0 || REACT_NATIVE_VERSION_MINOR >= 86)
  auto mutableBuffer = arrayBuffer.tryGetMutableBuffer(runtime);
  if (!mutableBuffer) {
    return {nullptr, 0, nullptr};
  }
  uint8_t *data = mutableBuffer->data();
  size_t size = mutableBuffer->size();
  auto *retained = new std::shared_ptr<jsi::MutableBuffer>(std::move(mutableBuffer));
  return {data, size, retained};
#else
  (void)runtime;
  (void)arrayBuffer;
  return {nullptr, 0, nullptr};
#endif
}

inline void releaseBorrowedBuffer(void *_Nonnull retainer) {
#if defined(REACT_NATIVE_VERSION_MAJOR) && defined(REACT_NATIVE_VERSION_MINOR) && \
    (REACT_NATIVE_VERSION_MAJOR > 0 || REACT_NATIVE_VERSION_MINOR >= 86)
  delete static_cast<std::shared_ptr<jsi::MutableBuffer> *>(retainer);
#else
  (void)retainer;
#endif
}

// MARK: - Native state

inline bool hasNativeState(jsi::IRuntime &runtime, const jsi::Object &object) {
  return object.hasNativeState<expo::NativeState>(runtime);
}

inline void setNativeState(jsi::IRuntime &runtime, const jsi::Object &object, const expo::NativeStateShared &nativeState) {
  object.setNativeState(runtime, nativeState);
}

/**
 Sets the native state of the object. Returns `false` when the engine refuses, for example when the object is
 frozen, a Proxy or a host object. A C++ exception can't cross into Swift, so it's caught here.
 */
inline bool trySetNativeState(jsi::IRuntime &runtime, const jsi::Object &object, const expo::NativeStateShared &nativeState) {
  try {
    object.setNativeState(runtime, nativeState);
    return true;
  } catch (const jsi::JSIException &) {
    return false;
  }
}

/**
 Removes the native state from the object. Returns `false` when the engine refuses, for example when the
 object is frozen. A C++ exception can't cross into Swift, so it's caught here.
 */
inline bool unsetNativeState(jsi::IRuntime &runtime, const jsi::Object &object) {
  try {
    object.setNativeState(runtime, nullptr);
    return true;
  } catch (const jsi::JSIException &) {
    return false;
  }
}

/**
 Returns the `expo::NativeState` attached to the object, or `nullptr` if the object
 has no native state, or its native state isn't an `expo::NativeState` subclass.
 Adopted native states (those constructed in external C++ code) are recovered too
 as long as their concrete type derives from `expo::NativeState`.

 Hot path: avoids `Object::hasNativeState<expo::NativeState>` (which internally
 fetches the native state and runs `dynamic_pointer_cast`) followed by another
 `getNativeState<expo::NativeState>`. Instead, do a single bool check via the
 specialized `hasNativeState<jsi::NativeState>`, fetch once, and dynamic-cast inline.
 The pointee survives the temporary shared_ptr's destruction because JSI's slot
 retains it.
 */
inline expo::NativeState *_Nullable getExpoNativeState(jsi::IRuntime &runtime, const jsi::Object &object) {
  if (!object.hasNativeState<jsi::NativeState>(runtime)) {
    return nullptr;
  }
  return dynamic_cast<expo::NativeState *>(
    object.getNativeState<jsi::NativeState>(runtime).get()
  );
}

/**
 Builds the C++ state of a `JavaScriptNativeState`: a fresh `expo::NativeState` with
 the given context/deallocator, wrapped in the `expo::NativeStateShared` typedef so
 Swift can hold it as a single value.
 */
inline expo::NativeStateShared makeExpoNativeStateShared(expo::NativeState::Context context,
                                                         expo::NativeState::ContextDeallocator deallocator) {
  return std::make_shared<expo::NativeState>(context, deallocator);
}

/**
 Builds an `expo::NativeStateWeak` from a strong `expo::NativeStateShared`.
 Exists because Swift/C++ interop does not expose `std::weak_ptr`'s constructor
 directly, so Swift can't write `expo.NativeStateWeak(shared)`.
 */
inline expo::NativeStateWeak makeNativeStateWeak(const expo::NativeStateShared &shared) {
  return expo::NativeStateWeak(shared);
}

/**
 Invokes `jsi::HostObject::set` directly with a caller-owned `const jsi::Value &`, for tests that
 verify the setter does not move out of or mutate the caller's value.
 */
inline bool invokeHostObjectSetter(jsi::Runtime &runtime, const jsi::Object &object, const jsi::PropNameID &name, const jsi::Value &value) {
  return expo::CppError::tryCatchSucceeded(runtime, [&] {
    object.getHostObject(runtime)->set(runtime, name, value);
  });
}

/**
 Invokes a `jsi::HostFunctionType` directly with a caller-owned `const jsi::Value &` as `this`, for
 tests that verify the trampoline does not move out of or mutate the caller's value.
 */
inline jsi::Value invokeHostFunctionWithThis(jsi::Runtime &runtime, const jsi::Function &function, const jsi::Value &thisValue) {
  return expo::CppError::tryCatch(runtime, [&] {
    return function.getHostFunction(runtime)(runtime, thisValue, nullptr, 0);
  });
}

} // namespace expo

#pragma clang assume_nonnull end

#endif // __cplusplus
