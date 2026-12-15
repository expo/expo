// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI
import UIKit

/// Fills the scene behind the project's window. It is the well around a device, and it holds the
/// panes of the Mac window, so that no pane covers the project's window. Tells when the scene's size
/// or its title bar changes.
final class DeviceBackdropWindow: UIWindow {
  enum Pane {
    /// The background of the toolbar and the title. The title bar draws the controls over it.
    case toolbar
    case navigator
    case inspector
    case drawer
  }

  private let backdropViewController: DeviceBackdropViewController

  init(windowScene: UIWindowScene, onSceneChange: @escaping () -> Void) {
    backdropViewController = DeviceBackdropViewController(onSceneChange: onSceneChange)
    super.init(windowScene: windowScene)
    windowLevel = .normal - 1
    backgroundColor = .secondarySystemBackground
    isHidden = true
    rootViewController = backdropViewController
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  // React Native puts its alerts and error screens in the key window of the active scene. A click in
  // a pane must leave the project's window key. So a pane gets clicks but no keys, and no pane has a
  // text field.
  override var canBecomeKey: Bool {
    return false
  }

  /// Shows a pane at `frame`, in the coordinates of this window, or removes it.
  func place(_ pane: Pane, at frame: CGRect?) {
    backdropViewController.place(pane, at: frame)
  }
}

private final class DeviceBackdropViewController: UIViewController {
  private let onSceneChange: () -> Void
  private var panes: [DeviceBackdropWindow.Pane: UIViewController] = [:]

  init(onSceneChange: @escaping () -> Void) {
    self.onSceneChange = onSceneChange
    super.init(nibName: nil, bundle: nil)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    onSceneChange()
  }

  override func viewSafeAreaInsetsDidChange() {
    super.viewSafeAreaInsetsDidChange()
    onSceneChange()
  }

  func place(_ pane: DeviceBackdropWindow.Pane, at frame: CGRect?) {
    guard let frame else {
      remove(pane)
      return
    }
    let viewController = panes[pane] ?? add(pane)
    if viewController.view.frame != frame {
      viewController.view.frame = frame
    }
  }

  private func add(_ pane: DeviceBackdropWindow.Pane) -> UIViewController {
    let viewController = pane.makeViewController()
    viewController.view.backgroundColor = .clear
    addChild(viewController)
    view.addSubview(viewController.view)
    viewController.didMove(toParent: self)
    panes[pane] = viewController
    return viewController
  }

  private func remove(_ pane: DeviceBackdropWindow.Pane) {
    guard let viewController = panes.removeValue(forKey: pane) else {
      return
    }
    viewController.willMove(toParent: nil)
    viewController.view.removeFromSuperview()
    viewController.removeFromParent()
  }
}

private extension DeviceBackdropWindow.Pane {
  func makeViewController() -> UIViewController {
    switch self {
    case .toolbar:
      let viewController = UIHostingController(rootView: MacToolbarBackground())
      // The whole pane is under the title bar, so its safe area stays empty when the title bar changes
      // its height, and the content does not follow that height. Without a safe area, it fills the pane.
      viewController.safeAreaRegions = []
      return viewController
    case .navigator: return UIHostingController(rootView: MacNavigator())
    case .inspector: return UIHostingController(rootView: MacInspector())
    case .drawer: return UIHostingController(rootView: DevServerLogPanel(controller: .shared))
    }
  }
}
#endif
