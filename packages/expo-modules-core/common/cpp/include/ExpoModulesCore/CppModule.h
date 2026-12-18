// Copyright 2026-present 650 Industries. All rights reserved.

#pragma once

#ifdef __cplusplus

#include <jsi/jsi.h>
#include <string>

namespace expo {

using CppModuleFactory = facebook::jsi::Object (*)(facebook::jsi::Runtime &);

/**
 * Register a synchronous factory on the JS thread after Expo has installed this runtime.
 * The first registration wins. Never retain runtime references in static storage.
 * The module is created on first lookup and owned by the runtime, including across GC.
 */
inline bool registerCppModule(
  facebook::jsi::Runtime &runtime,
  const std::string &name,
  CppModuleFactory factory
) {
  namespace jsi = facebook::jsi;
  if (name.empty() || name.find('\0') != std::string::npos || !factory) {
    throw jsi::JSError(runtime, "Expected a nonempty C++ module name and a factory.");
  }
  auto core = runtime.global().getPropertyAsObject(runtime, "expo");
  if (!core.hasProperty(runtime, "cppModules")) {
    core.setProperty(runtime, "cppModules", jsi::Object::create(runtime, jsi::Value::null()));
  }
  auto modules = core.getPropertyAsObject(runtime, "cppModules");
  if (modules.hasProperty(runtime, name.c_str())) {
    return false;
  }

  auto getter = jsi::Function::createFromHostFunction(
    runtime, jsi::PropNameID::forUtf8(runtime, name), 0,
    [factory, name, initializing = false](
      jsi::Runtime &rt, const jsi::Value &, const jsi::Value *, size_t
    ) mutable -> jsi::Value {
      if (initializing) {
        throw jsi::JSError(rt, "Circular C++ module initialization: " + name);
      }
      initializing = true;
      try {
        auto instance = factory(rt);
        auto registry = rt.global().getPropertyAsObject(rt, "expo").getPropertyAsObject(rt, "cppModules");
        auto descriptor = jsi::Object::create(rt, jsi::Value::null());
        descriptor.setProperty(rt, "value", instance);
        descriptor.setProperty(rt, "configurable", false);
        auto define = rt.global().getPropertyAsObject(rt, "Object").getPropertyAsFunction(rt, "defineProperty");
        define.call(rt, registry, jsi::String::createFromUtf8(rt, name), descriptor);
        return instance;
      } catch (...) {
        initializing = false;
        throw;
      }
    }
  );
  auto descriptor = jsi::Object::create(runtime, jsi::Value::null());
  descriptor.setProperty(runtime, "get", getter);
  descriptor.setProperty(runtime, "configurable", true);
  auto define = runtime.global().getPropertyAsObject(runtime, "Object").getPropertyAsFunction(runtime, "defineProperty");
  define.call(runtime, modules, jsi::String::createFromUtf8(runtime, name), descriptor);
  return true;
}

} // namespace expo

#endif // __cplusplus
