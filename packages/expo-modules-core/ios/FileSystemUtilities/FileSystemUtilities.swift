import Foundation

public enum FileSystemPermissionFlags {
  case none
  case read
  case write
}

let validSchemas = ["assets-library", "http", "https", "ph"]

public struct FileSystemUtilities {
  @discardableResult
  public static func ensureDirExists(at url: URL?) -> Bool {
    guard let url else {
      return false
    }
    let exists = FileManager.default.fileExists(atPath: url.path)

    if !exists {
      do {
        try FileManager.default.createDirectory(atPath: url.path, withIntermediateDirectories: true)
      } catch {
        return false
      }
    }

    return true
  }

  public static func generatePathInCache(_ appContext: AppContext?, in directory: String, extension: String) -> String {
    guard let appContext, let dirPath = appContext.config.cacheDirectory?.appendingPathComponent(directory) else {
      return ""
    }
    let fileName = UUID().uuidString.appending(`extension`)
    ensureDirExists(at: dirPath)
    return dirPath.appendingPathComponent(fileName).path
  }

  public static func permissions(_ appContext: AppContext?, for uri: URL) -> [FileSystemPermissionFlags] {
    guard let scheme = uri.scheme else {
      return [.none]
    }

    if validSchemas.contains(scheme) {
      return [.read]
    }

    if scheme == "file" {
      return getPathPermissions(appContext, for: uri)
    }

    return [.none]
  }

  public static func isReadableFile(_ appContext: AppContext?, _ uri: URL) -> Bool {
    if(!permissions(appContext, for: uri).contains(.read)) {
      return false
    }

    let validSchemas = ["assets-library", "http", "https", "ph"]

    guard let scheme = uri.scheme else {
      return false
    }

    if validSchemas.contains(scheme) {
      return true
    }

    return FileManager.default.isReadableFile(atPath: uri.path)
  }

  private static func getPathPermissions(_ appContext: AppContext?, for path: URL) -> [FileSystemPermissionFlags] {
    guard let appContext else {
      return [.read, .write]
    }
    switch localPathAccess(path, internalDirectories: internalDirectories(appContext.config), scoped: appContext.config.scoped) {
    case .readWrite:
      return [.read, .write]
    case .read:
      return [.read]
    case .denied:
      return []
    case .system:
      // Defer permission checks for external paths to the underlying system at the time of file operations
      return [.read, .write]
    }
  }

  public static func getInternalPathPermissions(_ appContext: AppContext?, for url: URL) -> [FileSystemPermissionFlags] {
    guard let appContext else {
      return [.none]
    }
    switch localPathAccess(url, internalDirectories: internalDirectories(appContext.config), scoped: appContext.config.scoped) {
    case .readWrite:
      return [.read, .write]
    case .read:
      return [.read]
    case .denied, .system:
      return [.none]
    }
  }

  private static func internalDirectories(_ config: AppContextConfig) -> [URL?] {
    let temporaryDirectories = config.scoped ? [config.temporaryDirectory] : []
    return [config.cacheDirectory, config.documentDirectory, config.applicationSupportDirectory] + temporaryDirectories
      + config.appGroupSharedDirectories
  }

  enum LocalPathAccess {
    case readWrite
    case read
    case denied
    case system
  }

  static func localPathAccess(
    _ url: URL,
    internalDirectories: [URL?],
    scoped: Bool,
    bundleDirectory: URL = Bundle.main.bundleURL,
    temporaryDirectory: URL = FileManager.default.temporaryDirectory,
    containerDirectory: URL = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true)
  ) -> LocalPathAccess {
    guard let path = scoped ? resolvedPath(url) : url.standardizedFileURL.path else {
      return .denied
    }
    let isInside = { (directory: URL) in
      isPath(path, inside: scoped ? resolvedDirectories.path(for: directory) : directory.standardizedFileURL.path)
    }

    if internalDirectories.contains(where: { $0.map(isInside) ?? false }) {
      return .readWrite
    }
    if isInside(bundleDirectory) {
      return .read
    }
    if scoped {
      if isReactNativeTemporaryFile(path, temporaryDirectory: temporaryDirectory) {
        return .read
      }
      if isInside(temporaryDirectory) || isInside(containerDirectory) {
        return .denied
      }
    }
    return .system
  }

  // React Native gives these files random names, so only an app that got the URI can open one.
  private static func isReactNativeTemporaryFile(_ path: String, temporaryDirectory: URL) -> Bool {
    let directory = URL(fileURLWithPath: resolvedDirectories.path(for: temporaryDirectory), isDirectory: true).appendingPathComponent("ReactNative").path
    return (path as NSString).deletingLastPathComponent == directory
  }

  private static func resolvedPath(_ url: URL) -> String? {
    guard let followedPath = pathFollowingLinks(url) else {
      return nil
    }
    var existing = URL(fileURLWithPath: followedPath, isDirectory: false)
    var missingComponents: [String] = []
    while (try? FileManager.default.attributesOfItem(atPath: existing.path)) == nil, existing.pathComponents.count > 1 {
      missingComponents.insert(existing.lastPathComponent, at: 0)
      existing.deleteLastPathComponent()
    }
    return missingComponents.reduce(existing.resolvingSymlinksInPath()) { $0.appendingPathComponent($1) }.path
  }

  // Resolves `..` after each link, as the kernel does, so `link/..` means the parent of the link's target.
  private static func pathFollowingLinks(_ url: URL) -> String? {
    var resolved: [String] = []
    var pending = Array(url.absoluteURL.path.split(separator: "/").map(String.init).reversed())
    var followedLinks = 0
    while let component = pending.popLast() {
      if component == "." {
        continue
      }
      if component == ".." {
        _ = resolved.popLast()
        continue
      }
      let candidate = "/" + (resolved + [component]).joined(separator: "/")
      if let destination = try? FileManager.default.destinationOfSymbolicLink(atPath: candidate) {
        followedLinks += 1
        if followedLinks > maxSymbolicLinks {
          return nil
        }
        if destination.hasPrefix("/") {
          resolved.removeAll()
        }
        pending.append(contentsOf: destination.split(separator: "/").map(String.init).reversed())
      } else {
        resolved.append(component)
      }
    }
    return "/" + resolved.joined(separator: "/")
  }

  // The kernel's MAXSYMLINKS. A path with more links fails with ELOOP.
  private static let maxSymbolicLinks = 32

  private static let resolvedDirectories = ResolvedDirectoryCache()

  private static func isPath(_ path: String, inside directoryPath: String) -> Bool {
    return path == directoryPath || path.hasPrefix(directoryPath.hasSuffix("/") ? directoryPath : directoryPath + "/")
  }

  private final class ResolvedDirectoryCache: @unchecked Sendable {
    private let lock = NSLock()
    private var paths: [String: String] = [:]

    func path(for directory: URL) -> String {
      lock.lock()
      defer { lock.unlock() }
      if let path = paths[directory.path] {
        return path
      }
      let path = FileSystemUtilities.resolvedPath(directory) ?? directory.standardizedFileURL.path
      paths[directory.path] = path
      return path
    }
  }

  private static func getAppGroupSharedDirectories(_ appContext: AppContext) -> [String] {
    let appGroups = appContext.appCodeSignEntitlements.appGroups ?? []
    var appGroupSharedDirectories: [String] = []
    for appGroup in appGroups {
      if let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) {
        appGroupSharedDirectories.append(directory.standardized.path)
      }
    }
    return appGroups
  }
}
