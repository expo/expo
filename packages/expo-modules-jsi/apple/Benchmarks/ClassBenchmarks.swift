// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Testing

/// Benchmarks for creating classes with a native constructor. Expo Modules creates a class for each shared object and
/// each native module class that JS reads, many of them during app launch.
extension JSIBenchmarks {
  @Test
  func `create class`() async throws {
    try await benchmarkCase { runtime in
      try benchmark("JavaScriptRuntime.createClass(name:_:)", runtime: runtime) { iterations in
        for _ in 0..<iterations {
          _ = try runtime.createClass(name: "ExampleSharedObject") { _, _, _, _ in }
        }
      }
    }
  }
}
