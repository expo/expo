import CoreLocation
import CoreLocationUI
import ExpoModulesCore

// `CLLocationButton` has square corners by default. The button uses the default corner radius of
// the Android location button instead, so that it looks the same on both platforms.
private let defaultCornerRadius = 8.0
// `setViewSize` treats a negative dimension as not set, so the layout decides that axis.
private let unsetDimension = -1.0
// On the iOS simulator, `CLLocationButton` crashes when its frame is empty. A device does not
// crash. The button starts with a 1 by 1 frame and stays hidden until the view has a size, so
// that the app also runs on the simulator. The button cannot be created later, when the view
// has a size: without a size in `style`, the view takes its size from the button.
private let nonEmptyFrame = CGRect(x: 0, y: 0, width: 1, height: 1)

final class LocationButtonView: ExpoView {
  let onPermissionResult = EventDispatcher()
  let onError = EventDispatcher()

  var text: LocationButtonText?
  var buttonBackgroundColor: UIColor?
  var buttonTintColor: UIColor?
  var cornerRadius: Double?

  private let button = CLLocationButton(frame: nonEmptyFrame)
  private let authorization = LocationButtonAuthorization()
  private let systemBackgroundColor: UIColor?
  private let systemTintColor: UIColor?
  private var usesIntrinsicWidth = false
  private var usesIntrinsicHeight = false
  private var reportedSize: CGSize?

  required init(appContext: AppContext? = nil) {
    systemBackgroundColor = button.backgroundColor
    systemTintColor = button.tintColor
    super.init(appContext: appContext)
    button.isHidden = true
    button.icon = .arrowFilled
    button.addTarget(self, action: #selector(handleTap), for: .touchUpInside)
    addSubview(button)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    if bounds.width == 0 {
      usesIntrinsicWidth = true
    }
    if bounds.height == 0 {
      usesIntrinsicHeight = true
    }
    updateViewSize()
    button.isHidden = bounds.isEmpty
    if !bounds.isEmpty {
      button.frame = bounds
    }
  }

  func applyProps() {
    button.label = text?.label ?? .none
    button.backgroundColor = buttonBackgroundColor ?? systemBackgroundColor
    button.tintColor = buttonTintColor ?? systemTintColor
    button.cornerRadius = cornerRadius ?? defaultCornerRadius
    updateViewSize()
  }

  private func updateViewSize() {
    guard usesIntrinsicWidth || usesIntrinsicHeight else {
      return
    }
    let intrinsicSize = button.intrinsicContentSize
    let size = CGSize(
      width: usesIntrinsicWidth ? intrinsicSize.width : unsetDimension,
      height: usesIntrinsicHeight ? intrinsicSize.height : unsetDimension
    )
    guard size != reportedSize else {
      return
    }
    reportedSize = size
    setViewSize(size)
  }

  @objc
  private func handleTap() {
    if let missingKey = LocationPlistKeys.firstMissing(in: LocationPermissionKind.foreground.plistKeys) {
      let exception = MissingPlistKeyException(missingKey)
      onError(["code": exception.code, "message": exception.reason])
      return
    }
    let response = authorization.currentResponse
    if response.status == EXPermissionStatusGranted && response.accuracy == .full {
      sendPermissionResult(response)
      return
    }
    authorization.waitForResult { [weak self] response in
      self?.sendPermissionResult(response)
    }
  }

  private func sendPermissionResult(_ response: LocationPermissionResponse) {
    onPermissionResult([
      "status": EXPermissionsService.permissionString(for: response.status),
      "scope": response.scope.rawValue,
      "accuracy": response.accuracy.rawValue,
      "granted": response.status == EXPermissionStatusGranted,
      "canAskAgain": response.status != EXPermissionStatusDenied,
      "expires": "never"
    ])
  }
}
