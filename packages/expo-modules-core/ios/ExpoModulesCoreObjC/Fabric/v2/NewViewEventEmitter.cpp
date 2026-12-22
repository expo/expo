// Copyright 2026-present 650 Industries. All rights reserved.

#include <ExpoModulesCore/NewViewEventEmitter.h>

#include <utility>

namespace react = facebook::react;

namespace expo::views {

void NewViewEventEmitter::dispatch(std::string eventName, const react::ValueFactory &payloadFactory) const {
  dispatchEvent(std::move(eventName), payloadFactory);
}

void NewViewEventEmitter::dispatchSync(std::string eventName, const react::ValueFactory &payloadFactory) const {
  experimental_flushSync([&]() {
    dispatchEvent(std::move(eventName), payloadFactory, react::RawEvent::Category::Discrete);
  });
}

} // namespace expo::views
