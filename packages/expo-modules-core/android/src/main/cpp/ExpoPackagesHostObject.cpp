// Copyright 2026-present 650 Industries. All rights reserved.

#include "ExpoHeader.pch"
#include "ExpoPackagesHostObject.h"
#include "JSIUtils.h"

namespace jsi = facebook::jsi;

namespace expo {

/**
 * Defines an enumerable property whose first read creates the value with `initializer`. That read
 * replaces the getter with the value, so later reads don't call native code.
 */
static void defineLazyProperty(
  jsi::Runtime &runtime,
  jsi::Object &object,
  const std::string &name,
  std::function<jsi::Value(jsi::Runtime &runtime)> initializer
) {
  common::defineProperty(runtime, &object, name.c_str(), common::PropertyDescriptor{
    .configurable = true,
    .enumerable = true,
    .get = [name, initializer = std::move(initializer)](jsi::Runtime &runtime, jsi::Object thisObject) {
      jsi::Value value = initializer(runtime);
      try {
        common::defineProperty(runtime, &thisObject, name.c_str(), common::PropertyDescriptor{
          .enumerable = true,
          .value = jsi::Value(runtime, value)
        });
      } catch (const jsi::JSError &) {
        // The object doesn't accept the value, for example because it's frozen. The getter stays,
        // so each read calls `initializer`.
      }
      return value;
    }
  });
}

static jsi::Object createPackageObject(
  jsi::Runtime &runtime,
  const std::vector<std::string> &moduleNames
) {
  jsi::Object packageObject(runtime);
  for (const auto &moduleName: moduleNames) {
    defineLazyProperty(runtime, packageObject, moduleName, [moduleName](jsi::Runtime &runtime) {
      return common::getCoreObject(runtime)
        .getPropertyAsObject(runtime, "modules")
        .getProperty(runtime, moduleName.c_str());
    });
  }
  return packageObject;
}

ExpoPackagesHostObject::ExpoPackagesHostObject(ModuleNames moduleNames)
  : moduleNames(std::move(moduleNames)) {}

jsi::Value ExpoPackagesHostObject::get(jsi::Runtime &runtime, const jsi::PropNameID &name) {
  const auto package = moduleNames.find(name.utf8(runtime));
  if (package == moduleNames.end()) {
    return jsi::Value::undefined();
  }

  auto &packageObject = packageObjects[package->first];
  if (!packageObject) {
    packageObject = std::make_unique<jsi::Object>(createPackageObject(runtime, package->second));
  }
  return jsi::Value(runtime, *packageObject);
}

void ExpoPackagesHostObject::set(
  jsi::Runtime &runtime,
  const jsi::PropNameID &name,
  const jsi::Value &value
) {
  throw jsi::JSError(
    runtime,
    "Cannot assign to 'expo.packages[\"" + name.utf8(runtime) + "\"]': the `expo.packages` object is "
    "owned by the native runtime and its bindings cannot be replaced from JavaScript. "
    "Define or override behavior inside the native module instead."
  );
}

std::vector<jsi::PropNameID> ExpoPackagesHostObject::getPropertyNames(jsi::Runtime &runtime) {
  std::vector<jsi::PropNameID> names;
  names.reserve(moduleNames.size());
  for (const auto &[packageName, _]: moduleNames) {
    names.push_back(jsi::PropNameID::forUtf8(runtime, packageName));
  }
  return names;
}

} // namespace expo
