//  Copyright (c) 2026 650 Industries, Inc. All rights reserved.

import Foundation
import Testing

@testable import EXUpdates

@Suite("AppController code signing support")
struct AppControllerCodeSigningSupportTests {
  private static func configDictionary(
    certificate: TestCertificate,
    algorithm: String,
    includeManifestResponseCertificateChain: Bool = false,
    allowUnsignedManifests: Bool = false
  ) -> [String: Any] {
    return [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://example.com",
      UpdatesConfig.EXUpdatesConfigScopeKeyKey: "dummyScope",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigHasEmbeddedUpdateKey: false,
      UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey: getTestCertificate(certificate),
      UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey: ["keyid": "test", "alg": algorithm],
      UpdatesConfig.EXUpdatesConfigCodeSigningIncludeManifestResponseCertificateChainKey: includeManifestResponseCertificateChain,
      UpdatesConfig.EXUpdatesConfigCodeSigningAllowUnsignedManifestsKey: allowUnsignedManifests
    ]
  }

  private static func config(certificate: TestCertificate, algorithm: String) throws -> UpdatesConfig {
    return try UpdatesConfig.config(fromDictionary: configDictionary(certificate: certificate, algorithm: algorithm))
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
  func `rejects incomplete or malformed signing settings without raising an exception`() {
    let certificate = UpdatesConfig.EXUpdatesConfigCodeSigningCertificateKey
    let metadata = UpdatesConfig.EXUpdatesConfigCodeSigningMetadataKey
    let invalid: [(String, Any?)] = [
      (certificate, nil), (certificate, "  "), (certificate, 1),
      (metadata, nil), (metadata, ["alg": 42]),
      (UpdatesConfig.EXUpdatesConfigCodeSigningAllowUnsignedManifestsKey, "true"),
      (UpdatesConfig.EXUpdatesConfigCodeSigningIncludeManifestResponseCertificateChainKey, "true")
    ]
    for (key, value) in invalid {
      var dictionary = Self.configDictionary(certificate: .mldsa87Test, algorithm: "ml-dsa-87")
      dictionary[key] = value
      let result = UpdatesConfig.getUpdatesConfigurationValidationResult(fromDictionary: dictionary, configOverride: nil)
      #expect(result.logReason == "codeSigningConfigurationInvalid")
      #expect(throws: CodeSigningError.self) {
        _ = try UpdatesConfig.config(fromDictionary: dictionary)
      }
    }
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
  // no verification. Both are for RSA development certificates. With ML-DSA-87 they would accept an
  // update without an ML-DSA-87 signature, so the configuration is invalid and updates are disabled.
  @Test
  func `rejects ML-DSA-87 code signing with an option for RSA development certificates`() {
    let chainOption = UpdatesConfig.EXUpdatesConfigCodeSigningIncludeManifestResponseCertificateChainKey
    let unsignedOption = UpdatesConfig.EXUpdatesConfigCodeSigningAllowUnsignedManifestsKey
    let cases: [(certificate: TestCertificate, includeChain: Bool, allowUnsigned: Bool, options: [String])] = [
      (.chainRoot, true, false, [chainOption]),
      (.mldsa87Test, false, true, [unsignedOption]),
      (.mldsa87Test, true, true, [chainOption, unsignedOption])
    ]
    for (certificate, includeChain, allowUnsigned, options) in cases {
      let dictionary = Self.configDictionary(
        certificate: certificate,
        algorithm: "ml-dsa-87",
        includeManifestResponseCertificateChain: includeChain,
        allowUnsignedManifests: allowUnsigned
      )
      let expectedCause = CodeSigningError.MLDSA87DevelopmentOptionsError(options: options).localizedDescription

      // The validation result is what makes a release build start with updates disabled and log the cause.
      let result = UpdatesConfig.getUpdatesConfigurationValidationResult(fromDictionary: dictionary, configOverride: nil)
      #expect(result == .InvalidCodeSigningConfiguration(cause: expectedCause))
      #expect(result.logReason == "codeSigningConfigurationInvalid")

      #expect {
        try UpdatesConfig.config(fromDictionary: dictionary)
      } throws: { error in
        guard case CodeSigningError.MLDSA87DevelopmentOptionsError = error else {
          return false
        }
        return error.localizedDescription == expectedCause
      }
    }

    // The same options stay valid with RSA, which is how Expo Go configures code signing.
    let rsaDictionary = Self.configDictionary(
      certificate: .chainRoot,
      algorithm: "rsa-v1_5-sha256",
      includeManifestResponseCertificateChain: true,
      allowUnsignedManifests: true
    )
    #expect(UpdatesConfig.getUpdatesConfigurationValidationResult(fromDictionary: rsaDictionary, configOverride: nil) == .Valid)
  }

  @Test
  func `explains why ML-DSA-87 cannot be combined with an option for RSA development certificates`() {
    #expect(
      CodeSigningError.MLDSA87DevelopmentOptionsError(
        options: [UpdatesConfig.EXUpdatesConfigCodeSigningAllowUnsignedManifestsKey]
      ).localizedDescription ==
        "Code signing is configured with the algorithm \"ml-dsa-87\" and with EXUpdatesConfigCodeSigningAllowUnsignedManifests, " +
        "which cannot be combined: an update could then be accepted without a valid ML-DSA-87 signature. " +
        "These options are only for RSA development certificates, such as those of Expo Go. " +
        "Remove EXUpdatesConfigCodeSigningAllowUnsignedManifests from Expo.plist and from any configuration override, " +
        "or configure code signing with an RSA certificate and \"rsa-v1_5-sha256\". Then rebuild the app."
    )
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
