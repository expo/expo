#if os(iOS) || os(tvOS)
import ExpoModulesCore
import UIKit

public class ReloadScreenManager: Reloadable {
  private var currentConfiguration: ReloadScreenConfiguration?
  private var currentReloadScreen: ReloadScreenView?
  private var overlayWindow: UIWindow?
  private var isShowing = false

  init() {
    NotificationCenter.default.addObserver(self, selector: #selector(hide), name: Notification.Name("RCTContentDidAppearNotification"), object: nil)
  }

  public func setConfiguration(_ options: ReloadScreenOptions?) {
    currentConfiguration = ReloadScreenConfiguration(options: options)
  }

  public func show() {
    if isShowing {
      return
    }

    do {
      try showReloadScreen()
      isShowing = true
    } catch {
      isShowing = false
    }
  }

  @objc
  public func hide() {
    if !isShowing {
      return
    }

    hideReloadScreen()
    isShowing = false
  }

  private func showReloadScreen() throws {
    let config = currentConfiguration ?? ReloadScreenConfiguration(options: nil)
    let appWindow = SceneGeometry.keyWindow()

    if let windowScene = SceneGeometry.foregroundActiveScene() {
      overlayWindow = ReloadScreenWindow(windowScene: windowScene)
    } else {
      overlayWindow = ReloadScreenWindow(frame: .zero)
    }

    guard let window = overlayWindow else {
      throw ReloadOverlayException()
    }

    window.windowLevel = UIWindow.Level.alert + 1
    window.backgroundColor = UIColor.clear
    // `Appearance.setColorScheme()` overrides the style of the existing windows only, so a new window
    // would use the system style.
    window.overrideUserInterfaceStyle = appWindow?.overrideUserInterfaceStyle ?? .unspecified
    window.isHidden = false

    let reloadScreenView = ReloadScreenView(frame: window.bounds)
    reloadScreenView.updateConfiguration(config)

    let viewController = UIViewController()
    viewController.view = reloadScreenView

    window.rootViewController = viewController

    currentReloadScreen = reloadScreenView
  }

  private func hideReloadScreen() {
    guard let window = overlayWindow else {
      return
    }

    let config = currentConfiguration ?? ReloadScreenConfiguration(options: nil)

    if config.fade {
      UIView.animate(withDuration: 0.3) {
        window.alpha = 0.0
      } completion: { _ in
        window.isHidden = true
        window.rootViewController = nil
        self.overlayWindow = nil
        self.currentReloadScreen = nil
      }
    } else {
      window.isHidden = true
      window.rootViewController = nil
      overlayWindow = nil
      currentReloadScreen = nil
    }
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
  }
}

// React Native modules read the key window when the new runtime starts, so the app window must stay key.
private final class ReloadScreenWindow: UIWindow {
  override var canBecomeKey: Bool {
    return false
  }
}
#else
typealias ReloadScreenManager = ReloadScreenManagerMacOS
#endif
