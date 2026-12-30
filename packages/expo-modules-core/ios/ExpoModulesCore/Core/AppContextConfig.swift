// Copyright 2023-present 650 Industries. All rights reserved.

public struct AppContextConfig {
  public let documentDirectory: URL?
  public let cacheDirectory: URL?
  public let applicationSupportDirectory: URL?
  public let temporaryDirectory: URL
  public let appGroupSharedDirectories: [URL]
  public let scoped: Bool
  public let userDefaults: UserDefaults
  private let keychainServicePrefix: String
  public let readOnlyFiles: [URL]

  public init(documentDirectory: URL?, cacheDirectory: URL?, appGroups: [String]?) {
    self.documentDirectory = documentDirectory ?? FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
    self.cacheDirectory = cacheDirectory ?? FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
    self.applicationSupportDirectory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
    self.temporaryDirectory = FileManager.default.temporaryDirectory
    self.readOnlyFiles = []
    self.scoped = false
    self.userDefaults = .standard
    self.keychainServicePrefix = ""

    var sharedDirectories: [URL] = []
    for appGroup in appGroups ?? [] {
      if let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) {
        sharedDirectories.append(directory)
      }
    }
    self.appGroupSharedDirectories = sharedDirectories
  }

  public init(
    scopedDocumentDirectory: URL,
    cacheDirectory: URL,
    applicationSupportDirectory: URL,
    temporaryDirectory: URL,
    userDefaults: UserDefaults,
    keychainServicePrefix: String,
    readOnlyFiles: [URL] = []
  ) {
    self.documentDirectory = scopedDocumentDirectory
    self.cacheDirectory = cacheDirectory
    self.applicationSupportDirectory = applicationSupportDirectory
    self.temporaryDirectory = temporaryDirectory
    self.appGroupSharedDirectories = []
    self.readOnlyFiles = readOnlyFiles
    self.scoped = true
    self.userDefaults = userDefaults
    self.keychainServicePrefix = keychainServicePrefix
  }

  public func keychainService(_ service: String) -> String {
    return keychainServicePrefix + service
  }
}
