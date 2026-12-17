// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation

/// The `__expo_device_*` params of a launch URL: a device code that the tool that opens the URL
/// already approved with its own session. Same contract as `expo-dev-launcher`.
struct LaunchURLDeviceLoginRequest: Equatable {
  let deviceCode: String
  let matchValue: String

  static func parse(_ url: URL) -> LaunchURLDeviceLoginRequest? {
    let queryItems = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
    func query(_ name: String) -> String? {
      guard let value = queryItems.first(where: { $0.name == name })?.value, !value.isEmpty else {
        return nil
      }
      return value
    }

    // The token call always sends Expo Go's own client ID, so a code for another client cannot work.
    guard let deviceCode = query("__expo_device_code"),
          let matchValue = query("__expo_device_match"),
          query("__expo_device_client") == DeviceLoginService.clientId else {
      return nil
    }
    return LaunchURLDeviceLoginRequest(deviceCode: deviceCode, matchValue: matchValue)
  }
}

/// Holds the request of the launch URL that is being resolved, until `ExpoGoHomeBridge` opens it.
/// Not persisted: a device code lives ten minutes.
@objc(EXLaunchURLDeviceLogin)
public final class LaunchURLDeviceLogin: NSObject {
  private static let lock = NSLock()
  private static var pending: LaunchURLDeviceLoginRequest?

  private override init() {
    super.init()
  }

  /// Call with every launch URL before its `__expo_*` params are removed. A URL without the params
  /// clears the request of an earlier URL, so a request never signs in for a different open.
  @objc(captureFromURL:)
  public static func capture(from url: URL) {
    // Simulator only: on a device, a link from another app could sign Expo Go in to the sender's
    // account. A simulator has the same risk, because the check does not look at the sender. That
    // is the accepted risk: a launch URL can already open any project.
    #if targetEnvironment(simulator)
    let request = LaunchURLDeviceLoginRequest.parse(url)
    lock.lock()
    defer { lock.unlock() }
    pending = request
    #endif
  }

  /// For an open that does not go through `resolveLaunchUrl:` and `ExpoGoHomeBridge`, so the request
  /// of an earlier URL cannot sign in for it.
  @objc public static func clear() {
    _ = take()
  }

  /// The captured request, once.
  static func take() -> LaunchURLDeviceLoginRequest? {
    lock.lock()
    defer { lock.unlock() }
    defer { pending = nil }
    return pending
  }
}
