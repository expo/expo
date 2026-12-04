import ExpoModulesCore

let onScreenshotEventName = "onScreenshot"

public final class ScreenCaptureModule: Module {
  private var isBeingObserved = false
  private var isListening = false
  private var recordingOverlay: UIView?
  private var secureCanvas: SecureWindowCanvas?
  private var privacyOverlayView: UIView?
  private var blurIntensity: CGFloat = 0.5
  private var keyWindow: UIWindow? {
    return SceneGeometry.keyWindow()
  }

  public func definition() -> ModuleDefinition {
    Name("ExpoScreenCapture")

    Events(onScreenshotEventName)

    OnDestroy {
      let canvas = self.secureCanvas
      self.secureCanvas = nil
      DispatchQueue.main.async {
        canvas?.restore()
        self.hideRecordingOverlay()
        self.disableAppSwitcherProtection()
      }
    }

    OnStartObserving {
      self.setIsBeing(observed: true)
    }

    OnStopObserving {
      self.setIsBeing(observed: false)
    }

    AsyncFunction("preventScreenCapture") {
      self.preventScreenRecording()
      try self.preventScreenshots()

      NotificationCenter.default.addObserver(
        self,
        selector: #selector(self.preventScreenRecording),
        name: UIScreen.capturedDidChangeNotification,
        object: nil
      )
    }.runOnQueue(.main)

    AsyncFunction("allowScreenCapture") {
      self.allowScreenshots()
      self.hideRecordingOverlay()

      NotificationCenter.default.removeObserver(
        self,
        name: UIScreen.capturedDidChangeNotification,
        object: nil
      )
    }.runOnQueue(.main)

    AsyncFunction("enableAppSwitcherProtection") { (blurIntensity: CGFloat) in
      self.blurIntensity = blurIntensity
      enableAppSwitcherProtection()
    }.runOnQueue(.main)

    AsyncFunction("disableAppSwitcherProtection") {
      disableAppSwitcherProtection()
    }.runOnQueue(.main)
  }

  private func setIsBeing(observed: Bool) {
    self.isBeingObserved = observed
    let shouldListen = self.isBeingObserved

    if shouldListen && !isListening {
      NotificationCenter.default.addObserver(
        self,
        selector: #selector(self.listenForScreenCapture),
        name: UIApplication.userDidTakeScreenshotNotification,
        object: nil
      )
      isListening = true
    } else if !shouldListen && isListening {
      NotificationCenter.default.removeObserver(
        self,
        name: UIApplication.userDidTakeScreenshotNotification,
        object: nil
      )
      isListening = false
    }
  }

  @objc
  func preventScreenRecording() {
    let window = keyWindow
    updateRecordingOverlay(in: window?.screen.isCaptured == true ? window : nil)
  }

  func updateRecordingOverlay(in window: UIWindow?) {
    guard let window else {
      hideRecordingOverlay()
      return
    }
    guard recordingOverlay?.superview !== window else { return }
    let previousOverlay = recordingOverlay
    let overlay = UIView(frame: window.bounds)
    overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    overlay.backgroundColor = .black
    // UIKit can insert a full-screen presentation after the recording blocker.
    overlay.layer.zPosition = 1
    window.addSubview(overlay)
    recordingOverlay = overlay
    previousOverlay?.removeFromSuperview()
    if previousOverlay == nil {
      NotificationCenter.default.addObserver(
        self,
        selector: #selector(self.preventScreenRecording),
        name: UIWindow.didBecomeKeyNotification,
        object: nil
      )
    }
  }

  @objc
  func listenForScreenCapture() {
    sendEvent(onScreenshotEventName, [
      "body": nil
    ])
  }

  private func hideRecordingOverlay() {
    guard let recordingOverlay else { return }
    NotificationCenter.default.removeObserver(self, name: UIWindow.didBecomeKeyNotification, object: nil)
    recordingOverlay.removeFromSuperview()
    self.recordingOverlay = nil
  }

  private func preventScreenshots() throws {
    if let canvas = secureCanvas, let protected = canvas.window, protected === keyWindow {
      return
    }

    guard let keyWindow else {
      throw NoKeyWindowException()
    }

    // The protected window changed or died; move protection to the current key window.
    // Attach the new canvas before releasing the old one so a failed attach keeps
    // the existing protection in place.
    guard let canvas = SecureWindowCanvas(protecting: keyWindow) else {
      throw SecureCanvasAttachmentException()
    }
    secureCanvas?.restore()
    secureCanvas = canvas
  }

  private func allowScreenshots() {
    secureCanvas?.restore()
    secureCanvas = nil
  }

  private func enableAppSwitcherProtection() {
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(appWillResignActive),
      name: UIApplication.willResignActiveNotification,
      object: nil
    )

    NotificationCenter.default.addObserver(
      self,
      selector: #selector(onAppDidBecomeActive),
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )
  }

  private func disableAppSwitcherProtection() {
    NotificationCenter.default.removeObserver(
      self,
      name: UIApplication.willResignActiveNotification,
      object: nil
    )

    NotificationCenter.default.removeObserver(
      self,
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )

    removePrivacyOverlay()
  }

  @objc
  private func appWillResignActive() {
    showPrivacyOverlay()
  }

  @objc
  private func onAppDidBecomeActive() {
    removePrivacyOverlay()
  }

  private func showPrivacyOverlay() {
    // Don't add a new overlay if one already exists
    guard self.privacyOverlayView == nil,
      let keyWindow = keyWindow else {
      return
    }

    let overlayView = makePrivacyOverlayView(for: keyWindow)
    overlayView.frame = keyWindow.bounds
    overlayView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    overlayView.alpha = 0

    keyWindow.addSubview(overlayView)
    self.privacyOverlayView = overlayView

    if let blurEffectView = overlayView as? AnimatedBlurEffectView {
      blurEffectView.setupBlur()
    }

    UIView.animate(
      withDuration: 0.3,
      delay: 0,
      options: [.curveEaseOut],
      animations: {
        overlayView.alpha = 1.0
      }
    )
  }

  private func makePrivacyOverlayView(for window: UIWindow) -> UIView {
    guard UIAccessibility.isReduceTransparencyEnabled else {
      return AnimatedBlurEffectView(style: .light, intensity: self.blurIntensity)
    }
    if let snapshotView = BlurredSnapshotView(snapshotOf: window, intensity: self.blurIntensity) {
      return snapshotView
    }
    // Without a snapshot to blur, fully cover the content instead of leaving it readable.
    let opaqueView = UIView()
    opaqueView.backgroundColor = .white
    return opaqueView
  }

  private func removePrivacyOverlay() {
    guard let overlayView = self.privacyOverlayView else {
      return
    }
    UIView.animate(
      withDuration: 0.25,
      delay: 0,
      options: [.curveEaseIn],
      animations: {
        overlayView.alpha = 0
      },
      completion: { _ in
        overlayView.removeFromSuperview()
        self.privacyOverlayView = nil
      }
    )
  }
}

internal final class NoKeyWindowException: Exception {
  override var reason: String {
    "Screenshots cannot be prevented because the app has no key window yet. Retry after the app's first window is visible, for example after the first render"
  }
}

internal final class SecureCanvasAttachmentException: Exception {
  override var reason: String {
    "Screenshots cannot be prevented because the window is not attached to the screen yet, so the secure canvas could not be installed. Screenshots remain possible. Retry after the window is fully presented"
  }
}
