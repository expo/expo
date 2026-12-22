// Copyright 2026-present 650 Industries. All rights reserved.

#pragma once

#ifdef __cplusplus

#include <string>

#include <react/renderer/components/view/ViewEventEmitter.h>

namespace expo::views {

class NewViewEventEmitter final : public facebook::react::ViewEventEmitter {
public:
  using facebook::react::ViewEventEmitter::ViewEventEmitter;

  /**
   Dispatches an event from the native view to JavaScript. Makes the protected `dispatchEvent` public.
   */
  void dispatch(std::string eventName, const facebook::react::ValueFactory &payloadFactory) const;

  /**
   Dispatches a discrete event and asks React Native to handle it before the current frame is displayed. On the main
   thread, the event beat runs the JavaScript handler on that thread while the JavaScript thread waits, and React
   renders and mounts the updates of the handler in the same frame. Built on React Native's
   `experimental_flushSync`, which can change.
   */
  void dispatchSync(std::string eventName, const facebook::react::ValueFactory &payloadFactory) const;
};

} // namespace expo::views

#endif // __cplusplus
