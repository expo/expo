// Copyright 2026-present 650 Industries. All rights reserved.

import UIKit

/// UIKit hosts a presented view controller in a sibling of the root view, so no subview of the
/// root view can cover it.
internal final class OverlayWindow: UIWindow {
  private(set) weak var coveredWindow: UIWindow?

  override var canBecomeKey: Bool { false }

  init(above keyWindow: UIWindow) {
    if let scene = keyWindow.windowScene {
      super.init(windowScene: scene)
    } else {
      super.init(frame: keyWindow.frame)
    }
    coveredWindow = keyWindow
    windowLevel = max(.alert, keyWindow.windowLevel) + 1
    let rootViewController = UIViewController()
    rootViewController.view.backgroundColor = .black
    self.rootViewController = rootViewController
    isHidden = false
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }
}
