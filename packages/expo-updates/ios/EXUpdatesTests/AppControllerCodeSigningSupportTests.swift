//  Copyright (c) 2026 650 Industries, Inc. All rights reserved.

import Foundation
import Testing

@testable import EXUpdates

@Suite("AppController code signing support")
struct AppControllerCodeSigningSupportTests {
  private static func config(
    certificate: TestCertificate,
    algorithm: String,
    includeManifestResponseCertificateChain: Bool = false,
    allowUnsignedManifests: Bool = false
  ) throws -> UpdatesConfig {
    return try UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://example.com",
      UpdatesConfig.EXUpdatesConfigScopeKeyKey: "dummyScope",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigHasEmbeddedUpdateKey: false,
      UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey: getTestCertificate(certificate),
      UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey: ["keyid": "test", "alg": algorithm],
      UpdatesConfig.EXUpdatesConfigCodeSigningIncludeManifestResponseCertificateChainKey: includeManifestResponseCertificateChain,
      UpdatesConfig.EXUpdatesConfigCodeSigningAllowUnsignedManifestsKey: allowUnsignedManifests
    ])
  }

  private static func disabledAppController(
    for config: UpdatesConfig,
    isMLDSA87Supported: Bool
  ) -> DisabledAppController? {
    return AppController.disabledAppController(
      forUnsupportedCodeSigningIn: config,
      isMLDSA87Supported: isMLDSA87Supported,
      logger: UpdatesLogger()
    )
  }

  @Test
  func `keeps updates enabled for ML-DSA-87 code signing on an operating system that can verify it`() throws {
    let config = try Self.config(certificate: .mldsa87Test, algorithm: "ml-dsa-87")
    #expect(Self.disabledAppController(for: config, isMLDSA87Supported: true) == nil)
  }

  @Test
  func `disables updates for ML-DSA-87 code signing on an operating system that cannot verify it`() throws {
    let config = try Self.config(certificate: .mldsa87Test, algorithm: "ml-dsa-87")
    let controller = try #require(Self.disabledAppController(for: config, isMLDSA87Supported: false))

    #expect(!controller.isEnabled)
    let constants = controller.getConstantsForModule()
    #expect(!constants.isEnabled)
    #expect(constants.emergencyLaunchException == nil)
    let constantsMap = constants.toModuleConstantsMap()
    #expect(constantsMap["isEnabled"] as? Bool == false)
    #expect(constantsMap["isEmergencyLaunch"] as? Bool == false)
  }

  @Test
  func `keeps updates enabled for RSA code signing on an operating system that cannot verify ML-DSA-87`() throws {
    let config = try Self.config(certificate: .test, algorithm: "rsa-v1_5-sha256")
    #expect(Self.disabledAppController(for: config, isMLDSA87Supported: false) == nil)
  }

  @Test
  func `keeps updates enabled without code signing`() throws {
    let config = try UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://example.com",
      UpdatesConfig.EXUpdatesConfigScopeKeyKey: "dummyScope",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigHasEmbeddedUpdateKey: false
    ])
    #expect(Self.disabledAppController(for: config, isMLDSA87Supported: false) == nil)
  }

  // A certificate chain served with the manifest is verified with RSA, and unsigned manifests need
  // no verification, so neither configuration depends on ML-DSA-87.
  @Test
  func `keeps updates enabled when an update can be accepted without an ML-DSA-87 signature`() throws {
    let chainConfig = try Self.config(
      certificate: .chainRoot,
      algorithm: "ml-dsa-87",
      includeManifestResponseCertificateChain: true
    )
    #expect(Self.disabledAppController(for: chainConfig, isMLDSA87Supported: false) == nil)

    let unsignedConfig = try Self.config(certificate: .mldsa87Test, algorithm: "ml-dsa-87", allowUnsignedManifests: true)
    #expect(Self.disabledAppController(for: unsignedConfig, isMLDSA87Supported: false) == nil)
  }

  // Runs against the operating system's own availability, so on a simulator below version 26 this
  // covers the real check, and loading the configuration there shows that it cannot crash.
  @Test
  func `follows the operating system version when the support flag is not passed`() throws {
    let config = try Self.config(certificate: .mldsa87Test, algorithm: "ml-dsa-87")
    let controller = AppController.disabledAppController(forUnsupportedCodeSigningIn: config, logger: UpdatesLogger())

    if #available(iOS 26.0, tvOS 26.0, macOS 26.0, *) {
      #expect(MLDSA87CodeSigningCertificate.isSupported)
      #expect(controller == nil)
    } else {
      #expect(!MLDSA87CodeSigningCertificate.isSupported)
      #expect(controller != nil)
      #expect(controller?.isEnabled == false)
    }
  }

  @Test
  func `explains why updates are disabled and what to do`() {
    #expect(AppController.unsupportedCodeSigningAlgorithmLogReason == "codeSigningAlgorithmUnsupported")
    #expect(
      AppController.unsupportedCodeSigningAlgorithmLogCause ==
        "Code signing is configured with the algorithm \"ml-dsa-87\", which this version of the operating system cannot verify. " +
        "ML-DSA-87 needs iOS 26, tvOS 26 or macOS 26 or later, so this device does not request updates. " +
        "Update the operating system, or sign updates with \"rsa-v1_5-sha256\" for apps that support earlier versions."
    )
  }
}
