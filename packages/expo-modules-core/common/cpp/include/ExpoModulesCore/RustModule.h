// Copyright 2026-present 650 Industries. All rights reserved.

#pragma once

#ifdef __cplusplus

#include "CppModule.h"
#include "SyncFunction.h"
#include <array>

namespace expo::rust {

// Keep these layouts in sync with rust/src/lib.rs. Only the active field is read.
struct Argument {
  const uint8_t *data;
  size_t len;
  double number;
};

struct Function {
  const char *name;
  const uint8_t *kinds;
  size_t arity;
  bool (*call)(const Argument *, double *);
};

struct Module {
  const Function *functions;
  size_t count;
};

namespace jsi = facebook::jsi;

inline jsi::Object create(jsi::Runtime &rt, Module table) {
  jsi::Object module(rt);
  for (size_t i = 0; i < table.count; i++) {
    const auto &method = table.functions[i];
    auto host = jsi::Function::createFromHostFunction(
      rt, jsi::PropNameID::forUtf8(rt, method.name), static_cast<uint32_t>(method.arity),
      [fn = &method](jsi::Runtime &runtime, const jsi::Value &, const jsi::Value *args, size_t count) -> jsi::Value {
        std::array<Argument, 8> input;
        if (count != fn->arity || count > input.size()) {
          throw jsi::JSError(runtime, std::string("Wrong argument count for ") + fn->name);
        }
        for (size_t j = 0; j < count; j++) {
          switch (fn->kinds[j]) {
            case 0:
              input[j] = {nullptr, 0, sync::read<double>(runtime, args[j])};
              break;
            case 1:
              input[j] = {nullptr, 0, sync::read<bool>(runtime, args[j]) ? 1.0 : 0.0};
              break;
            case 2: {
              auto bytes = sync::read<BorrowedBytes>(runtime, args[j]);
              if (bytes.size > PTRDIFF_MAX) {
                throw jsi::JSError(runtime, "ArrayBuffer exceeds the Rust slice size limit");
              }
              input[j] = {bytes.data, bytes.size, 0};
              break;
            }
            default:
              throw jsi::JSError(runtime, "Unknown Rust argument type. Rebuild the Rust module.");
          }
        }
        double result;
        if (!fn->call(input.data(), &result)) {
          throw jsi::JSError(runtime, std::string("Rust panic in ") + fn->name);
        }
        return result;
      }
    );
    module.setProperty(rt, method.name, std::move(host));
  }
  return module;
}

} // namespace expo::rust

namespace expo {

// The macro emits immutable process-lifetime descriptors. Every runtime gets its own JS object.
template<rust::Module (*Table)()>
inline bool registerRustModule(facebook::jsi::Runtime &rt, const std::string &name) {
  return registerCppModule(rt, name, [](facebook::jsi::Runtime &runtime) {
    return rust::create(runtime, Table());
  });
}

} // namespace expo

#endif // __cplusplus
