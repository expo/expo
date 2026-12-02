// Copyright 2022-present 650 Industries. All rights reserved.

import Testing

@testable import ExpoModulesCore

@Suite("ExpoModules")
@JavaScriptActor
struct ExpoModulesTests {
  let appContext: AppContext
  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  let testModuleName = "TestModule"
  let testFunctionName = "testFunction"
  let throwingFunctionName = "throwingFunction"
  let exceptionToThrow = Exception(name: "Some exception", description: "Exception description")
  let constantsDict: [String: Any] = [
    "expo": "is cool",
    "sdk": 45,
  ]

  init() {
    // Capture values to avoid escaping closure capturing `self`
    let moduleName = testModuleName
    let functionName = testFunctionName
    let throwingName = throwingFunctionName
    let constants = constantsDict
    let exception = exceptionToThrow

    appContext = AppContext.create()
    appContext.moduleRegistry.register(holder: mockModuleHolder(appContext) {
      Name(moduleName)

      Constants(constants)

      Function(functionName) { Double.pi }

      Function(throwingName) {
        throw exception
      }
    })
  }

  // MARK: - Host object

  @Test
  func `host object is defined`() throws {
    #expect(try runtime.eval("'expo' in this").asBool() == true)
    #expect(try runtime.eval("'modules' in expo").asBool() == true)
  }

  @Test
  func `has native module defined`() throws {
    #expect(try runtime.eval("'\(testModuleName)' in expo.modules").asBool() == true)
  }

  @Test
  func `can access native module`() throws {
    let nativeModule = try runtime.eval("expo.modules.\(testModuleName)")
    #expect(nativeModule.isUndefined() == false)
    #expect(nativeModule.isObject() == true)
  }

  @Test
  func `native module is an instance of expo.NativeModule`() throws {
    let nativeModule = try runtime
      .global()
      .getPropertyAsObject("expo")
      .getPropertyAsObject("modules")
      .getPropertyAsObject(testModuleName)
    let nativeModuleClass = try runtime
      .global()
      .getPropertyAsObject("expo")
      .getPropertyAsFunction("NativeModule")
    #expect(nativeModule.instanceOf(nativeModuleClass) == true)
  }

  @Test
  func `expo.NativeModule extends expo.SharedObject`() throws {
    #expect(try runtime.eval("Object.getPrototypeOf(expo.NativeModule) === expo.SharedObject").asBool() == true)
    #expect(
      try runtime.eval("Object.getPrototypeOf(expo.NativeModule.prototype) === expo.SharedObject.prototype").asBool()
        == true
    )
    #expect(
      try runtime.eval("Object.prototype.toString.call(expo.modules.\(testModuleName))").asString()
        == "[object NativeModule]"
    )
  }

  @Test
  func `release() of a native module does nothing`() throws {
    try runtime.eval(
      """
      calls = 0;
      expo.modules.\(testModuleName).addListener('test', () => { calls += 1; });
      expo.modules.\(testModuleName).release();
      expo.modules.\(testModuleName).emit('test');
      """
    )
    #expect(try runtime.eval("calls").asInt() == 1)
    #expect(try runtime.eval("expo.modules.\(testModuleName).__expo_shared_object_id__").asInt() == 0)
  }

  @Test
  func `has keys for registered modules`() throws {
    let registeredModuleNames = appContext.moduleRegistry.getModuleNames()
    let keys = try runtime.eval("Object.keys(expo.modules)").asArray().map {
      return try $0.asString()
    }
    for moduleName in registeredModuleNames {
      #expect(keys.contains(moduleName))
    }
  }

  // MARK: - Module

  @Test
  func `exposes constants`() throws {
    let module = try runtime.eval("expo.modules.TestModule")
    #expect(try module.getObject().getProperty("expo").asString() == "is cool")
    #expect(try module.getObject().getProperty("sdk").asInt() == 45)
  }

  @Test
  func `has function`() throws {
    #expect(try runtime.eval("typeof expo.modules.TestModule.\(testFunctionName)").asString() == "function")
    #expect(try runtime.eval("expo.modules.TestModule.\(testFunctionName)").isFunction() == true)
  }

  @Test
  func `calls function`() throws {
    #expect(try runtime.eval("expo.modules.TestModule.\(testFunctionName)()").asDouble() == Double.pi)
  }

  @Test
  func `throws from sync function`() throws {
    // Invoke the throwing function and return the error (eval shouldn't rethrow here)
    let error = try runtime.eval("try { expo.modules.TestModule.\(throwingFunctionName)() } catch (error) { error }").asObject()

    // We just check if it contains the description — they won't be equal because the `exceptionToThrow`
    // is just the root cause, in fact it returns `FunctionCallException`.
    // Ideally if we have a better way (error codes/names) to identify them w/o relying on the description that may change over time.
    let message = error.getProperty("message").getString()
    #expect(message.contains(exceptionToThrow.description))
    // The JS message is the user-facing description, without the native file and line.
    #expect(!message.contains("(at "))
  }
}
