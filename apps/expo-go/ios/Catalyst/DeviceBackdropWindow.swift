// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI
import UIKit

/// Fills the scene behind the project's window. It is the well around a device, it draws the frame
/// of the device, and it holds the panes of the Mac window, so that no pane covers the project's
/// window. Tells when the scene's size or its title bar changes.
final class DeviceBackdropWindow: UIWindow {
  enum Pane {
    /// The background of the toolbar and the title. The title bar draws the controls over it.
    case toolbar
    case navigator
    case inspector
    case drawer
    /// The controls that float below the device.
    case controlBar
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

  /// Shows the frame of a device. `bezelFrame` is its outer edge, in the coordinates of this window.
  /// The device has a display with `corners` and shows at `scale`.
  func showDeviceFrame(at bezelFrame: CGRect, corners: DevicePreset.DisplayCorners, scale: CGFloat) {
    backdropViewController.deviceFrameView.show(at: bezelFrame, corners: corners, scale: scale)
  }

  func hideDeviceFrame() {
    backdropViewController.deviceFrameView.isHidden = true
  }
}

/// The frame around a device: a black body with a rim, as a phone has around its display.
private final class DeviceFrameView: UIView {
  private static let rimColor = UIColor(white: 0.38, alpha: 1)
  /// The width of the rim, in the points of the device.
  private static let rimWidth: CGFloat = 2.5

  private var shown: Shown?

  private struct Shown: Equatable {
    let frame: CGRect
    let corners: DevicePreset.DisplayCorners
    let scale: CGFloat
  }

  override class var layerClass: AnyClass {
    return CAShapeLayer.self
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    isHidden = true
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  func show(at bezelFrame: CGRect, corners: DevicePreset.DisplayCorners, scale: CGFloat) {
    isHidden = false
    let shown = Shown(frame: bezelFrame, corners: corners, scale: scale)
    guard shown != self.shown, let shape = layer as? CAShapeLayer else {
      return
    }
    self.shown = shown
    frame = bezelFrame
    // The stroke is centred on its path, so the path is half the rim inside the outer edge.
    let rimWidth = max(1, Self.rimWidth * scale)
    let inset = rimWidth / 2
    let frameWidth = MacWindowLayout.deviceFrameWidth
    shape.path = UIBezierPath.displayOutline(
      in: bounds.insetBy(dx: inset, dy: inset),
      leftRadius: (corners.left + frameWidth) * scale - inset,
      rightRadius: (corners.right + frameWidth) * scale - inset
    ).cgPath
    shape.fillColor = UIColor.black.cgColor
    shape.strokeColor = Self.rimColor.cgColor
    shape.lineWidth = rimWidth
  }
}

extension UIBezierPath {
  /// The outline of a display or of the frame around it: a rectangle with one corner radius at its
  /// left edge and one at its right edge.
  static func displayOutline(in rect: CGRect, leftRadius: CGFloat, rightRadius: CGFloat) -> UIBezierPath {
    guard leftRadius != rightRadius else {
      return UIBezierPath(roundedRect: rect, cornerRadius: leftRadius)
    }
    let path = UIBezierPath()
    path.move(to: CGPoint(x: rect.minX + leftRadius, y: rect.minY))
    path.addLine(to: CGPoint(x: rect.maxX - rightRadius, y: rect.minY))
    path.addArc(
      withCenter: CGPoint(x: rect.maxX - rightRadius, y: rect.minY + rightRadius),
      radius: rightRadius,
      startAngle: -.pi / 2,
      endAngle: 0,
      clockwise: true
    )
    path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - rightRadius))
    path.addArc(
      withCenter: CGPoint(x: rect.maxX - rightRadius, y: rect.maxY - rightRadius),
      radius: rightRadius,
      startAngle: 0,
      endAngle: .pi / 2,
      clockwise: true
    )
    path.addLine(to: CGPoint(x: rect.minX + leftRadius, y: rect.maxY))
    path.addArc(
      withCenter: CGPoint(x: rect.minX + leftRadius, y: rect.maxY - leftRadius),
      radius: leftRadius,
      startAngle: .pi / 2,
      endAngle: .pi,
      clockwise: true
    )
    path.addLine(to: CGPoint(x: rect.minX, y: rect.minY + leftRadius))
    path.addArc(
      withCenter: CGPoint(x: rect.minX + leftRadius, y: rect.minY + leftRadius),
      radius: leftRadius,
      startAngle: .pi,
      endAngle: .pi * 3 / 2,
      clockwise: true
    )
    path.close()
    return path
  }
}

private final class DeviceBackdropViewController: UIViewController {
  private let onSceneChange: () -> Void
  private var panes: [DeviceBackdropWindow.Pane: UIViewController] = [:]
  let deviceFrameView = DeviceFrameView()

  init(onSceneChange: @escaping () -> Void) {
    self.onSceneChange = onSceneChange
    super.init(nibName: nil, bundle: nil)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    // A pane covers the frame of a device in a window that has no room for both.
    view.insertSubview(deviceFrameView, at: 0)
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
    case .controlBar: return UIHostingController(rootView: DeviceControlBar())
    }
  }
}
#endif
