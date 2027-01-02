//  Copyright (c) 2020 650 Industries, Inc. All rights reserved.

import Testing

@testable import EXUpdates

import EXManifests

@Suite("UpdatesBuildData", .serialized)
class UpdatesBuildDataTests {
  let scopeKey = "test"

  var testDatabaseDir: URL
  var db: UpdatesDatabase
  var logger: UpdatesLogger
  var manifest: ExpoUpdatesManifest
  var configChannelTestDictionary: [String: Any]
  var configChannelTest: UpdatesConfig
  var configChannelTestTwoDictionary: [String: Any]
  var configChannelTestTwo: UpdatesConfig

  init() throws {
    let applicationSupportDir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).last
    testDatabaseDir = applicationSupportDir!.appendingPathComponent("UpdatesBuildDataTests")

    try? FileManager.default.removeItem(atPath: testDatabaseDir.path)

    if !FileManager.default.fileExists(atPath: testDatabaseDir.path) {
      try FileManager.default.createDirectory(atPath: testDatabaseDir.path, withIntermediateDirectories: true)
    }

    db = UpdatesDatabase()

    logger = UpdatesLogger()

    manifest = ExpoUpdatesManifest(rawManifestJSON: [
      "runtimeVersion": "1",
      "id": "0eef8214-4833-4089-9dff-b4138a14f196",
      "createdAt": "2020-11-11T00:17:54.797Z",
      "launchAsset": ["url": "https://url.to/bundle.js", "contentType": "application/javascript"]
    ])

    configChannelTestDictionary = [
      UpdatesConfig.EXUpdatesConfigScopeKeyKey: scopeKey,
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRequestHeadersKey: ["expo-channel-name": "test"],
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
    ]
    configChannelTest = try UpdatesConfig.config(fromDictionary: configChannelTestDictionary)

    configChannelTestTwoDictionary = [
      UpdatesConfig.EXUpdatesConfigScopeKeyKey: scopeKey,
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRequestHeadersKey: ["expo-channel-name": "testTwo"],
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
    ]
    configChannelTestTwo = try UpdatesConfig.config(fromDictionary: configChannelTestTwoDictionary)

