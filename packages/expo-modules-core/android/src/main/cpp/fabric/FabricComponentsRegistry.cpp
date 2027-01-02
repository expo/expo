// Copyright 2018-present 650 Industries. All rights reserved.

#include "FabricComponentsRegistry.h"
#include "ExpoComponentDescriptorFactory.h"
#include "../types/FrontendConverterProvider.h"
#include <CoreComponentsRegistry.h>
#include <react/renderer/componentregistry/ComponentDescriptorProvider.h>

#include <mutex>
#include <unordered_map>

namespace jni = facebook::jni;
namespace react = facebook::react;

namespace expo {

namespace {

// Each new React instance registers the components again. The component handle is the address of
// the flavor's string, and the process-wide provider registry skips a provider only when it knows
// its handle, so the flavor of a component must be the same object for the life of the process.
std::shared_ptr<std::string const> componentFlavor(const std::string &componentName) {
  static std::mutex mutex;
  static std::unordered_map<std::string, std::shared_ptr<std::string const>> flavors;

  std::lock_guard lock(mutex);
  auto &flavor = flavors[componentName];
  if (flavor == nullptr) {
    flavor = std::make_shared<std::string const>(componentName);
  }
  return flavor;
}

} // namespace

// static
void FabricComponentsRegistry::registerNatives() {
  registerHybrid({
                   makeNativeMethod("initHybrid", FabricComponentsRegistry::initHybrid),
                   makeNativeMethod("registerComponentsRegistry",
                                    FabricComponentsRegistry::registerComponentsRegistry),
                 });
}

// static
jni::local_ref<FabricComponentsRegistry::jhybriddata> FabricComponentsRegistry::initHybrid(
  jni::alias_ref<jhybridobject> jThis
) {
  return makeCxxInstance();
}

void FabricComponentsRegistry::registerComponentsRegistry(
  jni::alias_ref<jni::JArrayClass<jni::JString>> componentNames,
  jni::alias_ref<jni::JArrayClass<jni::JArrayClass<jni::JString>>> statePropNames,
  jni::alias_ref<jni::JArrayClass<jni::JArrayClass<ExpectedType>>> statePropTypes
) {
  // Inject the component to the CoreComponentsRegistry because we don't want to touch the MainApplicationReactNativeHost
  auto providerRegistry = react::CoreComponentsRegistry::sharedProviderRegistry();

  size_t size = componentNames->size();
  assert(size == statePropNames->size());
  assert(size == statePropTypes->size());

  auto frontendConverterProvider = FrontendConverterProvider::instance();

  for (size_t i = 0; i < size; ++i) {
    auto flavor = componentFlavor(componentNames->getElement(i)->toStdString());
    auto componentName = react::ComponentName{flavor->c_str()};

    std::unordered_map<std::string, std::shared_ptr<FrontendConverter>> propMap;

    auto propNames = statePropNames->getElement(i);
    auto propTypes = statePropTypes->getElement(i);
    assert(propNames->size() == propTypes->size());

    for (size_t j = 0; j < propNames->size(); ++j) {
      auto propName = propNames->getElement(j)->toStdString();
      auto propType = propTypes->getElement(j);
      auto converter = frontendConverterProvider->obtainConverter(propType);
      propMap.emplace(propName, converter);
    }

    {
      // Released before `add` below, which constructs descriptors that take the shared lock.
      std::unique_lock lock(statePropMapMutex);
      statePropMap.insert_or_assign(
        flavor,
        propMap
      );
    }

    providerRegistry->add(react::ComponentDescriptorProvider{
      reinterpret_cast<react::ComponentHandle>(componentName),
      componentName,
      flavor,
      &concreteExpoComponentDescriptorConstructor
    });
  }
}

} // namespace expo
