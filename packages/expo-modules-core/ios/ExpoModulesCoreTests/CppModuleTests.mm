// Copyright 2026-present 650 Industries. All rights reserved.

#import <XCTest/XCTest.h>

#ifdef USE_HERMES
#include <ExpoModulesCore/CppModule.h>
#include <hermes/hermes.h>

namespace jsi = facebook::jsi;

@interface CppModuleTests : XCTestCase
@end

@implementation CppModuleTests

- (void)testLazySingletonPerRuntime
{
  for (int i = 0; i < 2; i++) {
    auto runtime = facebook::hermes::makeHermesRuntime();
    auto &rt = *runtime;
    rt.global().setProperty(rt, "expo", jsi::Object(rt));
    auto factory = [](jsi::Runtime &rt) {
      rt.global().setProperty(rt, "created", true);
      return jsi::Object(rt);
    };
    XCTAssertTrue(expo::registerCppModule(rt, "Counter", factory));
    XCTAssertFalse(expo::registerCppModule(rt, "Counter", factory));
    XCTAssertFalse(rt.global().hasProperty(rt, "created"));

    auto modules = rt.global().getPropertyAsObject(rt, "expo").getPropertyAsObject(rt, "cppModules");
    auto first = modules.getPropertyAsObject(rt, "Counter");
    XCTAssertTrue(rt.global().hasProperty(rt, "created"));
    auto second = modules.getPropertyAsObject(rt, "Counter");
    XCTAssertTrue(jsi::Object::strictEquals(rt, first, second));
  }
}

- (void)testFailedFactoryCanRetry
{
  auto runtime = facebook::hermes::makeHermesRuntime();
  auto &rt = *runtime;
  rt.global().setProperty(rt, "expo", jsi::Object(rt));
  expo::registerCppModule(rt, "Retry", [](jsi::Runtime &rt) {
    if (!rt.global().hasProperty(rt, "ready")) {
      throw jsi::JSError(rt, "Not ready");
    }
    return jsi::Object(rt);
  });

  auto modules = rt.global().getPropertyAsObject(rt, "expo").getPropertyAsObject(rt, "cppModules");
  try {
    modules.getProperty(rt, "Retry");
    XCTFail(@"The factory should fail before the runtime is ready");
  } catch (const jsi::JSError &) {
    rt.global().setProperty(rt, "ready", true);
  }
  XCTAssertTrue(modules.getProperty(rt, "Retry").isObject());
}

- (void)testCircularLookupFails
{
  auto runtime = facebook::hermes::makeHermesRuntime();
  auto &rt = *runtime;
  rt.global().setProperty(rt, "expo", jsi::Object(rt));
  expo::registerCppModule(rt, "Cycle", [](jsi::Runtime &rt) {
    auto modules = rt.global().getPropertyAsObject(rt, "expo").getPropertyAsObject(rt, "cppModules");
    return modules.getPropertyAsObject(rt, "Cycle");
  });

  auto modules = rt.global().getPropertyAsObject(rt, "expo").getPropertyAsObject(rt, "cppModules");
  try {
    modules.getProperty(rt, "Cycle");
    XCTFail(@"The factory should reject its own lookup");
  } catch (const jsi::JSError &error) {
    XCTAssertTrue(error.getMessage().find("Circular") != std::string::npos);
  }
}

@end
#endif
