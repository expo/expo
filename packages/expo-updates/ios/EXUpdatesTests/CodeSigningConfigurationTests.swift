//  Copyright (c) 2020 650 Industries, Inc. All rights reserved.

import Foundation
import Testing

@testable import EXUpdates

@Suite("CodeSigningConfiguration")
@MainActor
struct CodeSigningConfigurationTests {
  @Test
  func `works with separate certificate chain`() {
    let leafCert = getTestCertificate(TestCertificate.chainLeaf)
    let intermediateCert = getTestCertificate(TestCertificate.chainIntermediate)
    let rootCert = getTestCertificate(TestCertificate.chainRoot)

    let testCert = getTestCertificate(TestCertificate.test)

    let chain1 = CodeSigningConfiguration.separateCertificateChain(certificateChainInManifestResponse: leafCert)
    #expect(chain1.count == 1)

    let chain2 = CodeSigningConfiguration.separateCertificateChain(certificateChainInManifestResponse: leafCert + intermediateCert)
    #expect(chain2.count == 2)

    let chain3 = CodeSigningConfiguration.separateCertificateChain(certificateChainInManifestResponse: leafCert + intermediateCert + rootCert)
    #expect(chain3.count == 3)

    let chainWithABunchOfNewlinesAndStuff = CodeSigningConfiguration.separateCertificateChain(
      certificateChainInManifestResponse: testCert + "\n\n\n\n" + testCert
    )
    #expect(chainWithABunchOfNewlinesAndStuff.count == 2)
  }

  // MARK: - createAcceptSignatureHeader

  @Suite("createAcceptSignatureHeader")
  @MainActor
  struct CreateAcceptSignatureHeaderTests {
    @Test
    func `creates signature header default values`() throws {
      let cert = getTestCertificate(TestCertificate.test)
      let configuration = try CodeSigningConfiguration(
        embeddedCertificateString: cert,
        metadata: [:],
        includeManifestResponseCertificateChain: false,
        allowUnsignedManifests: false
      )
      let signatureHeader = configuration.createAcceptSignatureHeader()
      #expect(signatureHeader == "sig, keyid=\"root\", alg=\"rsa-v1_5-sha256\"")
    }

    @Test
    func `creates signature header values from config`() throws {
      let cert = getTestCertificate(TestCertificate.test)
      let configuration = try CodeSigningConfiguration(
        embeddedCertificateString: cert,
        metadata: [
          CodeSigningMetadataFields.AlgorithmFieldKey: CodeSigningAlgorithm.RSA_SHA256.rawValue,
          CodeSigningMetadataFields.KeyIdFieldKey: "test"
        ],
        includeManifestResponseCertificateChain: false,
        allowUnsignedManifests: false
      )
      let signatureHeader = configuration.createAcceptSignatureHeader()
      #expect(signatureHeader == "sig, keyid=\"test\", alg=\"rsa-v1_5-sha256\"")
    }

    @Test
    func `creates signature header for ML-DSA-87`() throws {
      let cert = getTestCertificate(TestCertificate.mldsa87Test)
      let configuration = try CodeSigningConfiguration(
        embeddedCertificateString: cert,
        metadata: [
          CodeSigningMetadataFields.AlgorithmFieldKey: CodeSigningAlgorithm.ML_DSA_87.rawValue,
          CodeSigningMetadataFields.KeyIdFieldKey: "test"
        ],
        includeManifestResponseCertificateChain: false,
        allowUnsignedManifests: false
      )
      let signatureHeader = configuration.createAcceptSignatureHeader()
      #expect(signatureHeader == "sig, keyid=\"test\", alg=\"ml-dsa-87\"")
    }

    @Test
    func `creates signature header escaped values`() throws {
      let cert = getTestCertificate(TestCertificate.test)
      let configuration = try CodeSigningConfiguration(
        embeddedCertificateString: cert,
        metadata: [
          CodeSigningMetadataFields.AlgorithmFieldKey: CodeSigningAlgorithm.RSA_SHA256.rawValue,
          CodeSigningMetadataFields.KeyIdFieldKey: #"test"hello\"#
        ],
        includeManifestResponseCertificateChain: false,
        allowUnsignedManifests: false
      )
      let signatureHeader = configuration.createAcceptSignatureHeader()
      #expect(signatureHeader == #"sig, keyid="test\"hello\\", alg="rsa-v1_5-sha256""#)
    }

