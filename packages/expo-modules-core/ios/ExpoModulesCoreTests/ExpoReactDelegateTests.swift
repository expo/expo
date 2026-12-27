// Copyright 2026-present 650 Industries. All rights reserved.

import Testing

@testable import ExpoModulesCore

private final class DelegateOwningFactory: ExpoReactNativeFactoryProtocol {
  private(set) lazy var reactDelegate = ExpoReactDelegate(handlers: [], reactNativeFactory: self)

  func recreateRootView(
    withBundleURL: URL?,
    moduleName: String?,
    initialProps: [AnyHashable: Any]?,
    launchOptions: [AnyHashable: Any]?
  ) -> UIView {
    fatalError("Not used by these tests")
  }
}

@Suite
@MainActor
struct ExpoReactDelegateTests {
  @Test
  func `does not keep the factory that owns it alive`() {
    weak var releasedFactory: DelegateOwningFactory?
    weak var releasedDelegate: ExpoReactDelegate?

    do {
      let factory = DelegateOwningFactory()
      releasedFactory = factory
      releasedDelegate = factory.reactDelegate
      #expect(factory.reactDelegate.reactNativeFactory === factory)
    }

    #expect(releasedFactory == nil)
    #expect(releasedDelegate == nil)
  }
}
