// Copyright 2026-present 650 Industries. All rights reserved.

#pragma once

#ifdef __cplusplus

#include <jsi/jsi.h>
#include <cstdint>
#include <utility>

namespace expo {

// Valid until the synchronous call returns. The owner must exclude concurrent writes.
struct BorrowedBytes {
  const uint8_t *data;
  size_t size;
};

namespace sync {
namespace jsi = facebook::jsi;

template<typename T>
inline T read(jsi::Runtime &, const jsi::Value &) = delete;

template<>
inline double read<double>(jsi::Runtime &rt, const jsi::Value &value) {
  if (!value.isNumber()) {
    throw jsi::JSError(rt, "Expected a number");
  }
  return value.getNumber();
}

template<>
inline bool read<bool>(jsi::Runtime &rt, const jsi::Value &value) {
  if (!value.isBool()) {
    throw jsi::JSError(rt, "Expected a boolean");
  }
  return value.getBool();
}

template<>
inline BorrowedBytes read<BorrowedBytes>(jsi::Runtime &rt, const jsi::Value &value) {
  auto object = value.asObject(rt);
  if (!object.isArrayBuffer(rt)) {
    throw jsi::JSError(rt, "Expected an ArrayBuffer");
  }
  auto buffer = std::move(object).getArrayBuffer(rt);
  auto size = buffer.size(rt);
  auto data = buffer.data(rt);
  if (size && !data) {
    throw jsi::JSError(rt, "Cannot read a detached ArrayBuffer");
  }
  return {data, size};
}

} // namespace sync

// Bind a typed free function without retaining any runtime values.
template<typename... Args>
inline void defineSyncFunction(
  facebook::jsi::Runtime &rt,
  facebook::jsi::Object &module,
  const char *name,
  double (*function)(Args...)
) {
  namespace jsi = facebook::jsi;
  auto host = jsi::Function::createFromHostFunction(
    rt, jsi::PropNameID::forAscii(rt, name), sizeof...(Args),
    [function](jsi::Runtime &runtime, const jsi::Value &, const jsi::Value *args, size_t count) -> jsi::Value {
      if (count != sizeof...(Args)) {
        throw jsi::JSError(runtime, "Wrong argument count for synchronous function");
      }
      return [&]<size_t... I>(std::index_sequence<I...>) {
        return function(sync::read<Args>(runtime, args[I])...);
      }(std::index_sequence_for<Args...>{});
    }
  );
  module.setProperty(rt, name, std::move(host));
}

} // namespace expo

#endif // __cplusplus
