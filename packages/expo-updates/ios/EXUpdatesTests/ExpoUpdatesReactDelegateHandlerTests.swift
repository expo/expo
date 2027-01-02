//  Copyright (c) 2026 650 Industries, Inc. All rights reserved.

import Testing

@testable import EXUpdates

@Suite("ExpoUpdatesReactDelegateHandler")
@MainActor
struct ExpoUpdatesReactDelegateHandlerTests {
  @Test
  func `ignores a finished startup when the React delegate was released`() {
    let handler = ExpoUpdatesReactDelegateHandler()

    // There is no React delegate, as after a brownfield app released its factory. This must not trap.
    handler.appController(DisabledAppController(error: nil), didStartWithSuccess: true)
  }
}
