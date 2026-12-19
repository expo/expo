// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesTestCore
import Foundation
import Testing

@testable import ExpoModulesCore

@Suite("OptimizedFunction", .serialized)
@JavaScriptActor
struct OptimizedFunctionTests {
  let appContext: AppContext

  init() {
    let appContext = TestAppContext()
    self.appContext = appContext

    appContext.moduleRegistry.register(holder: mockModuleHolder(appContext) {
      Name("TestModule")

      Function(
        "addNumbers",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "d@?dd",
          argsCount: 2,
          block: ({ (a: Double, b: Double) -> Double in
            return a + b
          } as @convention(block) (Double, Double) -> Double) as AnyObject
        )
      )

      Function(
        "addInts",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "q@?qq",
          argsCount: 2,
          block: ({ (a: Int64, b: Int64) -> Int64 in
            return a + b
          } as @convention(block) (Int64, Int64) -> Int64) as AnyObject
        )
      )

      Function(
        "addFloats",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "f@?ff",
          argsCount: 2,
          block: ({ (a: Float, b: Float) -> Float in
            return a + b
          } as @convention(block) (Float, Float) -> Float) as AnyObject
        )
      )

      Function(
        "addInt32s",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "i@?ii",
          argsCount: 2,
          block: ({ (a: Int32, b: Int32) -> Int32 in
            return a + b
          } as @convention(block) (Int32, Int32) -> Int32) as AnyObject
        )
      )

      Function(
        "addInt16s",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "s@?ss",
          argsCount: 2,
          block: ({ (a: Int16, b: Int16) -> Int16 in
            return a + b
          } as @convention(block) (Int16, Int16) -> Int16) as AnyObject
        )
      )

      Function(
        "addInt8s",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "c@?cc",
          argsCount: 2,
          block: ({ (a: Int8, b: Int8) -> Int8 in
            return a + b
          } as @convention(block) (Int8, Int8) -> Int8) as AnyObject
        )
      )

      Function(
        "addUInt32s",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "I@?II",
          argsCount: 2,
          block: ({ (a: UInt32, b: UInt32) -> UInt32 in
            return a + b
          } as @convention(block) (UInt32, UInt32) -> UInt32) as AnyObject
        )
      )

      AsyncFunction(
        "addFloatsAsync",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "f@?ff",
          argsCount: 2,
          block: ({ (a: Float, b: Float) -> Float in
            return a + b
          } as @convention(block) (Float, Float) -> Float) as AnyObject
        )
      )

      AsyncFunction(
        "addInt32sAsync",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "i@?ii",
          argsCount: 2,
          block: ({ (a: Int32, b: Int32) -> Int32 in
            return a + b
          } as @convention(block) (Int32, Int32) -> Int32) as AnyObject
        )
      )

      Function(
        "reentrantConcat",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "@@?@@",
          argsCount: 2,
          block: ({ [weak appContext] (a: String, b: String) -> String in
            if a == "outer" {
              let inner = (try? appContext?.runtime.eval("expo.modules.TestModule.reentrantConcat('inner', 'call')").asString()) ?? ""
              return "\(a):\(inner):\(b)"
            }
            return "\(a)-\(b)"
          } as @convention(block) (String, String) -> String) as AnyObject
        )
      )

      Function(
        "concat",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "@@?@@",
          argsCount: 2,
          block: ({ (a: String, b: String) -> String in
            return a + b
          } as @convention(block) (String, String) -> String) as AnyObject
        )
      )

      Function(
        "negate",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "B@?B",
          argsCount: 1,
          block: ({ (value: Bool) -> Bool in
            return !value
          } as @convention(block) (Bool) -> Bool) as AnyObject
        )
      )

      Function(
        "noop",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "v@?",
          argsCount: 0,
          block: ({ () -> Void in
            return
          } as @convention(block) () -> Void) as AnyObject
        )
      )

      AsyncFunction(
        "addNumbersAsync",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "d@?dd",
          argsCount: 2,
          block: ({ (a: Double, b: Double) -> Double in
            return a + b
          } as @convention(block) (Double, Double) -> Double) as AnyObject
        )
      )

      AsyncFunction(
        "concatAsync",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "@@?@@",
          argsCount: 2,
          block: ({ (a: String, b: String) -> String in
            return a + b
          } as @convention(block) (String, String) -> String) as AnyObject
        )
      )

      // Mirrors the throwing wrapper that the @OptimizedFunction macro generates:
      // a Swift error becomes an NSException whose userInfo carries `code` and `message`.
      Function(
        "throwing",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "d@?d",
          argsCount: 1,
          block: ({ (value: Double) -> Double in
            let exception = NSException(
              name: NSExceptionName("OptimizedTestError"),
              reason: "intentional failure",
              userInfo: [
                "name": "OptimizedTestError",
                "code": "ERR_OPTIMIZED_TEST",
                "message": "intentional failure"
              ]
            )
            exception.raise()
            return value
          } as @convention(block) (Double) -> Double) as AnyObject
        )
      )

      AsyncFunction(
        "piAsync",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "d@?",
          argsCount: 0,
          block: ({ () -> Double in
            return 3.14
          } as @convention(block) () -> Double) as AnyObject
        )
      )

      AsyncFunction(
        "throwingAsync",
        OptimizedSyncFunctionDefinition.createDescriptor(
          typeEncoding: "d@?d",
          argsCount: 1,
          block: ({ (value: Double) -> Double in
            let exception = NSException(
              name: NSExceptionName("OptimizedAsyncTestError"),
              reason: "intentional async failure",
              userInfo: [
                "name": "OptimizedAsyncTestError",
                "code": "ERR_OPTIMIZED_ASYNC_TEST",
                "message": "intentional async failure"
              ]
            )
            exception.raise()
            return value
          } as @convention(block) (Double) -> Double) as AnyObject
        )
      )
    })
  }

  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  // MARK: - Sync

  @Test
  func `adds two doubles`() async throws {
    let result = try await runtime.evalAsync("expo.modules.TestModule.addNumbers(2.5, 3.25)")
    #expect(result.isNumber() == true)
    #expect(result.getDouble() == 5.75)
  }

  @Test
  func `adds two integers`() async throws {
    let result = try await runtime.evalAsync("expo.modules.TestModule.addInts(40, 2)")
    #expect(result.isNumber() == true)
    #expect(result.getDouble() == 42.0)
  }

  @Test
  func `concatenates two strings`() async throws {
    let result = try await runtime.evalAsync("expo.modules.TestModule.concat('Hello, ', 'world!')").ref()
    // `evalAsync` resumes off the JavaScript thread, so the result is read on it.
    #expect(try await runtime.execute { try result.take().asString() } == "Hello, world!")
  }

  @Test
  func `negates a boolean`() async throws {
    let trueResult = try await runtime.evalAsync("expo.modules.TestModule.negate(false)")
    #expect(trueResult.isBool() == true)
    #expect(trueResult.getBool() == true)

    let falseResult = try await runtime.evalAsync("expo.modules.TestModule.negate(true)")
    #expect(falseResult.isBool() == true)
    #expect(falseResult.getBool() == false)
  }

  @Test
  func `returns undefined for void return type`() async throws {
    let result = try await runtime.evalAsync("expo.modules.TestModule.noop()")
    #expect(result.isUndefined() == true)
  }

  // MARK: - Async

  @Test
  func `resolves with a number`() async throws {
    let result = try await runtime.evalAsync("expo.modules.TestModule.addNumbersAsync(10, 32)")
    #expect(result.isNumber() == true)
    #expect(result.getDouble() == 42.0)
  }

  @Test
  func `resolves with a string`() async throws {
    let result = try await runtime.evalAsync("expo.modules.TestModule.concatAsync('async ', 'works')").ref()
    #expect(try await runtime.execute { try result.take().asString() } == "async works")
  }

  // MARK: - Exceptions

  @Test
  func `surfaces an NSException as a JS Error with a code`() async throws {
    let result = try await runtime.evalAsync("""
      (() => {
        try {
          expo.modules.TestModule.throwing(1);
          return null;
        } catch (error) {
          return { message: error.message, code: error.code };
        }
      })()
      """).ref()
    let (message, code) = try await runtime.execute {
      let error = try result.take().asObject()
      return (try error.getProperty("message").asString(), try error.getProperty("code").asString())
    }
    #expect(message == "intentional failure")
    #expect(code == "ERR_OPTIMIZED_TEST")
  }

  @Test
  func `resolves a no-arg async call`() async throws {
    let result = try await runtime.evalAsync("expo.modules.TestModule.piAsync()")
    #expect(result.isNumber() == true)
    #expect(result.getDouble() == 3.14)
  }

  @Test
  func `rejects with a JS Error when an NSException is raised`() async throws {
    let result = try await runtime.evalAsync("""
      expo.modules.TestModule.throwingAsync(1).then(
        () => null,
        (error) => ({ message: error.message, code: error.code })
      )
      """).ref()
    let (message, code) = try await runtime.execute {
      let error = try result.take().asObject()
      return (try error.getProperty("message").asString(), try error.getProperty("code").asString())
    }
    #expect(message == "intentional async failure")
    #expect(code == "ERR_OPTIMIZED_ASYNC_TEST")
  }

  @Test
  func `throws when fewer arguments than declared are passed`() async throws {
    let error = try await #require(throws: ScriptEvaluationError.self) {
      _ = try await runtime.evalAsync("expo.modules.TestModule.addNumbers(1)")
    }
    #expect(error.message == "Received 1 arguments, but 2 was expected")
  }

  @Test
  func `throws when more arguments than declared are passed`() async throws {
    let error = try await #require(throws: ScriptEvaluationError.self) {
      _ = try await runtime.evalAsync("expo.modules.TestModule.addNumbers(1, 2, 3)")
    }
    #expect(error.message == "Received 3 arguments, but 2 was expected")
  }

  @Test
  func `async call throws when fewer arguments than declared are passed`() async throws {
    // Argument count is validated synchronously, so the host function throws
    // before a promise is ever returned.
    let error = try await #require(throws: ScriptEvaluationError.self) {
      _ = try await runtime.evalAsync("expo.modules.TestModule.addNumbersAsync(1)")
    }
    #expect(error.message == "Received 1 arguments, but 2 was expected")
  }

  @Test
  func `propagates the host-function error to Swift when uncaught in JS`() async throws {
    // When the JS source doesn't catch the error, JSI surfaces it as a C++
    // exception and `evalAsync` rethrows it as a Swift error.
    await #expect(throws: (any Error).self) {
      try await runtime.evalAsync("expo.modules.TestModule.addNumbers(1)")
    }
  }

  @Test
  func `keeps overlapping async calls isolated`() async throws {
    // Fires both promises and awaits the joined result, so the two NSInvocations
    // run concurrently from the helper's perspective. Verifies they do not share
    // state (e.g. arguments leaking between calls).
    let result = try await runtime.evalAsync("""
      Promise.all([
        expo.modules.TestModule.addNumbersAsync(1, 2),
        expo.modules.TestModule.addNumbersAsync(10, 20)
      ])
      """).ref()
    let values = try await runtime.execute {
      let array = try result.take().asArray()
      return try (0..<array.length).map { try array.getValue(at: $0).asDouble() }
    }
    #expect(values == [3.0, 30.0])
  }

  @Test
  func `adds two floats`() async throws {
    let result = try await runtime.evalAsync("expo.modules.TestModule.addFloats(1.5, 2.5)")
    #expect(result.isNumber() == true)
    #expect(result.getDouble() == 4.0)
  }

  @Test
  func `resolves with a float`() async throws {
    let result = try await runtime.evalAsync("expo.modules.TestModule.addFloatsAsync(1.5, 2.5)")
    #expect(result.isNumber() == true)
    #expect(result.getDouble() == 4.0)
  }

  @Test
  func `adds two 32-bit integers`() async throws {
    let result = try await runtime.evalAsync("expo.modules.TestModule.addInt32s(-2, 1)")
    #expect(result.isNumber() == true)
    #expect(result.getDouble() == -1.0)
  }

  @Test
  func `resolves with a 32-bit integer`() async throws {
    let result = try await runtime.evalAsync("expo.modules.TestModule.addInt32sAsync(-2, 1)")
    #expect(result.isNumber() == true)
    #expect(result.getDouble() == -1.0)
  }

  @Test
  func `adds 16-bit, 8-bit, and unsigned 32-bit integers`() async throws {
    let int16Result = try await runtime.evalAsync("expo.modules.TestModule.addInt16s(-2, 1)")
    #expect(int16Result.getDouble() == -1.0)

    let int8Result = try await runtime.evalAsync("expo.modules.TestModule.addInt8s(-2, 1)")
    #expect(int8Result.getDouble() == -1.0)

    let uint32Result = try await runtime.evalAsync("expo.modules.TestModule.addUInt32s(2000000000, 2000000000)")
    #expect(uint32Result.getDouble() == 4000000000.0)
  }

  @Test
  func `throws when argument types do not match`() async throws {
    await #expect(throws: ScriptEvaluationError.self) {
      _ = try await runtime.evalAsync("expo.modules.TestModule.addNumbers({}, 'not-a-number')")
    }
    await #expect(throws: ScriptEvaluationError.self) {
      _ = try await runtime.evalAsync("expo.modules.TestModule.addNumbersAsync('a', 1)")
    }
    await #expect(throws: ScriptEvaluationError.self) {
      _ = try await runtime.evalAsync("expo.modules.TestModule.negate(1)")
    }
    await #expect(throws: ScriptEvaluationError.self) {
      _ = try await runtime.evalAsync("expo.modules.TestModule.concat(123, 'b')")
    }
  }

  @Test
  func `concatenates non-tagged strings`() async throws {
    let result = try await runtime.evalAsync("""
      (() => {
        for (let i = 0; i < 50; i++) {
          const a = 'A'.repeat(128) + '🎉' + i;
          const b = 'B'.repeat(128) + '🚀' + i;
          if (expo.modules.TestModule.concat(a, b) !== a + b) {
            return false;
          }
        }
        return true;
      })()
      """)
    #expect(result.getBool() == true)
  }

  @Test
  func `handles reentrant sync calls`() async throws {
    let result = try await runtime.evalAsync("expo.modules.TestModule.reentrantConcat('outer', 'tail')").ref()
    #expect(try await runtime.execute { try result.take().asString() } == "outer:inner-call:tail")
  }
}
