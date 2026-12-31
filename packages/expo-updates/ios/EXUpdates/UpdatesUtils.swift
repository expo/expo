//  Copyright © 2019 650 Industries. All rights reserved.

// swiftlint:disable force_unwrapping

import Foundation
import SystemConfiguration
import CommonCrypto
import Reachability
import ExpoModulesCore
#if canImport(ExpoUpdatesSettings)
import ExpoUpdatesSettings
#endif

internal extension Array where Element: Equatable {
  mutating func remove(_ element: Element) {
    if let index = firstIndex(of: element) {
      remove(at: index)
    }
  }
}

/**
 * In brownfield setups the Expo project is packaged as an xcframework, so
 * resources like Expo.plist, main.jsbundle, and image assets live in the
 * framework bundle instead of the host app's main bundle.
 *
 * `updatesBundle` resolves to whichever bundle actually contains the
 * expo-updates resources at runtime: `Bundle.main` for standard apps,
 * or the framework bundle for brownfield xcframeworks.
 */
internal let updatesBundle: Bundle = {
  if Bundle.main.path(forResource: "Expo", ofType: "plist") != nil {
    return Bundle.main
  }
  return Bundle(for: UpdatesUtils.self)
}()

@objc(EXUpdatesUtils)
@objcMembers
public final class UpdatesUtils: NSObject {
  private static let EXUpdatesUtilsErrorDomain = "EXUpdatesUtils"

  // MARK: - Public methods

