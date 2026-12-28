import CoreLocation
import ExpoModulesCore
import UIKit

final class LocationButtonAuthorization: NSObject, CLLocationManagerDelegate {
  private let locationManager = CLLocationManager()
  private var onResult: ((LocationPermissionResponse) -> Void)?

  override init() {
    super.init()
    locationManager.delegate = self
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleAppDidBecomeActive),
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )
  }

  var currentResponse: LocationPermissionResponse {
    switch locationManager.authorizationStatus {
    case .authorizedWhenInUse:
      return LocationPermissionResponse.whenInUse(accuracy: locationManager.accuracyAuthorization)
    case .authorizedAlways:
      return LocationPermissionResponse.always(accuracy: locationManager.accuracyAuthorization)
    case .denied, .restricted:
      return LocationPermissionResponse.denied
    case .notDetermined:
      return LocationPermissionResponse.undetermined
    @unknown default:
      return LocationPermissionResponse.undetermined
    }
  }

  func waitForResult(_ onResult: @escaping (LocationPermissionResponse) -> Void) {
    self.onResult = onResult
  }

  // The dialog of the location button has two options:
  // - "OK" changes the permission, so `locationManagerDidChangeAuthorization` runs.
  // - "Not Now" changes nothing, so the delegate stays silent. The app becoming active again
  //   is the only signal that the dialog closed.
  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    guard manager.authorizationStatus != .notDetermined else {
      return
    }
    finishWaiting()
  }

  @objc
  private func handleAppDidBecomeActive() {
    finishWaiting()
  }

  private func finishWaiting() {
    guard let onResult else {
      return
    }
    self.onResult = nil
    onResult(currentResponse)
  }
}
