import Foundation
import ExpoModulesCore

internal class FileSystemPath: SharedObject {
  var url: URL

  func validateType() throws {
    throw NotImplementedException()
  }

  init(url: URL, isDirectory: Bool) {
    let standardizedUrl = url.deletingLastPathComponent().appendingPathComponent(url.lastPathComponent, isDirectory: isDirectory)
    self.url = standardizedUrl
  }

  func validatePermission(_ flag: FileSystemPermissionFlags) throws {
    if !checkPermission(flag) {
      throw MissingPermissionException(url.absoluteString)
    }
  }

  func checkPermission(_ flag: FileSystemPermissionFlags) -> Bool {
    return FileSystemUtilities.permissions(appContext, for: url).contains(flag)
  }

  func validateCanCreate(_ options: CreateOptions) throws {
    if try !options.overwrite && exists {
      throw FileAlreadyExistsException(url.absoluteString)
    }
  }

  var exists: Bool {
    get throws {
      FileManager.default.fileExists(atPath: url.path)
    }
  }

  func delete() throws {
    try validatePermission(.write)
    guard FileManager.default.fileExists(atPath: url.path) else {
      throw UnableToDeleteException("path does not exist")
    }
    do {
      try FileManager.default.removeItem(at: url)
    } catch {
      throw UnableToDeleteException(error.localizedDescription)
    }
  }

  func getMoveOrCopyPath(to destination: FileSystemPath) throws -> URL {
    if let destination = destination as? FileSystemDirectory {
      if self is FileSystemFile {
        try validateSourceNameIsDirectChild(of: destination)
        return destination.url.appendingPathComponent(url.lastPathComponent)
      }
      // self if FileSystemDirectory
      // we match unix behavior https://askubuntu.com/a/763915
      if destination.exists {
        try validateSourceNameIsDirectChild(of: destination)
        return destination.url.appendingPathComponent(url.lastPathComponent, isDirectory: true)
      }
      return destination.url
    }
    // destination is FileSystemFile
    guard self is FileSystemFile else {
      throw CopyOrMoveDirectoryToFileException()
    }
    return destination.url
  }

  // Only the destination directory passed the permission check, so the source name has to stay inside it.
  private func validateSourceNameIsDirectChild(of destination: FileSystemDirectory) throws {
    guard directChildUrl(of: destination.url, name: url.lastPathComponent) != nil else {
      throw UnableToCreateException("the source name must be a single path segment")
    }
  }

  // Overwriting deletes the existing destination first. When the destination is the source
  // or one of its ancestors, that delete would remove the source too.
  // Symlinks and aliases such as `/private/var` are resolved, so they cannot hide the overlap.
  private func validateDestinationDoesNotContainSource(_ destinationUrl: URL) throws {
    let sourceComponents = url.resolvingSymlinksInPath().standardizedFileURL.pathComponents
    let destinationComponents = destinationUrl.resolvingSymlinksInPath().standardizedFileURL.pathComponents
    if sourceComponents.starts(with: destinationComponents) {
      throw DestinationContainsSourceException()
    }
  }

  func copy(to destination: FileSystemPath, options: RelocationOptions) throws {
    try validatePermission(.read)
    try destination.validatePermission(.write)
    let destinationUrl = try getMoveOrCopyPath(to: destination)
 
    if options.overwrite && FileManager.default.fileExists(atPath: destinationUrl.path) {
      try validateDestinationDoesNotContainSource(destinationUrl)
      try FileManager.default.removeItem(at: destinationUrl)
    }

    try FileManager.default.copyItem(at: url, to: destinationUrl)
  }

  func move(to destination: FileSystemPath, options: RelocationOptions) throws {
    try validatePermission(.write)
    try destination.validatePermission(.write)
    let destinationUrl = try getMoveOrCopyPath(to: destination)

    if options.overwrite && FileManager.default.fileExists(atPath: destinationUrl.path) {
      try validateDestinationDoesNotContainSource(destinationUrl)
      // rename(2) replaces the destination file in one step, so it is never missing.
      // It fails for a directory destination or across volumes. Those cases delete and then move.
      if self is FileSystemFile && Darwin.rename(url.path, destinationUrl.path) == 0 {
        // rename(2) does nothing when both paths are hard links to the same file, so remove the source link.
        if isSeparateHardLink(url, of: destinationUrl) {
          try FileManager.default.removeItem(at: url)
        }
        url = destinationUrl
        return
      }
      try FileManager.default.removeItem(at: destinationUrl)
    }

    try FileManager.default.moveItem(at: url, to: destinationUrl)
    url = destinationUrl
  }

  // True when both paths are the same file but different directory entries.
  // A name that differs only in case, on a case-insensitive volume, is one entry.
  private func isSeparateHardLink(_ source: URL, of destination: URL) -> Bool {
    func fileId(_ url: URL, followingSymlinks: Bool = false) -> [UInt64]? {
      var info = stat()
      let result = followingSymlinks ? stat(url.path, &info) : lstat(url.path, &info)
      return result == 0 ? [UInt64(info.st_dev), UInt64(info.st_ino)] : nil
    }
    guard let sourceFile = fileId(source), sourceFile == fileId(destination),
      let sourceFolder = fileId(source.deletingLastPathComponent(), followingSymlinks: true),
      let destinationFolder = fileId(destination.deletingLastPathComponent(), followingSymlinks: true)
    else {
      return false
    }
    let sameName = source.lastPathComponent.caseInsensitiveCompare(destination.lastPathComponent) == .orderedSame
    return sourceFolder != destinationFolder || !sameName
  }

  func getRenamedUrl(newName: String) -> URL {
    return url.deletingLastPathComponent().appendingPathComponent(newName)
  }

  func rename(_ newName: String) throws {
    try validatePermission(.write)
    // Only the current location passed the permission check, so the new name has to stay in the same directory.
    guard directChildUrl(of: url.deletingLastPathComponent(), name: newName) != nil else {
      throw UnableToCreateException("child name must be a single path segment")
    }
    let newUrl = getRenamedUrl(newName: newName)
    try FileManager.default.moveItem(at: url, to: newUrl)
    // Refetch the URL to ensure it has the correct trailing slash, which differs for directories and files.
    let updatedUrl = getRenamedUrl(newName: newName)
    url = updatedUrl
  }

  var modificationTime: Int64 {
    get throws {
      let modificationDate: Date = try getAttribute(.modificationDate, atPath: url.path)
      return Int64(modificationDate.timeIntervalSince1970 * 1000)
    }
  }

  var creationTime: Int64 {
    get throws {
      let creationDate: Date = try getAttribute(.creationDate, atPath: url.path)
      return Int64(creationDate.timeIntervalSince1970 * 1000)
    }
  }

  internal func getAttribute<T>(_ key: FileAttributeKey, atPath path: String) throws -> T {
    try validatePermission(.read)
    let attributes = try FileManager.default.attributesOfItem(atPath: path)

    guard let attribute = attributes[key] else {
      throw UnableToGetFileAttribute("attributes do not contain \(key)")
    }
    guard let attributeCasted = attribute as? T else {
      throw UnableToGetFileAttribute("\(key) is not of expected type")
    }
    return attributeCasted
  }

  @discardableResult
  func withCorrectTypeAndScopedAccess<T>(
    permission: FileSystemPermissionFlags,
    _ work: () throws -> T
  ) throws -> T {
    let accessed = url.startAccessingSecurityScopedResource()
    defer { if accessed { url.stopAccessingSecurityScopedResource() } }

    try validatePermission(permission)

    return try work()
  }
}
