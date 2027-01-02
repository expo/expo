// Copyright 2026-present 650 Industries. All rights reserved.

#pragma once

#include "ExpoHeader.pch"

#include <map>
#include <memory>
#include <string>
#include <vector>

namespace jsi = facebook::jsi;

namespace expo {

/**
 * The object that is installed as `expo.packages`. It returns the package object of each npm package,
 * or `undefined` for a package without native modules. Like on iOS, JavaScript can't replace, add or
 * remove packages.
 *
 * A package object is created on the first read of the package. It has a lazy property for each
 * module, which reads the module from `expo.modules`.
 */
class ExpoPackagesHostObject : public jsi::HostObject {
public:
  /**
   * Names of the modules of each package, by the name of the package.
   */
  using ModuleNames = std::map<std::string, std::vector<std::string>>;

  explicit ExpoPackagesHostObject(ModuleNames moduleNames);

  jsi::Value get(jsi::Runtime &runtime, const jsi::PropNameID &name) override;

  void set(jsi::Runtime &runtime, const jsi::PropNameID &name, const jsi::Value &value) override;

  std::vector<jsi::PropNameID> getPropertyNames(jsi::Runtime &runtime) override;

private:
  const ModuleNames moduleNames;
  std::map<std::string, std::unique_ptr<jsi::Object>> packageObjects;
};

} // namespace expo