    @Test
    func `creates signature header throws invalid arg`() {
      let cert = getTestCertificate(TestCertificate.test)
      #expect {
        try CodeSigningConfiguration(
          embeddedCertificateString: cert,
          metadata: [
            CodeSigningMetadataFields.AlgorithmFieldKey: "fake",
            CodeSigningMetadataFields.KeyIdFieldKey: "test"
          ],
          includeManifestResponseCertificateChain: false,
          allowUnsignedManifests: false)
      } throws: { error in
        guard case CodeSigningError.AlgorithmParseError = error else {
          return false
        }
        return true
      }
    }

    @Test
    func `throws for non-ASCII keyId`() {
      let cert = getTestCertificate(TestCertificate.test)
      #expect {
        _ = try CodeSigningConfiguration(
          embeddedCertificateString: cert,
          metadata: [
            CodeSigningMetadataFields.KeyIdFieldKey: "key-é"
          ],
          includeManifestResponseCertificateChain: false,
          allowUnsignedManifests: false
        )
      } throws: { error in
        guard case CodeSigningError.AcceptSignatureHeaderSerializationError = error else {
          return false
        }
        return true
      }
    }
  }

  // MARK: - validateSignature

  @Suite("validateSignature")
  @MainActor
  struct ValidateSignatureTests {
    @Test
    func `works for valid case`() throws {
      let cert = getTestCertificate(TestCertificate.test)
      let logger = UpdatesLogger()
      let configuration = try CodeSigningConfiguration(
        embeddedCertificateString: cert,
        metadata: [:],
        includeManifestResponseCertificateChain: false,
        allowUnsignedManifests: false
      )
      let signatureValidationResult = try configuration.validateSignature(
        logger: logger,
        signature: CertificateFixtures.testExpoUpdatesManifestBodySignature,
        signedData: CertificateFixtures.testExpoUpdatesManifestBody.data(using: .utf8)!,
        manifestResponseCertificateChain: nil
      )
      #expect(signatureValidationResult.validationResult == ValidationResult.valid)
      #expect(signatureValidationResult.expoProjectInformation == nil)
    }

    @Test
    func `returns false when signature is invalid`() throws {
      let cert = getTestCertificate(TestCertificate.test)
      let logger = UpdatesLogger()
      let configuration = try CodeSigningConfiguration(
        embeddedCertificateString: cert,
        metadata: [:],
        includeManifestResponseCertificateChain: false,
        allowUnsignedManifests: false
      )
      let signatureValidationResult = try configuration.validateSignature(
        logger: logger,
        signature: "sig=\"aGVsbG8=\"",
        signedData: CertificateFixtures.testExpoUpdatesManifestBody.data(using: .utf8)!,
        manifestResponseCertificateChain: nil
      )
      #expect(signatureValidationResult.validationResult == ValidationResult.invalid)
      #expect(signatureValidationResult.expoProjectInformation == nil)
    }

    @Test
    func `throws when key does not match`() throws {
      let logger = UpdatesLogger()
      let cert = getTestCertificate(TestCertificate.test)
      let configuration = try CodeSigningConfiguration(
        embeddedCertificateString: cert,
        metadata: [CodeSigningMetadataFields.KeyIdFieldKey: "test"],
        includeManifestResponseCertificateChain: false,
        allowUnsignedManifests: false
      )
      #expect {
        try configuration.validateSignature(
          logger: logger,
          signature: "sig=\"aGVsbG8=\", keyid=\"other\"",
          signedData: CertificateFixtures.testExpoUpdatesManifestBody.data(using: .utf8)!,
          manifestResponseCertificateChain: nil
        )
      } throws: { error in
        guard case CodeSigningError.KeyIdMismatchError = error else {
          return false
        }
        return true
      }
    }

    @Test
    func `does not use chain in manifest response if flag is false`() throws {
      let logger = UpdatesLogger()
      let testCert = getTestCertificate(TestCertificate.test)
      let leafCert = getTestCertificate(TestCertificate.chainLeaf)
      let intermediateCert = getTestCertificate(TestCertificate.chainIntermediate)
      let configuration = try CodeSigningConfiguration(
        embeddedCertificateString: testCert,
        metadata: [:],
        includeManifestResponseCertificateChain: false,
        allowUnsignedManifests: false
      )
      let signatureValidationResult = try configuration.validateSignature(
        logger: logger,
        signature: CertificateFixtures.testExpoUpdatesManifestBodySignature,
        signedData: CertificateFixtures.testExpoUpdatesManifestBody.data(using: .utf8)!,
        manifestResponseCertificateChain: leafCert + intermediateCert
      )
      #expect(signatureValidationResult.validationResult == ValidationResult.valid)
      #expect(signatureValidationResult.expoProjectInformation == nil)
    }

    @Test
    func `does use chain in manifest response if flag is true`() throws {
      let logger = UpdatesLogger()
      let leafCert = getTestCertificate(TestCertificate.chainLeaf)
      let intermediateCert = getTestCertificate(TestCertificate.chainIntermediate)
      let rootCert = getTestCertificate(TestCertificate.chainRoot)
      let configuration = try CodeSigningConfiguration(
        embeddedCertificateString: rootCert,
        metadata: [CodeSigningMetadataFields.KeyIdFieldKey: "ca-root"],
        includeManifestResponseCertificateChain: true,
        allowUnsignedManifests: false
      )
      let signatureValidationResult = try configuration.validateSignature(
        logger: logger,
        signature: CertificateFixtures.testExpoUpdatesManifestBodyValidChainLeafSignature,
        signedData: CertificateFixtures.testExpoUpdatesManifestBody.data(using: .utf8)!,
        manifestResponseCertificateChain: leafCert + intermediateCert
      )
      #expect(signatureValidationResult.validationResult == ValidationResult.valid)

      let expoProjectInformation = signatureValidationResult.expoProjectInformation
      #expect(expoProjectInformation?.scopeKey == "@test/app")
      #expect(expoProjectInformation?.projectId == "285dc9ca-a25d-4f60-93be-36dc312266d7")
    }

    @Test
    func `AllowsUnsignedManifestIfAllowUnsignedFlagIsTrue`() throws {
      let logger = UpdatesLogger()
      let testCert = getTestCertificate(TestCertificate.test)
      let configuration = try CodeSigningConfiguration(
        embeddedCertificateString: testCert,
        metadata: [CodeSigningMetadataFields.KeyIdFieldKey: "test"],
        includeManifestResponseCertificateChain: true,
        allowUnsignedManifests: true
      )
      let signatureValidationResult = try configuration.validateSignature(
        logger: logger,
        signature: nil,
        signedData: CertificateFixtures.testExpoUpdatesManifestBody.data(using: .utf8)!,
        manifestResponseCertificateChain: nil
      )
      #expect(signatureValidationResult.validationResult == ValidationResult.skipped)
      #expect(signatureValidationResult.expoProjectInformation == nil)
    }

    @Test
    func `ChecksSignedManifestIfAllowUnsignedFlagIsTrueButSignatureIsProvided`() throws {
      let logger = UpdatesLogger()
      let testCert = getTestCertificate(TestCertificate.test)
      let configuration = try CodeSigningConfiguration(
        embeddedCertificateString: testCert,
        metadata: [CodeSigningMetadataFields.KeyIdFieldKey: "test"],
        includeManifestResponseCertificateChain: true,
        allowUnsignedManifests: true
      )
      let signatureValidationResult = try configuration.validateSignature(
        logger: logger,
        signature: "sig=\"aGVsbG8=\"",
        signedData: CertificateFixtures.testExpoUpdatesManifestBody.data(using: .utf8)!,
        manifestResponseCertificateChain: nil
      )
      #expect(signatureValidationResult.validationResult == ValidationResult.invalid)
      #expect(signatureValidationResult.expoProjectInformation == nil)
    }
  }

  // MARK: - validateSignature with ML-DSA-87

  @Suite("validateSignature with ML-DSA-87")
  @MainActor
  struct ValidateMLDSA87SignatureTests {
    private static let manifestBody = Data(CertificateFixtures.testExpoUpdatesManifestBody.utf8)
    // The RSA signature of the manifest body, with the key id that these tests configure.
    private static let rsaSignature = CertificateFixtures.testExpoUpdatesManifestBodySignature + ", keyid=\"test\""

    private static func createConfiguration(
      certificate: TestCertificate,
      algorithm: CodeSigningAlgorithm = .ML_DSA_87
    ) throws -> CodeSigningConfiguration {
      return try CodeSigningConfiguration(
        embeddedCertificateString: getTestCertificate(certificate),
        metadata: [
          CodeSigningMetadataFields.AlgorithmFieldKey: algorithm.rawValue,
          CodeSigningMetadataFields.KeyIdFieldKey: "test"
        ],
        includeManifestResponseCertificateChain: false,
        allowUnsignedManifests: false
      )
    }

    private static func validate(
      certificate: TestCertificate,
      algorithm: CodeSigningAlgorithm = .ML_DSA_87,
      signature: String,
      signedData: Data = manifestBody
    ) throws -> SignatureValidationResult {
      return try createConfiguration(certificate: certificate, algorithm: algorithm).validateSignature(
        logger: UpdatesLogger(),
        signature: signature,
        signedData: signedData,
        manifestResponseCertificateChain: nil
      )
    }

    @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
    func `works for a certificate and signature from the code signing library`() throws {
      let result = try Self.validate(
        certificate: .mldsa87Test,
        signature: CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature
      )
      #expect(result.validationResult == ValidationResult.valid)
      #expect(result.expoProjectInformation == nil)
    }

    @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
    func `works for a certificate and signature from OpenSSL`() throws {
      let result = try Self.validate(
        certificate: .mldsa87OpenSSL,
        signature: CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87OpenSSLSignature
      )
      #expect(result.validationResult == ValidationResult.valid)
      #expect(result.expoProjectInformation == nil)
    }

    @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
    func `returns the Expo project information of the certificate`() throws {
      let result = try Self.validate(
        certificate: .mldsa87ExpoProjectInformation,
        signature: CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87OpenSSLSignature
      )
      #expect(result.validationResult == ValidationResult.valid)
      #expect(
        result.expoProjectInformation == ExpoProjectInformation(
          projectId: "285dc9ca-a25d-4f60-93be-36dc312266d7",
          scopeKey: "@test/app"
        )
      )
    }

    @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
    func `returns invalid when the signed data is changed`() throws {
      var changedBody = Self.manifestBody
      changedBody[changedBody.count - 2] ^= 0x01
      let result = try Self.validate(
        certificate: .mldsa87Test,
        signature: CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature,
        signedData: changedBody
      )
      #expect(result.validationResult == ValidationResult.invalid)
    }

    @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
    func `returns invalid when the signature was made with another key`() throws {
      let result = try Self.validate(
        certificate: .mldsa87OpenSSL,
        signature: CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature
      )
      #expect(result.validationResult == ValidationResult.invalid)
    }

    @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
    func `returns invalid when the signature is not an ML-DSA-87 signature`() throws {
      let rsaResult = try Self.validate(certificate: .mldsa87Test, signature: Self.rsaSignature)
      #expect(rsaResult.validationResult == ValidationResult.invalid)

      let shortResult = try Self.validate(certificate: .mldsa87Test, signature: "sig=\"aGVsbG8=\", keyid=\"test\"")
      #expect(shortResult.validationResult == ValidationResult.invalid)
    }

    @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
    func `verifies with the configured algorithm when the signature header names another`() throws {
      // Without `alg`, the header is read as rsa-v1_5-sha256. That logs a warning and does not change the verification.
      let signatureWithoutAlgorithm = CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature
        .replacingOccurrences(of: ", alg=\"ml-dsa-87\"", with: "")
      #expect(signatureWithoutAlgorithm != CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature)
      let result = try Self.validate(certificate: .mldsa87Test, signature: signatureWithoutAlgorithm)
      #expect(result.validationResult == ValidationResult.valid)
    }

    @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
    func `throws when the key id does not match`() {
      #expect {
        try Self.validate(certificate: .mldsa87Test, signature: "sig=\"aGVsbG8=\", keyid=\"other\", alg=\"ml-dsa-87\"")
      } throws: { error in
        guard case CodeSigningError.KeyIdMismatchError = error else {
          return false
        }
        return true
      }
    }

    @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
    func `throws when the certificate is not valid`() {
      #expect {
        try Self.validate(
          certificate: .mldsa87ValidityExpired,
          signature: CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature
        )
      } throws: { error in
        guard case CodeSigningError.CertificateValidityError = error else {
          return false
        }
        return true
      }
    }

    @Test
    func `throws when the algorithm is ML-DSA-87 and the certificate has an RSA key`() {
      #expect {
        try Self.validate(certificate: .test, signature: Self.rsaSignature)
      } throws: { error in
        guard case let CodeSigningError.CertificateAlgorithmMismatchError(algorithm, certificateKeyDescription) = error else {
          return false
        }
        return algorithm == "ml-dsa-87" && certificateKeyDescription == "an RSA key"
      }
    }

    @Test
    func `throws when the algorithm is RSA and the certificate has an ML-DSA-87 key`() {
      #expect {
        try Self.validate(
          certificate: .mldsa87Test,
          algorithm: .RSA_SHA256,
          signature: CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature
        )
      } throws: { error in
        guard case let CodeSigningError.CertificateAlgorithmMismatchError(algorithm, certificateKeyDescription) = error else {
          return false
        }
        return algorithm == "rsa-v1_5-sha256" && certificateKeyDescription == "an ML-DSA-87 key"
      }
    }

    @Test(.enabled(if: !MLDSA87CodeSigningCertificate.isSupported))
    func `throws when the operating system cannot verify ML-DSA-87`() {
      #expect {
        try Self.validate(
          certificate: .mldsa87Test,
          signature: CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature
        )
      } throws: { error in
        guard case CodeSigningError.MLDSA87NotSupportedError = error else {
          return false
        }
        return true
      }
    }
  }
}