  // Refactored to a common method used by both UpdatesUtils and ErrorRecovery
  public static func updatesApplicationDocumentsDirectory() -> URL {
    let fileManager = FileManager.default
#if os(tvOS)
    let applicationDocumentsDirectory = fileManager.urls(for: .cachesDirectory, in: .userDomainMask).last!
#else
    let applicationDocumentsDirectory = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).last!
#endif
    return applicationDocumentsDirectory
  }

  public static func initializeUpdatesDirectory() throws -> URL {
    let fileManager = FileManager.default
    let applicationDocumentsDirectory = UpdatesUtils.updatesApplicationDocumentsDirectory()
    let updatesDirectory = applicationDocumentsDirectory.appendingPathComponent(".expo-internal")
    let updatesDirectoryPath = updatesDirectory.path

    var isDir = ObjCBool(false)
    let exists = fileManager.fileExists(atPath: updatesDirectoryPath, isDirectory: &isDir)

    if exists {
      if !isDir.boolValue {
        throw NSError(
          domain: EXUpdatesUtilsErrorDomain,
          code: 1005,
          userInfo: [
            NSLocalizedDescriptionKey: "Failed to create the Updates Directory; a file already exists with the required directory name"
          ]
        )
      }
    } else {
      try fileManager.createDirectory(atPath: updatesDirectoryPath, withIntermediateDirectories: true)
    }
    return updatesDirectory
  }

  /**
   * Asset filenames are built from manifest-controlled values, so a filename holding a path
   * separator or a `..` component would resolve outside the updates directory.
   *
   * Matching is done on unicode scalars because `String.contains` compares grapheme clusters, and
   * a separator followed by a combining mark forms one cluster that does not equal the separator.
   * The filesystem still sees the separator byte.
   */
  public static func isSafeFilename(_ filename: String) -> Bool {
    return !filename.isEmpty &&
      filename != "." &&
      filename != ".." &&
      !filename.unicodeScalars.contains("/") &&
      !filename.unicodeScalars.contains("\\") &&
      !filename.unicodeScalars.contains("\0")
  }

  // Re-applied on every launch so toggling the config back off re-includes the directory. Only affects backup size.
  public static func setExcludedFromBackup(_ directory: URL, excluded: Bool, logger: UpdatesLogger) {
    var url = directory
    do {
      var resourceValues = URLResourceValues()
      resourceValues.isExcludedFromBackup = excluded
      try url.setResourceValues(resourceValues)
    } catch {
      logger.warn(.systemExcludeFromBackupFailed, cause: error, values: ["value": "\(excluded)"])
    }
  }

  // MARK: - Internal methods

  public static func defaultNativeStateMachineContextJson() -> [String: Any?] {
    return UpdatesStateContext().json
  }

  internal static func shouldCheckForUpdate(withConfig config: UpdatesConfig, logger: UpdatesLogger) -> Bool {
    func isConnectedToWifi() -> Bool {
      do {
        return try Reachability().connection == .wifi
      } catch {
        logger.error(.systemMeteredNetworkCheckFailed, cause: error)
        return false
      }
    }

    switch config.checkOnLaunch {
    case .Always:
      return true
    case .WifiOnly:
      return isConnectedToWifi()
    case .Never:
      return false
    case .ErrorRecoveryOnly:
      // check will happen later on if there's an error
      return false
    }
  }

  internal static func embeddedAssetsMap(withConfig config: UpdatesConfig, database: UpdatesDatabase, logger: UpdatesLogger) -> [String: String] {
    var assetFilesMap: [String: String] = [:]
    let embeddedManifest: Update? = EmbeddedAppLoader.embeddedManifest(withConfig: config, database: database)
    let embeddedAssets = embeddedManifest?.assets() ?? []

    // Prepopulate with embedded assets
    for asset in embeddedAssets {
      if let assetKey = asset.key,
        !asset.isLaunchAsset {
        let absolutePath = path(forBundledAsset: asset)
        let message = "AppLauncherWithDatabase: embedded asset key = \(asset.key ?? ""), main bundle filename = \(asset.mainBundleFilename ?? ""), path = \(absolutePath ?? "")"
        logger.debug(message: message)
        if let absolutePath = absolutePath {
          assetFilesMap[assetKey] = URL(fileURLWithPath: absolutePath).absoluteString
        }
      }
    }

    return assetFilesMap
  }

  internal static func url(forBundledAsset asset: UpdateAsset) -> URL? {
    guard let mainBundleDir = asset.mainBundleDir else {
      return updatesBundle.url(forResource: asset.mainBundleFilename, withExtension: asset.type)
    }
    return updatesBundle.url(forResource: asset.mainBundleFilename, withExtension: asset.type, subdirectory: mainBundleDir)
  }

  internal static func path(forBundledAsset asset: UpdateAsset) -> String? {
    return path(forBundledAsset: asset, in: updatesBundle)
  }

  internal static func path(forBundledAsset asset: UpdateAsset, in bundle: Bundle) -> String? {
    guard let mainBundleDir = asset.mainBundleDir else {
      return bundle.path(forResource: asset.mainBundleFilename, ofType: asset.type)
    }
    return bundle.path(forResource: asset.mainBundleFilename, ofType: asset.type, inDirectory: mainBundleDir)
  }

  /**
   Purges entries in the expo-updates log file that are older than 1 day
   */
  internal static func purgeUpdatesLogsOlderThanOneDay(logger: UpdatesLogger) {
    UpdatesLogReader().purgeLogEntries { error in
      if let error = error {
        logger.warn(.systemLogPurgeFailed, cause: error)
      }
    }
  }

  public static func isNativeDebuggingEnabled() -> Bool {
#if canImport(ExpoUpdatesSettings)
    return ExpoUpdatesSettings.nativeDebug
#elseif EX_UPDATES_NATIVE_DEBUG
    return true
#else
    return false
#endif
  }

  internal static func isProtectedDataAvailable() -> Bool {
#if os(iOS)
    // UIApplication must be read on the main thread. Off the main thread, keep the old behavior.
    guard Thread.isMainThread else {
      return true
    }
    return UIApplication.shared.isProtectedDataAvailable
#else
    return true
#endif
  }

  internal static func isUsingCustomInitialization() -> Bool {
#if canImport(ExpoUpdatesSettings)
    return ExpoUpdatesSettings.customInit
#elseif EX_UPDATES_CUSTOM_INIT
    return true
#else
    return false
#endif
  }

  internal static func shouldCopyEmbeddedAssets() -> Bool {
#if canImport(ExpoUpdatesSettings)
    return ExpoUpdatesSettings.copyEmbeddedAssets
#elseif EX_UPDATES_COPY_EMBEDDED_ASSETS
    return true
#else
    return false
#endif
  }

  internal static func shouldAssertInvalidState() -> Bool {
#if canImport(ExpoUpdatesSettings)
    return ExpoUpdatesSettings.assertInvalidState
#elseif EX_UPDATES_ASSERT_INVALID_STATE
    return true
#else
    return false
#endif
  }

  internal static func isUsingDevClient() -> Bool {
#if canImport(ExpoUpdatesSettings)
    return ExpoUpdatesSettings.usesDevClient
#elseif USE_DEV_CLIENT
    return true
#else
    return false
#endif
  }

  internal static func runBlockOnMainThread(_ block: @escaping () -> Void) {
    if Thread.isMainThread {
      block()
    } else {
      DispatchQueue.main.async {
        block()
      }
    }
  }

  internal static func hexEncodedSHA256WithData(_ data: Data) -> String {
    var digest = [UInt8](repeating: 0, count: Int(CC_SHA256_DIGEST_LENGTH))
    data.withUnsafeBytes { bytes in
      _ = CC_SHA256(bytes.baseAddress, CC_LONG(data.count), &digest)
    }
    return digest.reduce("") { $0 + String(format: "%02x", $1) }
  }

  internal static func base64UrlEncodedSHA256WithData(_ data: Data) -> String {
    var digest = [UInt8](repeating: 0, count: Int(CC_SHA256_DIGEST_LENGTH))
    data.withUnsafeBytes { bytes in
      _ = CC_SHA256(bytes.baseAddress, CC_LONG(data.count), &digest)
    }
    let base64EncodedDigest = Data(digest).base64EncodedString()

    // ref. https://datatracker.ietf.org/doc/html/rfc4648#section-5
    return base64EncodedDigest
      .trimmingCharacters(in: CharacterSet(charactersIn: "=")) // remove extra padding
      .replacingOccurrences(of: "+", with: "-") // replace "+" character w/ "-"
      .replacingOccurrences(of: "/", with: "_") // replace "/" character w/ "_"
  }
}

// swiftlint:enable force_unwrapping
