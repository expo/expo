// Copyright 2026-present 650 Industries. All rights reserved.

import Testing
import UIKit

@testable import ExpoScreenCapture

@Suite("OverlayWindow", .serialized)
@MainActor
struct OverlayWindowTests {
  private func makeKeyWindow() -> UIWindow {
    let window = UIWindow(frame: UIScreen.main.bounds)
    window.rootViewController = UIViewController()
    window.makeKeyAndVisible()
    return window
  }

  @Test
  func `overlay is a separate visible window layered above the key window`() {
    let keyWindow = makeKeyWindow()

    let overlay = OverlayWindow(above: keyWindow)

    #expect(overlay !== keyWindow)
    #expect(overlay.windowLevel > keyWindow.windowLevel)
    #expect(!overlay.isHidden)
    #expect(overlay.frame == keyWindow.frame)
    #expect(overlay.rootViewController?.view.backgroundColor == .black)
  }

  @Test
  func `overlay covers an elevated key window without taking key status`() {
    let keyWindow = makeKeyWindow()
    keyWindow.windowLevel = .alert + 2
    let overlay = OverlayWindow(above: keyWindow)

    #expect(overlay.coveredWindow === keyWindow)
    #expect(overlay.windowLevel > keyWindow.windowLevel)
    #expect(!overlay.canBecomeKey)
    #expect(!overlay.isKeyWindow)
  }
}
