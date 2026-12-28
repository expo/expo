import CoreLocationUI
import ExpoModulesCore

enum LocationButtonText: String, Enumerable {
  case none
  case currentLocation = "Current Location"
  case sendCurrentLocation = "Send Current Location"
  case sendMyCurrentLocation = "Send My Current Location"
  case shareCurrentLocation = "Share Current Location"
  case shareMyCurrentLocation = "Share My Current Location"

  var label: CLLocationButtonLabel {
    switch self {
    case .none:
      return .none
    case .currentLocation:
      return .currentLocation
    case .sendCurrentLocation:
      return .sendCurrentLocation
    case .sendMyCurrentLocation:
      return .sendMyCurrentLocation
    case .shareCurrentLocation:
      return .shareCurrentLocation
    case .shareMyCurrentLocation:
      return .shareMyCurrentLocation
    }
  }
}
