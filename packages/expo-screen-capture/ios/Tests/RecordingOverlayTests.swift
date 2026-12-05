// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesCore
import Testing
import UIKit

@testable import ExpoScreenCapture

@Suite("RecordingOverlay")
@MainActor
struct RecordingOverlayTests {
  @Test
  func `recording blocker stays above later content and follows the protected window`() throws {
    let appContext = AppContext()
    let module = ScreenCaptureModule(appContext: appContext)
    defer { module.updateRecordingOverlay(in: nil) }

    let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 120, height: 160))
    window.addSubview(UIView(frame: window.bounds))
    module.updateRecordingOverlay(in: window)

    let blocker = try #require(window.subviews.first { $0.backgroundColor == .black })
    let presentedView = UIView(frame: window.bounds)
    window.addSubview(presentedView)

    #expect(blocker.frame == window.bounds)
    #expect(!blocker.isHidden)
    #expect(blocker.layer.zPosition > presentedView.layer.zPosition)

    let nextWindow = UIWindow(frame: window.frame)
    module.updateRecordingOverlay(in: nextWindow)

    #expect(blocker.superview == nil)
    let nextBlocker = try #require(nextWindow.subviews.first { $0.backgroundColor == .black })

    module.updateRecordingOverlay(in: nil)

    #expect(nextBlocker.superview == nil)
  }
}
