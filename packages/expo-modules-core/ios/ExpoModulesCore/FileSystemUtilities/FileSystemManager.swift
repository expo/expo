// Copyright 2023-present 650 Industries. All rights reserved.

import Foundation

/// - Warning: The ObjC name `EXFileSystemLegacyUtilities` is resolved at runtime via
///   `NSClassFromString` from `EXModuleRegistryProvider.m`.
///   Renaming the class will break that call site silently at runtime.
@objc(EXFileSystemLegacyUtilities)
public class FileSystemManager: NSObject, EXInternalModule, EXFileSystemInterface, EXFilePermissionModuleInterface {
  @objc
  public let documentDirectory: String

  @objc
  public let cachesDirectory: String

  @objc
  public let applicationSupportDirectory: String

  @objc
  public let temporaryDirectory: String

  var appGroupSharedDirectories: [String]?

  var isScoped: Bool = false

  private var readOnlyFiles: [URL] = []

  @objc
  public init(documentDirectory: String, cachesDirectory: String, applicationSupportDirectory: String, temporaryDirectory: String) {
    self.documentDirectory = documentDirectory
    self.cachesDirectory = cachesDirectory
    self.applicationSupportDirectory = applicationSupportDirectory
    self.temporaryDirectory = temporaryDirectory
    self.isScoped = true

    super.init()
    ensureDirExists(withPath: self.cachesDirectory)
    ensureDirExists(withPath: self.documentDirectory)
    ensureDirExists(withPath: self.applicationSupportDirectory)
    ensureDirExists(withPath: temporaryDirectory)
  }

  @available(*, deprecated, message: "Use init(documentDirectory:cachesDirectory:applicationSupportDirectory:temporaryDirectory:) instead.")
  @objc
  public convenience init(documentDirectory: String, cachesDirectory: String, applicationSupportDirectory: String) {
    self.init(
      documentDirectory: documentDirectory,
      cachesDirectory: cachesDirectory,
      applicationSupportDirectory: applicationSupportDirectory,
      temporaryDirectory: FileManager.default.temporaryDirectory.path
    )
  }

  required public override init() {
    let documentPaths = NSSearchPathForDirectoriesInDomains(.documentDirectory, .userDomainMask, true)
    self.documentDirectory = documentPaths[0]

    let cachesPaths = NSSearchPathForDirectoriesInDomains(.cachesDirectory, .userDomainMask, true)
    self.cachesDirectory = cachesPaths[0]

    let applicationSupportDirectoryPaths =
    NSSearchPathForDirectoriesInDomains(.applicationSupportDirectory, .userDomainMask, true)
    self.applicationSupportDirectory = applicationSupportDirectoryPaths[0]
    self.temporaryDirectory = FileManager.default.temporaryDirectory.path

    super.init()
    ensureDirExists(withPath: self.cachesDirectory)
    ensureDirExists(withPath: self.documentDirectory)
    ensureDirExists(withPath: self.applicationSupportDirectory)
  }

  public convenience init(config: AppContextConfig) {
    if config.scoped, let documentDirectory = config.documentDirectory, let cacheDirectory = config.cacheDirectory,
      let applicationSupportDirectory = config.applicationSupportDirectory {
      self.init(
        documentDirectory: documentDirectory.path,
        cachesDirectory: cacheDirectory.path,
        applicationSupportDirectory: applicationSupportDirectory.path,
        temporaryDirectory: config.temporaryDirectory.path
      )
    } else {
      self.init()
    }
    readOnlyFiles = config.readOnlyFiles
    maybeInitAppGroupSharedDirectories(config.appGroupSharedDirectories)
  }

  public convenience init(appGroupSharedDirectories directories: [URL]) {
    self.init()
    maybeInitAppGroupSharedDirectories(directories)
  }

  public static func exportedInterfaces() -> [Protocol] {
    return [EXFileSystemInterface.self, EXFilePermissionModuleInterface.self]
  }

  @objc
  public func permissions(forURI uri: URL) -> EXFileSystemPermissionFlags {
    let validSchemas = [
      "assets-library",
      "http",
      "https",
      "ph"
    ]

    if validSchemas.contains(uri.scheme ?? "") {
      return EXFileSystemPermissionFlags.read
    }
    if uri.scheme == "file" {
      return getPathPermissions(uri.absoluteString)
    }
    return []
  }

  @objc
  public func generatePath(inDirectory directory: String, withExtension ext: String) -> String {
    let fileName = "\(UUID().uuidString)\(ext)"
    ensureDirExists(withPath: directory)
    return (directory as NSString).appendingPathComponent(fileName)
  }

  @objc
  @discardableResult
  public func ensureDirExists(withPath path: String) -> Bool {
    let url = URL(fileURLWithPath: path)
    return FileSystemUtilities.ensureDirExists(at: url)
  }

  @objc
  public func getPathPermissions(_ path: String) -> EXFileSystemPermissionFlags {
    guard let url = convertToUrl(string: path) else {
      return []
    }
    switch localPathAccess(url) {
    case .readWrite:
      return [.read, .write]
    case .read:
      return .read
    case .denied:
      return []
    case .system:
      return systemPathPermissions(url)
    }
  }

  @objc
  public func getInternalPathPermissions(_ url: URL) -> EXFileSystemPermissionFlags {
    switch localPathAccess(url) {
    case .readWrite:
      return [.read, .write]
    case .read:
      return .read
    case .denied, .system:
      return []
    }
  }

  @objc
  public func getExternalPathPermissions(_ url: URL) -> EXFileSystemPermissionFlags {
    switch localPathAccess(url) {
    case .denied:
      return []
    case .read:
      return systemPathPermissions(url).intersection(.read)
    case .readWrite, .system:
      return systemPathPermissions(url)
    }
  }

  private func localPathAccess(_ url: URL) -> FileSystemUtilities.LocalPathAccess {
    let temporaryDirectories = isScoped ? [temporaryDirectory] : []
    let directories = [cachesDirectory, documentDirectory, applicationSupportDirectory] + temporaryDirectories + (appGroupSharedDirectories ?? [])
    return FileSystemUtilities.localPathAccess(
      url,
      internalDirectories: directories.map { URL(fileURLWithPath: $0, isDirectory: true) },
      readOnlyFiles: readOnlyFiles,
      scoped: isScoped
    )
  }

  private func systemPathPermissions(_ url: URL) -> EXFileSystemPermissionFlags {
    var filePermissions: EXFileSystemPermissionFlags = []
    if FileManager.default.isReadableFile(atPath: url.path) {
      filePermissions.insert(.read)
    }
    if FileManager.default.isWritableFile(atPath: url.path) {
      filePermissions.insert(.write)
    }
    return filePermissions
  }

  internal func maybeInitAppGroupSharedDirectories(_ directories: [URL]) {
    if appGroupSharedDirectories != nil {
      return
    }
    var appGroupSharedDirectories: [String] = []
    for directory in directories {
      appGroupSharedDirectories.append(directory.standardized.path)
    }
    self.appGroupSharedDirectories = appGroupSharedDirectories
  }
}
