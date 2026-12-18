//  Copyright (c) 2020 650 Industries, Inc. All rights reserved.

import Testing

@testable import EXUpdates

import EXManifests

private extension Data {
  mutating func appendStringData(_ str: String) {
    self.append(str.data(using: .utf8)!)
  }
}

@Suite("FileDownloaderManifestParsing manifest parsing")
struct FileDownloaderManifestParsingTests {
  let database = UpdatesDatabase()
  let updatesDirectory: URL

  init() {
    let applicationSupportDir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).last
    updatesDirectory = applicationSupportDir!.appendingPathComponent("UpdatesDirectoryTests")
  }

  func createDownloader(config: UpdatesConfig) -> FileDownloader {
    return FileDownloader(config: config, logger: UpdatesLogger(), updatesDirectory: updatesDirectory, database: database)
  }

  @Test
  func `JSON body`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
    ])
    let downloader = createDownloader(config: config)

    let contentType = "application/json"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: ["content-type": contentType, "expo-protocol-version": "0"]
    )!

    let bodyData = CertificateFixtures.testExpoUpdatesManifestBody.data(using: .utf8)!

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred == nil)
    #expect(resultUpdateResponse?.manifestUpdateResponsePart != nil)
    #expect(resultUpdateResponse?.manifestUpdateResponsePart?.updateManifest.manifest.isVerified() == false)
  }

  @Test
  func `multipart body`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
    ])
    let downloader = createDownloader(config: config)

    let boundary = "blah"
    let contentType = "multipart/mixed; boundary=\(boundary)"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: ["content-type": contentType, "expo-protocol-version": "0"]
    )!

    let bodyData = Self.mutlipartData(
      boundary: boundary,
      manifest: CertificateFixtures.testExpoUpdatesManifestBody,
      manifestSignature: nil,
      certificateChain: nil,
      directive: CertificateFixtures.testDirectiveNoUpdateAvailable,
      directiveSignature: nil
    )

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred == nil)
    #expect(resultUpdateResponse != nil)
    #expect(resultUpdateResponse?.manifestUpdateResponsePart != nil)
    #expect(resultUpdateResponse?.manifestUpdateResponsePart?.updateManifest.manifest.isVerified() == false)

    #expect(resultUpdateResponse?.directiveUpdateResponsePart != nil)
    #expect(resultUpdateResponse?.directiveUpdateResponsePart?.updateDirective is NoUpdateAvailableUpdateDirective == true)
  }

  @Test
  func `multipart body only directive`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
    ])
    let downloader = createDownloader(config: config)

    let boundary = "blah"
    let contentType = "multipart/mixed; boundary=\(boundary)"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: ["content-type": contentType]
    )!

    let bodyData = Self.mutlipartData(
      boundary: boundary,
      manifest: nil,
      manifestSignature: nil,
      certificateChain: nil,
      directive: CertificateFixtures.testDirectiveNoUpdateAvailable,
      directiveSignature: nil
    )

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred == nil)
    #expect(resultUpdateResponse != nil)

    #expect(resultUpdateResponse?.manifestUpdateResponsePart == nil)

    #expect(resultUpdateResponse?.directiveUpdateResponsePart != nil)
    #expect(resultUpdateResponse?.directiveUpdateResponsePart?.updateDirective is NoUpdateAvailableUpdateDirective == true)
  }

  @Test
  func `multipart body only directive v0 compatibility mode`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigEnableExpoUpdatesProtocolV0CompatibilityModeKey: true
    ])
    let downloader = createDownloader(config: config)

    let boundary = "blah"
    let contentType = "multipart/mixed; boundary=\(boundary)"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: ["content-type": contentType]
    )!

    let bodyData = Self.mutlipartData(
      boundary: boundary,
      manifest: nil,
      manifestSignature: nil,
      certificateChain: nil,
      directive: CertificateFixtures.testDirectiveNoUpdateAvailable,
      directiveSignature: nil
    )

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred?.localizedDescription == "Multipart response missing manifest part. Manifest is required in version 0 of the expo-updates protocol. This may be due to the response being for a different protocol version.")
    #expect(resultUpdateResponse == nil)
  }

  @Test
  func `multipart body no relevant parts`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
    ])
    let downloader = createDownloader(config: config)

    let boundary = "blah"
    let contentType = "multipart/mixed; boundary=\(boundary)"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: ["content-type": contentType]
    )!

    let bodyData = Self.mutlipartData(
      boundary: boundary,
      manifest: nil,
      manifestSignature: nil,
      certificateChain: nil,
      directive: nil,
      directiveSignature: nil,
      extraneous: ""
    )

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred == nil)
    #expect(resultUpdateResponse != nil)

    #expect(resultUpdateResponse?.manifestUpdateResponsePart == nil)
    #expect(resultUpdateResponse?.directiveUpdateResponsePart == nil)
  }

  @Test
  func `multipart body empty`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
    ])
    let downloader = createDownloader(config: config)

    let boundary = "blah"
    let contentType = "multipart/mixed; boundary=\(boundary)"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: ["content-type": contentType]
    )!

    let bodyData = Data()

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred == nil)
    #expect(resultUpdateResponse != nil)

    #expect(resultUpdateResponse?.manifestUpdateResponsePart == nil)
    #expect(resultUpdateResponse?.directiveUpdateResponsePart == nil)
  }

  @Test
  func `nil body protocol 1`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
    ])
    let downloader = createDownloader(config: config)

    let boundary = "blah"
    let contentType = "multipart/mixed; boundary=\(boundary)"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: ["expo-protocol-version": "1"]
    )!

    let bodyData: Data? = nil

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred == nil)
    #expect(resultUpdateResponse != nil)

    #expect(resultUpdateResponse?.manifestUpdateResponsePart == nil)
    #expect(resultUpdateResponse?.directiveUpdateResponsePart == nil)
  }

  @Test
  func `204 response protocol 1`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
    ])
    let downloader = createDownloader(config: config)

    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 204,
      httpVersion: "HTTP/1.1",
      headerFields: ["expo-protocol-version": "1"]
    )!

    let bodyData: Data? = nil

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred == nil)
    #expect(resultUpdateResponse != nil)

    #expect(resultUpdateResponse?.manifestUpdateResponsePart == nil)
    #expect(resultUpdateResponse?.directiveUpdateResponsePart == nil)
  }

  @Test
  func `204 response no protocol`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
    ])
    let downloader = createDownloader(config: config)

    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 204,
      httpVersion: "HTTP/1.1",
      headerFields: [:]
    )!

    let bodyData: Data? = nil

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred?.localizedDescription == "Missing body in remote update")
    #expect(resultUpdateResponse == nil)
  }

  @Test
  func `json body signed`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey: getTestCertificate(.test),
      UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey: [:],
    ])
    let downloader = createDownloader(config: config)
    let contentType = "application/json"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: [
        "expo-protocol-version": "0",
        "expo-sfv-version": "0",
        "content-type": contentType,
        "expo-signature": CertificateFixtures.testExpoUpdatesManifestBodySignature,
      ]
    )!

    let bodyData = CertificateFixtures.testExpoUpdatesManifestBody.data(using: .utf8)!

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred == nil)
    #expect(resultUpdateResponse?.manifestUpdateResponsePart != nil)
    #expect(resultUpdateResponse?.manifestUpdateResponsePart?.updateManifest.manifest.isVerified() == true)
  }

  @Test
  func `multipart body signed`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey: getTestCertificate(.test),
      UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey: [:],
    ])
    let downloader = createDownloader(config: config)

    let boundary = "blah"
    let contentType = "multipart/mixed; boundary=\(boundary)"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: [
        "expo-protocol-version": "0",
        "expo-sfv-version": "0",
        "content-type": contentType
      ]
    )!

    let bodyData = Self.mutlipartData(
      boundary: boundary,
      manifest: CertificateFixtures.testExpoUpdatesManifestBody,
      manifestSignature: CertificateFixtures.testExpoUpdatesManifestBodySignature,
      certificateChain: nil,
      directive: CertificateFixtures.testDirectiveNoUpdateAvailable,
      directiveSignature: CertificateFixtures.testDirectiveNoUpdateAvailableSignature
    )

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred == nil)
    #expect(resultUpdateResponse != nil)
    #expect(resultUpdateResponse != nil)
    #expect(resultUpdateResponse?.manifestUpdateResponsePart != nil)
    #expect(resultUpdateResponse?.manifestUpdateResponsePart?.updateManifest.manifest.isVerified() == true)

    #expect(resultUpdateResponse?.directiveUpdateResponsePart != nil)
    #expect(resultUpdateResponse?.directiveUpdateResponsePart?.updateDirective is NoUpdateAvailableUpdateDirective == true)
  }

  @Test
  func `json body expects signed receives unsigned`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey: getTestCertificate(.test),
      UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey: [:],
    ])
    let downloader = createDownloader(config: config)
    let contentType = "application/json"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: [
        "expo-protocol-version": "0",
        "expo-sfv-version": "0",
        "content-type": contentType,
      ]
    )!

    let bodyData = CertificateFixtures.testExpoUpdatesManifestBody.data(using: .utf8)!

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred?.localizedDescription == "Code signature validation failed: No expo-signature header specified")
    #expect(resultUpdateResponse == nil)
  }

  @Test
  func `multipart body signed certificate particular experience`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey: getTestCertificate(.chainRoot),
      UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey: [
        "keyid": "ca-root",
      ],
      UpdatesConfig.EXUpdatesConfigCodeSigningIncludeManifestResponseCertificateChainKey: true
    ])
    let downloader = createDownloader(config: config)

    let boundary = "blah"
    let contentType = "multipart/mixed; boundary=\(boundary)"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: [
        "expo-protocol-version": "0",
        "expo-sfv-version": "0",
        "content-type": contentType
      ]
    )!

    let bodyData = Self.mutlipartData(
      boundary: boundary,
      manifest: CertificateFixtures.testExpoUpdatesManifestBody,
      manifestSignature: CertificateFixtures.testExpoUpdatesManifestBodyValidChainLeafSignature,
      certificateChain: "\(getTestCertificate(.chainLeaf))\(getTestCertificate(.chainIntermediate))",
      directive: CertificateFixtures.testDirectiveNoUpdateAvailable,
      directiveSignature: CertificateFixtures.testDirectiveNoUpdateAvailableValidChainLeafSignature
    )

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred == nil)
    #expect(resultUpdateResponse != nil)
    #expect(resultUpdateResponse?.manifestUpdateResponsePart?.updateManifest.manifest.isVerified() == true)

    #expect(resultUpdateResponse?.directiveUpdateResponsePart != nil)
    #expect(resultUpdateResponse?.directiveUpdateResponsePart?.updateDirective is NoUpdateAvailableUpdateDirective == true)
  }

  @Test
  func `multipart body signed certificate particular experience incorrect experience in manifest`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey: getTestCertificate(.chainRoot),
      UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey: [
        "keyid": "ca-root",
      ],
      UpdatesConfig.EXUpdatesConfigCodeSigningIncludeManifestResponseCertificateChainKey: true
    ])
    let downloader = createDownloader(config: config)

    let boundary = "blah"
    let contentType = "multipart/mixed; boundary=\(boundary)"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: [
        "expo-protocol-version": "0",
        "expo-sfv-version": "0",
        "content-type": contentType
      ]
    )!

    let bodyData = Self.mutlipartData(
      boundary: boundary,
      manifest: CertificateFixtures.testExpoUpdatesManifestBodyIncorrectProjectId,
      manifestSignature: CertificateFixtures.testExpoUpdatesManifestBodyValidChainLeafSignatureIncorrectProjectId,
      certificateChain: "\(getTestCertificate(.chainLeaf))\(getTestCertificate(.chainIntermediate))",
      directive: nil,
      directiveSignature: nil
    )

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred?.localizedDescription == "Code signing certificate project ID or scope key does not match project ID or scope key in response part")
    #expect(resultUpdateResponse == nil)
  }

  @Test
  func `multipart body signed certificate particular experience incorrect experience in directive`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey: getTestCertificate(.chainRoot),
      UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey: [
        "keyid": "ca-root",
      ],
      UpdatesConfig.EXUpdatesConfigCodeSigningIncludeManifestResponseCertificateChainKey: true
    ])
    let downloader = createDownloader(config: config)

    let boundary = "blah"
    let contentType = "multipart/mixed; boundary=\(boundary)"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: [
        "expo-protocol-version": "0",
        "expo-sfv-version": "0",
        "content-type": contentType
      ]
    )!

    let bodyData = Self.mutlipartData(
      boundary: boundary,
      manifest: nil,
      manifestSignature: nil,
      certificateChain: "\(getTestCertificate(.chainLeaf))\(getTestCertificate(.chainIntermediate))",
      directive: CertificateFixtures.testDirectiveNoUpdateAvailableIncorrectProjectId,
      directiveSignature: CertificateFixtures.testDirectiveNoUpdateAvailableValidChainLeafSignatureIncorrectProjectId
    )

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred?.localizedDescription == "Code signing certificate project ID or scope key does not match project ID or scope key in response part")
    #expect(resultUpdateResponse == nil)
  }

  @Test
  func `json body signed unsigned request manifest signature optional`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey: getTestCertificate(.test),
      UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey: [:],
      UpdatesConfig.EXUpdatesConfigCodeSigningAllowUnsignedManifestsKey: true
    ])
    let downloader = createDownloader(config: config)
    let contentType = "application/json"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: [
        "expo-protocol-version": "0",
        "expo-sfv-version": "0",
        "content-type": contentType,
      ]
    )!

    let bodyData = CertificateFixtures.testExpoUpdatesManifestBody.data(using: .utf8)!

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    downloader.parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }

    #expect(errorOccurred == nil)
    #expect(resultUpdateResponse != nil)
  }

  @Test
  func `signed directive with every directive field`() {
    let (updateResponse, error) = parseDirectiveResponse(
      config: Self.configWithCodeSigning(),
      directive: CertificateFixtures.testDirectiveRollBackToEmbedded,
      directiveSignature: CertificateFixtures.testDirectiveRollBackToEmbeddedSignature
    )

    #expect(error == nil)
    #expect(updateResponse?.directiveUpdateResponsePart?.updateDirective is RollBackToEmbeddedUpdateDirective)
  }

  @Test
  func `signed manifest as directive is a code signing failure`() {
    let (updateResponse, error) = parseDirectiveResponse(
      config: Self.configWithCodeSigning(),
      directive: CertificateFixtures.testExpoUpdatesManifestBodyWithDirectiveFields,
      directiveSignature: CertificateFixtures.testExpoUpdatesManifestBodyWithDirectiveFieldsSignature
    )

    #expect(updateResponse == nil)
    #expect(error?.localizedDescription == "Code signature validation failed: The signed directive has unexpected fields: assets, createdAt, id, launchAsset, metadata, runtimeVersion. A signed directive may only have these fields: type, parameters, extra. The response was probably built from a signed update manifest, or the update server sent a malformed directive. Check the directive part of the update server's response.")
  }

  @Test
  func `unsigned directive with other fields`() {
    let config = try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
    ])
    let (updateResponse, error) = parseDirectiveResponse(
      config: config,
      directive: CertificateFixtures.testExpoUpdatesManifestBodyWithDirectiveFields,
      directiveSignature: nil
    )

    #expect(error == nil)
    #expect(updateResponse?.directiveUpdateResponsePart?.updateDirective is RollBackToEmbeddedUpdateDirective)
  }

  @Test
  func `unsigned directive with other fields signature optional`() {
    let (updateResponse, error) = parseDirectiveResponse(
      config: Self.configWithCodeSigning(allowUnsignedManifests: true),
      directive: CertificateFixtures.testExpoUpdatesManifestBodyWithDirectiveFields,
      directiveSignature: nil
    )

    #expect(error == nil)
    #expect(updateResponse?.directiveUpdateResponsePart?.updateDirective is RollBackToEmbeddedUpdateDirective)
  }

  @Test
  func `unexpected fields in signed directive`() throws {
    #expect(try UpdateDirective.unexpectedFieldsInSignedDirective(
      CertificateFixtures.testDirectiveRollBackToEmbedded.data(using: .utf8)!
    ) == [])
    #expect(try UpdateDirective.unexpectedFieldsInSignedDirective(
      CertificateFixtures.testExpoUpdatesManifestBodyWithDirectiveFields.data(using: .utf8)!
    ) == ["assets", "createdAt", "id", "launchAsset", "metadata", "runtimeVersion"])
  }

  private static func configWithCodeSigning(allowUnsignedManifests: Bool = false) -> UpdatesConfig {
    return try! UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://exp.host/@test/test",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey: getTestCertificate(.test),
      UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey: [:],
      UpdatesConfig.EXUpdatesConfigCodeSigningAllowUnsignedManifestsKey: allowUnsignedManifests
    ])
  }

  private func parseDirectiveResponse(
    config: UpdatesConfig,
    directive: String,
    directiveSignature: String?
  ) -> (updateResponse: UpdateResponse?, error: (any Error)?) {
    let boundary = "blah"
    let response = HTTPURLResponse(
      url: URL(string: "https://exp.host/@test/test")!,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: [
        "expo-protocol-version": "1",
        "content-type": "multipart/mixed; boundary=\(boundary)"
      ]
    )!

    let bodyData = Self.mutlipartData(
      boundary: boundary,
      manifest: nil,
      manifestSignature: nil,
      certificateChain: nil,
      directive: directive,
      directiveSignature: directiveSignature
    )

    var resultUpdateResponse: UpdateResponse? = nil
    var errorOccurred: (any Error)? = nil
    createDownloader(config: config).parseManifestResponse(response, withData: bodyData, database: database) { updateResponse in
      resultUpdateResponse = updateResponse
    } errorBlock: { error in
      errorOccurred = error
    }
    return (resultUpdateResponse, errorOccurred)
  }

  private static func mutlipartData(
    boundary: String,
    manifest: String?,
    manifestSignature: String?,
    certificateChain: String?,
    directive: String?,
    directiveSignature: String?,
    extraneous: String? = nil
  ) -> Data {
    var body = Data()

    func appendPart(name: String, contentType: String, bodyString: String, signature: String? = nil) {
      body.appendStringData("--\(boundary)\r\n")
      body.appendStringData("Content-Type: application/\(contentType)\r\n")
      if let signature = signature {
        body.appendStringData("expo-signature: \(signature)\r\n")
      }
      body.appendStringData("Content-Disposition: inline; name=\"\(name)\"\r\n\r\n")
      body.appendStringData(bodyString)
      body.appendStringData("\r\n")
    }

    if let manifest = manifest {
      appendPart(name: "manifest", contentType: "json", bodyString: manifest, signature: manifestSignature)
    }
    if let certificateChain = certificateChain {
      appendPart(name: "certificate_chain", contentType: "x-pem-file", bodyString: certificateChain)
    }
    if let directive = directive {
      appendPart(name: "directive", contentType: "json", bodyString: directive, signature: directiveSignature)
    }
    if let extraneous = extraneous {
      appendPart(name: "extraneous", contentType: "text", bodyString: extraneous)
    }
    body.appendStringData("--\(boundary)--\r\n")
    return body
  }
}
