// Copyright 2026-present 650 Industries. All rights reserved.

import Testing
import UIKit

@testable import ExpoScreenCapture

@Suite("OverlayWindow")
@MainActor
struct OverlayWindowTests {
  @Test
  func `overlay covers an elevated key window without becoming key`() throws {
    let keyWindow = UIWindow(frame: UIScreen.main.bounds)
    keyWindow.rootViewController = UIViewController()
    keyWindow.windowLevel = .alert + 2
    keyWindow.makeKeyAndVisible()
    try #require(keyWindow.isKeyWindow)

    let overlay = OverlayWindow(above: keyWindow)

    #expect(overlay.coveredWindow === keyWindow)
    #expect(overlay.windowLevel > keyWindow.windowLevel)
    #expect(!overlay.isHidden)
    #expect(overlay.rootViewController?.view.backgroundColor == .black)
    #expect(keyWindow.isKeyWindow)

    keyWindow.isHidden = true

    #expect(!overlay.isKeyWindow)
  }
}
