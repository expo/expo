import Foundation
import ExpoModulesCore

internal final class FileSystemDirectory: FileSystemPath {
  init(url: URL) {
    super.init(url: url, isDirectory: true)
  }

  override func validateType() throws {
    try withCorrectTypeAndScopedAccess(permission: .read) {
      var isDirectory: ObjCBool = false
      if FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory) {
        if !isDirectory.boolValue {
          throw InvalidTypeDirectoryException()
        }
      }
    }
  }

  func create(_ options: CreateOptions) throws {
    try withCorrectTypeAndScopedAccess(permission: .write) {
      guard try needsCreation(options) else {
        return
      }
      try validateCanCreate(options)
      do {
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: options.intermediates, attributes: nil)
      } catch {
        throw UnableToCreateException(error.localizedDescription)
      }
    }
  }

  var size: Int64 {
    get throws {
      try validatePermission(.read)
      guard let rootPath = strdup(url.path) else {
        throw UnableToGetSizeException("the path could not be read")
      }
      defer { free(rootPath) }
      var paths: [UnsafeMutablePointer<CChar>?] = [rootPath, nil]
      guard let tree = fts_open(&paths, FTS_PHYSICAL | FTS_NOCHDIR, nil) else {
        throw UnableToGetSizeException("the directory could not be opened")
      }
      defer { fts_close(tree) }

      var size: Int64 = 0
      while let entry = fts_read(tree)?.pointee {
        let isRoot = entry.fts_level == FTS_ROOTLEVEL
        switch Int32(entry.fts_info) {
        case FTS_D, FTS_F, FTS_SL, FTS_DEFAULT:
          if !isRoot {
            size += entry.fts_statp.pointee.st_size
          }
        case FTS_DNR, FTS_ERR:
          throw UnableToGetSizeException("a directory could not be read")
        case FTS_NS where isRoot:
          throw UnableToGetSizeException("the directory does not exist")
        default:
          break
        }
      }
      return size
    }
  }

  override var exists: Bool {
    guard checkPermission(.read) else {
      return false
    }
    var isDirectory: ObjCBool = false
    if FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory) {
      return isDirectory.boolValue
    }
    return false
  }

  // Internal only function
  func listAsRecords() throws -> [[String: Any]] {
    try withCorrectTypeAndScopedAccess(permission: .read) {
    var contents: [[String: Any]] = []

    let items = try FileManager.default.contentsOfDirectory(at: url, includingPropertiesForKeys: nil)
      for item in items {
        contents.append(["isDirectory": item.hasDirectoryPath, "uri": item.absoluteString])
      }
      return contents
    }
  }

  func validatePath() throws {
    guard url.isFileURL && url.hasDirectoryPath else {
      throw Exception(name: "wrong type", description: "tried to create a directory with a file path")
    }
  }

  func info() throws -> DirectoryInfo {
    try withCorrectTypeAndScopedAccess(permission: .read) {
      if !exists {
        let result = DirectoryInfo()
        result.exists = false
        result.uri = url.absoluteString
        return result
      }
      switch url.scheme {
      case "file":
        let result = DirectoryInfo()
        result.exists = true
        result.uri = url.absoluteString
        result.size = try size
        result.files = (try? FileManager.default.contentsOfDirectory(atPath: url.path)) ?? []
        result.modificationTime = try modificationTime
        result.creationTime = try creationTime
        return result
      default:
        throw UnableToGetInfoException("url scheme \(String(describing: url.scheme)) is not supported")
      }
    }
  }

  func needsCreation(_ options: CreateOptions) throws -> Bool {
    if !exists {
      return true
    }
    return !options.idempotent
  }
}
