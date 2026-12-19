// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesTestCore
import Testing

@testable import ExpoModulesCore

/// Benchmarks for creating the JavaScript objects of modules. Each module creates its object when JavaScript first
/// reads it, many of them at app launch.
extension Benchmarks {
  @Test
  func `module object: new instance of expo.NativeModule`() async throws {
    try await appContextBenchmarkCase { appContext in
      let runtime = try appContext.runtime
      try benchmark("module object: new instance of expo.NativeModule", runtime: runtime) { iterations in
        for _ in 0..<iterations {
          _ = try runtime.createNativeModuleObject()
        }
      }
    }
  }
}