    // start every test with an update
    db.databaseQueue.sync {
      try! db.openDatabase(inDirectory: testDatabaseDir, logger: UpdatesLogger())
      let update = ExpoUpdatesUpdate.update(
        withExpoUpdatesManifest: manifest,
        extensions: [:],
        config: configChannelTest,
        database: db
      )
      try! db.addUpdate(update, config: configChannelTest)
    }
  }

  deinit {
    db.databaseQueue.sync {
      db.closeDatabase()
    }
    try? FileManager.default.removeItem(atPath: testDatabaseDir.path)
  }

  // MARK: - clearAllUpdatesFromDatabase

  @Test
  func `clears updates`() throws {
    db.databaseQueue.sync {
      #expect(try! db.allUpdates(withConfig: configChannelTest).count > 0)
    }

    db.databaseQueue.async {
      UpdatesBuildData.clearAllUpdatesAndSetStaticBuildData(database: self.db, directory: self.testDatabaseDir, config: self.configChannelTest, logger: self.logger, scopeKey: self.scopeKey)
    }

    db.databaseQueue.sync {
      #expect(try! db.allUpdates(withConfig: configChannelTest).count == 0)
    }
  }

  // MARK: - build data consistency

  @Test
  func `no updates are cleared and build data is set when build data is null`() throws {
    db.databaseQueue.sync {
      #expect(try! db.staticBuildData(withScopeKey: scopeKey) == nil)
      #expect(try! db.allUpdates(withConfig: configChannelTest).count == 1)
    }

    UpdatesBuildData.ensureBuildDataIsConsistentAsync(database: db, directory: testDatabaseDir, config: configChannelTest, logger: logger)

    db.databaseQueue.sync {
      #expect(try! db.staticBuildData(withScopeKey: scopeKey) != nil)
      #expect(try! db.allUpdates(withConfig: configChannelTest).count == 1)
    }
  }

  @Test
  func `no updates are cleared and build data is not set when build data is consistent with channel`() throws {
    db.databaseQueue.sync {
      #expect(try! db.allUpdates(withConfig: configChannelTest).count == 1)
      try! db.setStaticBuildData(UpdatesBuildData.getBuildDataFromConfig(configChannelTest), withScopeKey: configChannelTest.scopeKey)
    }

    UpdatesBuildData.ensureBuildDataIsConsistentAsync(database: db, directory: testDatabaseDir, config: configChannelTest, logger: logger)

    db.databaseQueue.sync {
      let staticBuildData = try! db.staticBuildData(withScopeKey: scopeKey)
      #expect(
        NSDictionary(dictionary: staticBuildData!).isEqual(to: UpdatesBuildData.getBuildDataFromConfig(configChannelTest)) == true
      )
      #expect(try! db.allUpdates(withConfig: configChannelTest).count == 1)
    }
  }

  @Test
  func `updates are cleared and build data is set when build data is inconsistent with channel`() throws {
    db.databaseQueue.sync {
      #expect(try! db.allUpdates(withConfig: configChannelTest).count == 1)
      try! db.setStaticBuildData(UpdatesBuildData.getBuildDataFromConfig(configChannelTest), withScopeKey: configChannelTest.scopeKey)
    }

    UpdatesBuildData.ensureBuildDataIsConsistentAsync(database: db, directory: testDatabaseDir, config: configChannelTestTwo, logger: logger)

    db.databaseQueue.sync {
      let staticBuildData = try! db.staticBuildData(withScopeKey: scopeKey)
      #expect(
        NSDictionary(dictionary: staticBuildData!).isEqual(to: UpdatesBuildData.getBuildDataFromConfig(configChannelTestTwo)) == true
      )
      #expect(try! db.allUpdates(withConfig: configChannelTestTwo).count == 0)
    }
  }

  @Test
  func `a URL override does not invalidate the embedded build data`() throws {
    db.databaseQueue.sync {
      #expect(try! db.allUpdates(withConfig: configChannelTest).count == 1)
      try! db.setStaticBuildData(UpdatesBuildData.getBuildDataFromConfig(configChannelTest), withScopeKey: configChannelTest.scopeKey)
    }

    // A URL override disables the embedded update even when the URL is unchanged.
    let configOverride = UpdatesConfigOverride(
      updateUrl: configChannelTest.updateUrl,
      requestHeaders: configChannelTest.requestHeaders
    )
    let configWithDisableAntiBrickingMeasures = configChannelTestDictionary.merging([UpdatesConfig.EXUpdatesConfigDisableAntiBrickingMeasures: true]) { current, _ in current }
    let configWithOverride = try UpdatesConfig.config(
      fromDictionary: configWithDisableAntiBrickingMeasures,
      configOverride: configOverride)
    UpdatesBuildData.ensureBuildDataIsConsistentAsync(database: db, directory: testDatabaseDir, config: configWithOverride, logger: logger)

    db.databaseQueue.sync {
      let staticBuildData = try! db.staticBuildData(withScopeKey: scopeKey)
      #expect(
        NSDictionary(dictionary: staticBuildData!).isEqual(to: UpdatesBuildData.getBuildDataFromConfig(configChannelTest)) == true
      )
      #expect(try! db.allUpdates(withConfig: configWithOverride).count == 1)
    }
  }

  @Test
  func `disabling the embedded update via an override keeps cached updates`() throws {
    db.databaseQueue.sync {
      #expect(try! db.allUpdates(withConfig: configChannelTest).count == 1)
      try! db.setStaticBuildData(UpdatesBuildData.getBuildDataFromConfig(configChannelTest), withScopeKey: configChannelTest.scopeKey)
    }

    let configOverride = UpdatesConfigOverride(
      updateUrl: URL(string: "https://example.com"),
      requestHeaders: ["expo-channel-name": "fromOverride"]
    )
    let configWithDisableAntiBrickingMeasures = configChannelTestDictionary.merging([UpdatesConfig.EXUpdatesConfigDisableAntiBrickingMeasures: true]) { current, _ in current }
    let configWithOverride = try UpdatesConfig.config(
      fromDictionary: configWithDisableAntiBrickingMeasures,
      configOverride: configOverride)
    UpdatesBuildData.ensureBuildDataIsConsistentAsync(database: db, directory: testDatabaseDir, config: configWithOverride, logger: logger)

    db.databaseQueue.sync {
      let staticBuildData = try! db.staticBuildData(withScopeKey: scopeKey)
      #expect(
        NSDictionary(dictionary: staticBuildData!).isEqual(to: UpdatesBuildData.getBuildDataFromConfig(configChannelTest)) == true
      )
      #expect(try! db.allUpdates(withConfig: configWithOverride).count == 1)
    }
  }

  // MARK: - code signing

  // what a version of expo-updates that did not track code signing stored for configChannelTest
  private let buildDataWithoutCodeSigningKeys: [String: Any] = [
    "EXUpdatesURL": "https://exp.host/@test/test",
    "EXUpdatesRequestHeaders": ["expo-channel-name": "test"],
    "EXUpdatesHasEmbeddedUpdate": true
  ]

  private func configWithCodeSigning(
    certificate: TestCertificate = .test,
    metadata: [String: String] = ["keyid": "main", "alg": "rsa-v1_5-sha256"],
    includeManifestResponseCertificateChain: Bool = false,
    allowUnsignedManifests: Bool = false
  ) throws -> UpdatesConfig {
    return try UpdatesConfig.config(fromDictionary: configChannelTestDictionary.merging([
      UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey: getTestCertificate(certificate),
      UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey: metadata,
      UpdatesConfig.EXUpdatesConfigCodeSigningIncludeManifestResponseCertificateChainKey: includeManifestResponseCertificateChain,
      UpdatesConfig.EXUpdatesConfigCodeSigningAllowUnsignedManifestsKey: allowUnsignedManifests
    ]) { current, _ in current })
  }

  private func updateCount(afterBuildWith storedConfig: UpdatesConfig, isReplacedByBuildWith config: UpdatesConfig) -> Int {
    db.databaseQueue.sync {
      try! db.setStaticBuildData(UpdatesBuildData.getBuildDataFromConfig(storedConfig), withScopeKey: storedConfig.scopeKey)
    }
    UpdatesBuildData.ensureBuildDataIsConsistentAsync(database: db, directory: testDatabaseDir, config: config, logger: logger)
    return db.databaseQueue.sync {
      try! db.allUpdates(withConfig: config).count
    }
  }

  // Stores an asset of the update that every test starts with, as a download by the previous build would have.
  private func storeAsset(withKey key: String) throws -> URL {
    let contents = Data("stored by the previous build".utf8)
    let asset = UpdateAsset(key: key, type: "png")
    asset.url = URL(string: "https://example.com/\(key).png")
    asset.downloadTime = Date()
    asset.contentHash = UpdatesUtils.hexEncodedSHA256WithData(contents)

    let assetUrl = testDatabaseDir.appendingPathComponent(asset.filename)
    try contents.write(to: assetUrl)
    try db.databaseQueue.sync {
      let update = try #require(try db.allUpdates(withConfig: configChannelTest).first)
      try db.addNewAssets([asset], toUpdateWithId: update.updateId)
    }
    return assetUrl
  }

  private func assetFileExists(at assetUrl: URL) -> Bool {
    // a wipe deletes the files on this queue after it has deleted the rows
    return FileDownloader.assetFilesQueue.sync {
      FileManager.default.fileExists(atPath: assetUrl.path)
    }
  }

  @Test
  func `signed build clears updates without stored build data`() throws {
    let config = try configWithCodeSigning()
    UpdatesBuildData.ensureBuildDataIsConsistentAsync(database: db, directory: testDatabaseDir, config: config, logger: logger)
    try db.databaseQueue.sync {
      let updates = try db.allUpdates(withConfig: config)
      let stored = try db.staticBuildData(withScopeKey: scopeKey)
      #expect(updates.isEmpty)
      #expect(stored != nil)
    }
  }

  @Test
  func `saved header override preserves cached updates only under the same certificate`() throws {
    let stored = try configWithCodeSigning()
    let headers = UpdatesConfigOverride(updateUrl: nil, requestHeaders: ["expo-channel-name": "preview"])
    let same = try UpdatesConfig.config(fromConfig: stored, configOverride: headers)
    let rotated = try UpdatesConfig.config(fromConfig: configWithCodeSigning(certificate: .chainRoot), configOverride: headers)
    #expect(updateCount(afterBuildWith: stored, isReplacedByBuildWith: same) == 1)
    #expect(updateCount(afterBuildWith: stored, isReplacedByBuildWith: rotated) == 0)
  }

  @Test
  func `no updates or assets are cleared when code signing configuration is unchanged`() throws {
    let assetUrl = try storeAsset(withKey: "stored-asset")
    let storedConfig = try configWithCodeSigning(includeManifestResponseCertificateChain: true, allowUnsignedManifests: true)
    let config = try configWithCodeSigning(includeManifestResponseCertificateChain: true, allowUnsignedManifests: true)

    #expect(updateCount(afterBuildWith: storedConfig, isReplacedByBuildWith: config) == 1)

    db.databaseQueue.sync {
      let staticBuildData = try! db.staticBuildData(withScopeKey: scopeKey)
      #expect(staticBuildData?[UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey] as? String == getTestCertificate(.test))
      #expect(try! db.allAssets().count == 1)
    }
    #expect(assetFileExists(at: assetUrl))
  }

  @Test
  func `no updates are cleared when code signing metadata spells out the default keyid and alg`() throws {
    let storedConfig = try configWithCodeSigning(metadata: [:])
    let config = try configWithCodeSigning(metadata: ["keyid": "root", "alg": "rsa-v1_5-sha256"])

    #expect(updateCount(afterBuildWith: storedConfig, isReplacedByBuildWith: config) == 1)
  }

  @Test
  func `updates are cleared when code signing certificate changes`() throws {
    let storedConfig = try configWithCodeSigning(certificate: .test)
    let config = try configWithCodeSigning(certificate: .chainRoot)

    #expect(updateCount(afterBuildWith: storedConfig, isReplacedByBuildWith: config) == 0)
  }

  @Test
  func `assets are cleared when code signing certificate changes`() throws {
    let assetUrl = try storeAsset(withKey: "stored-asset")
    let storedConfig = try configWithCodeSigning(certificate: .test)
    let config = try configWithCodeSigning(certificate: .chainRoot)

    #expect(updateCount(afterBuildWith: storedConfig, isReplacedByBuildWith: config) == 0)

    let assets = try db.databaseQueue.sync {
      try db.allAssets()
    }
    #expect(assets.isEmpty)
    #expect(!assetFileExists(at: assetUrl))
  }

  @Test
  func `an asset stored before code signing certificate changes is not reused by a later update`() async throws {
    _ = try storeAsset(withKey: "shared-asset")
    let storedConfig = try configWithCodeSigning(certificate: .test)
    let config = try configWithCodeSigning(certificate: .chainRoot)

    #expect(updateCount(afterBuildWith: storedConfig, isReplacedByBuildWith: config) == 0)

    let laterUpdate = ExpoUpdatesUpdate.update(
      withExpoUpdatesManifest: ExpoUpdatesManifest(rawManifestJSON: [
        "runtimeVersion": "1",
        "id": "8b3c2e10-4f5a-4a1e-9c77-2b0f1d6a4e21",
        "createdAt": "2026-01-02T00:17:54.797Z",
        "launchAsset": ["key": "later-bundle", "url": "https://example.com/index.bundle", "contentType": "application/javascript"],
        "assets": [["key": "shared-asset", "url": "https://example.com/shared-asset.png", "fileExtension": ".png"]]
      ]),
      extensions: [:],
      config: config,
      database: db
    )
    let loader = RecordingAppLoader(
      config: config,
      logger: logger,
      database: db,
      directory: testDatabaseDir,
      launchedUpdate: nil,
      completionQueue: DispatchQueue.global(qos: .default)
    )
    // Assigned before any read, so the lazy initializer that reads `app.manifest` never runs.
    loader.embeddedUpdate = nil

    let success: Bool = await withCheckedContinuation { continuation in
      loader.updateResponseBlock = { _ in true }
      loader.assetBlock = { _, _, _, _ in }
      loader.successBlock = { _ in continuation.resume(returning: true) }
      loader.errorBlock = { _ in continuation.resume(returning: false) }
      loader.startLoading(fromUpdateResponse: UpdateResponse(
        responseHeaderData: nil,
        manifestUpdateResponsePart: ManifestUpdateResponsePart(updateManifest: laterUpdate),
        directiveUpdateResponsePart: nil
      ))
    }

    #expect(success == true)
    // the loader asks for an asset to be downloaded only when it has nothing stored to use for it
    #expect(loader.downloadedKeys.contains("shared-asset"))
  }

  @Test
  func `updates are cleared when code signing keyid changes`() throws {
    let storedConfig = try configWithCodeSigning(metadata: ["keyid": "main", "alg": "rsa-v1_5-sha256"])
    let config = try configWithCodeSigning(metadata: ["keyid": "other", "alg": "rsa-v1_5-sha256"])

    #expect(updateCount(afterBuildWith: storedConfig, isReplacedByBuildWith: config) == 0)
  }

  @Test
  func `updates are cleared when code signing includeManifestResponseCertificateChain changes`() throws {
    let storedConfig = try configWithCodeSigning(includeManifestResponseCertificateChain: false)
    let config = try configWithCodeSigning(includeManifestResponseCertificateChain: true)

    #expect(updateCount(afterBuildWith: storedConfig, isReplacedByBuildWith: config) == 0)
  }

  @Test
  func `updates are cleared when code signing allowUnsignedManifests changes`() throws {
    let storedConfig = try configWithCodeSigning(allowUnsignedManifests: true)
    let config = try configWithCodeSigning(allowUnsignedManifests: false)

    #expect(updateCount(afterBuildWith: storedConfig, isReplacedByBuildWith: config) == 0)
  }

  @Test
  func `updates are cleared once when code signing is turned on`() throws {
    let config = try configWithCodeSigning()
    db.databaseQueue.sync {
      try! db.setStaticBuildData(buildDataWithoutCodeSigningKeys, withScopeKey: scopeKey)
    }

    UpdatesBuildData.ensureBuildDataIsConsistentAsync(database: db, directory: testDatabaseDir, config: config, logger: logger)

    try db.databaseQueue.sync {
      try #require(try db.allUpdates(withConfig: config).count == 0)
      // an update stored from here on was verified with this configuration
      let update = ExpoUpdatesUpdate.update(withExpoUpdatesManifest: manifest, extensions: [:], config: config, database: db)
      try db.addUpdate(update, config: config)
    }

    UpdatesBuildData.ensureBuildDataIsConsistentAsync(database: db, directory: testDatabaseDir, config: config, logger: logger)

    db.databaseQueue.sync {
      #expect(try! db.allUpdates(withConfig: config).count == 1)
    }
  }

  @Test
  func `updates are cleared when code signing is turned off`() throws {
    let storedConfig = try configWithCodeSigning()

    #expect(updateCount(afterBuildWith: storedConfig, isReplacedByBuildWith: configChannelTest) == 0)
  }

  @Test
  func `no updates are cleared without code signing when build data has no code signing keys`() throws {
    db.databaseQueue.sync {
      try! db.setStaticBuildData(buildDataWithoutCodeSigningKeys, withScopeKey: scopeKey)
    }

    UpdatesBuildData.ensureBuildDataIsConsistentAsync(database: db, directory: testDatabaseDir, config: configChannelTest, logger: logger)

    db.databaseQueue.sync {
      #expect(try! db.allUpdates(withConfig: configChannelTest).count == 1)
    }
  }

  // MARK: - isBuildDataConsistent

  @Test
  func `should return false for code signing alg change`() throws {
    // a configuration can only be created with rsa-v1_5-sha256, so the other value is written into the build data
    let buildData = UpdatesBuildData.getBuildDataFromConfig(try configWithCodeSigning())
    let metadata = try #require(buildData[UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey] as? [String: String])
    #expect(metadata["alg"] == "rsa-v1_5-sha256")
    let buildDataWithOtherAlg = buildData.merging([
      UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey: metadata.merging(["alg": "other"]) { _, new in new }
    ]) { _, new in new }

    #expect(UpdatesBuildData.isBuildDataConsistent(buildData, buildDataWithOtherAlg) == false)
  }

  @Test
  func `should return true for same data`() {
    let sourceBuildData: [String: Any] = [
      "EXUpdatesURL": "https://example.com",
      "EXUpdatesRequestHeaders": ["expo-channel-name": "default"],
    ]
    let targetBuildData: [String: Any] = [
      "EXUpdatesURL": "https://example.com",
      "EXUpdatesRequestHeaders": ["expo-channel-name": "default"],
    ]
    #expect(UpdatesBuildData.isBuildDataConsistent(sourceBuildData, targetBuildData) == true)
  }

  @Test
  func `should return false for EXUpdatesRequestHeaders change`() {
    let sourceBuildData: [String: Any] = [
      "EXUpdatesURL": "https://example.com",
      "EXUpdatesRequestHeaders": ["expo-channel-name": "default"],
    ]
    let targetBuildData: [String: Any] = [
      "EXUpdatesURL": "https://example.com",
      "EXUpdatesRequestHeaders": ["expo-channel-name": "preview"],
    ]
    #expect(UpdatesBuildData.isBuildDataConsistent(sourceBuildData, targetBuildData) == false)
  }

  @Test
  func `should support migration with new EXUpdatesHasEmbeddedUpdate key`() {
    let sourceBuildData: [String: Any] = [
      "EXUpdatesURL": "https://example.com",
      "EXUpdatesRequestHeaders": ["expo-channel-name": "default"],
    ]
    let targetBuildData: [String: Any] = [
      "EXUpdatesURL": "https://example.com",
      "EXUpdatesRequestHeaders": ["expo-channel-name": "default"],
      "EXUpdatesHasEmbeddedUpdate": true
    ]
    #expect(UpdatesBuildData.isBuildDataConsistent(sourceBuildData, targetBuildData) == true)
  }

  @Test
  func `should not overwrite existing data from the default build data`() {
    let sourceBuildData: [String: Any] = [
      "EXUpdatesURL": "https://example.com",
      "EXUpdatesHasEmbeddedUpdate": false
    ]
    let targetBuildData: [String: Any] = [
      "EXUpdatesURL": "https://example.com",
      "EXUpdatesHasEmbeddedUpdate": false
    ]
    #expect(UpdatesBuildData.isBuildDataConsistent(sourceBuildData, targetBuildData) == true)
  }
}
