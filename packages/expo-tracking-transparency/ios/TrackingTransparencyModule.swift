import AdSupport
import ExpoModulesCore

@ExpoModule("ExpoTrackingTransparency")
public class TrackingTransparencyModule: Module {
  public override func didCreate() {
    EXPermissionsMethodsDelegate.register(
      [TrackingTransparencyPermissionRequester()],
      withPermissionsManager: appContext?.permissions
    )
  }

  @JS(.withAsync("getAdvertisingIdAsync"))
  func getAdvertisingId() -> String {
    return ASIdentifierManager.shared().advertisingIdentifier.uuidString
  }

  // Not on the main actor: `trackingAuthorizationStatus` is a synchronous call to another process.
  @JS
  func getPermissionsAsync() async throws -> [String: Any] {
    return try await withCheckedThrowingContinuation { continuation in
      let (resolve, reject) = permissionBlocks(continuation)
      EXPermissionsMethodsDelegate.getPermissionWithPermissionsManager(
        appContext?.permissions,
        withRequester: TrackingTransparencyPermissionRequester.self,
        resolve: resolve,
        reject: reject
      )
    }
  }

  // On the main actor: the request reads `UIApplication.applicationState`.
  @JS
  @MainActor
  func requestPermissionsAsync() async throws -> [String: Any] {
    return try await withCheckedThrowingContinuation { continuation in
      let (resolve, reject) = permissionBlocks(continuation)
      EXPermissionsMethodsDelegate.askForPermission(
        withPermissionsManager: appContext?.permissions,
        withRequester: TrackingTransparencyPermissionRequester.self,
        resolve: resolve,
        reject: reject
      )
    }
  }

  private func permissionBlocks(
    _ continuation: CheckedContinuation<[String: Any], any Error>
  ) -> (EXPromiseResolveBlock, EXPromiseRejectBlock) {
    let resolve: EXPromiseResolveBlock = { result in
      continuation.resume(returning: result as? [String: Any] ?? [:])
    }
    let reject: EXPromiseRejectBlock = { code, message, _ in
      continuation.resume(throwing: Exception(name: code ?? "", description: message ?? "", code: code ?? ""))
    }
    return (resolve, reject)
  }
}
