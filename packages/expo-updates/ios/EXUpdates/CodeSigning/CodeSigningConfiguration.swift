// Copyright 2015-present 650 Industries. All rights reserved.

// swiftlint:disable identifier_name

import Foundation
import CommonCrypto
import ExpoStructuredHeaders

internal struct CodeSigningMetadataFields {
  static let KeyIdFieldKey = "keyid"
  static let AlgorithmFieldKey = "alg"
}

internal enum ValidationResult {
  case valid
  case invalid
  case skipped
}

internal final class SignatureValidationResult {
  private(set) internal var validationResult: ValidationResult
  private(set) internal var expoProjectInformation: ExpoProjectInformation?

  required init(validationResult: ValidationResult, expoProjectInformation: ExpoProjectInformation?) {
    self.validationResult = validationResult
    self.expoProjectInformation = expoProjectInformation
  }
}

@objc(EXUpdatesCodeSigningConfiguration)
public final class CodeSigningConfiguration: NSObject {
  private var embeddedCertificateString: String
  private var keyIdFromMetadata: String
  private var algorithmFromMetadata: CodeSigningAlgorithm
  private var includeManifestResponseCertificateChain: Bool
  private var allowUnsignedManifests: Bool
  private let acceptSignatureHeader: String

  internal required init(
    embeddedCertificateString: String,
    metadata: [String: String],
    includeManifestResponseCertificateChain: Bool,
    allowUnsignedManifests: Bool
  ) throws {
    self.embeddedCertificateString = embeddedCertificateString
    let keyId = metadata[CodeSigningMetadataFields.KeyIdFieldKey] ?? SignatureHeaderInfo.DefaultKeyId
    let algorithm = try CodeSigningAlgorithm.parseFromString(metadata[CodeSigningMetadataFields.AlgorithmFieldKey])
    // Both options exist for Expo Go and development certificates, which are RSA. A certificate chain
    // served with the manifest is verified with RSA whatever the metadata says, and a configuration
    // that allows unsigned manifests accepts an update without a signature. With ML-DSA-87, either
    // would let an update through without a valid ML-DSA-87 signature.
    if algorithm == .ML_DSA_87 {
      var developmentOptions: [String] = []
      if includeManifestResponseCertificateChain {
        developmentOptions.append(UpdatesConfig.EXUpdatesConfigCodeSigningIncludeManifestResponseCertificateChainKey)
      }
      if allowUnsignedManifests {
        developmentOptions.append(UpdatesConfig.EXUpdatesConfigCodeSigningAllowUnsignedManifestsKey)
      }
      if !developmentOptions.isEmpty {
        throw CodeSigningError.MLDSA87DevelopmentOptionsError(options: developmentOptions)
      }
    }
    self.keyIdFromMetadata = keyId
    self.algorithmFromMetadata = algorithm
    self.includeManifestResponseCertificateChain = includeManifestResponseCertificateChain
    self.allowUnsignedManifests = allowUnsignedManifests
    let header: StructuredDictionary = [
      "sig": true,
      "keyid": .string(keyId),
      "alg": .string(algorithm.rawValue)
    ]
    do {
      self.acceptSignatureHeader = try StructuredHeaders.serialize(header)
    } catch {
      throw CodeSigningError.AcceptSignatureHeaderSerializationError(cause: error)
    }
  }

  internal func createAcceptSignatureHeader() -> String {
    return acceptSignatureHeader
  }

  /**
   * Whether an update is accepted only with a valid ML-DSA-87 signature.
   *
   * That is the case whenever the metadata names ML-DSA-87. The initializer rejects the options
   * that would accept an update in another way.
   */
  internal var requiresMLDSA87Signature: Bool {
    return algorithmFromMetadata == .ML_DSA_87
  }

  internal func validateSignature(
    logger: UpdatesLogger,
    signature: String?,
    signedData: Data,
    manifestResponseCertificateChain: String?
  ) throws -> SignatureValidationResult {
    guard let signature = signature else {
      if !self.allowUnsignedManifests {
        throw CodeSigningError.SignatureHeaderMissing
      }
    // no-op
    return SignatureValidationResult(validationResult: ValidationResult.skipped, expoProjectInformation: nil)
    }

    return try validateSignatureInternal(
      logger: logger,
      signatureHeaderInfo: try SignatureHeaderInfo.parseSignatureHeader(signatureHeader: signature),
      signedData: signedData,
      manifestResponseCertificateChain: manifestResponseCertificateChain
    )
  }

  private func validateSignatureInternal(
    logger: UpdatesLogger,
    signatureHeaderInfo: SignatureHeaderInfo,
    signedData: Data,
    manifestResponseCertificateChain: String?
  ) throws -> SignatureValidationResult {
    let certificateChain: CertificateChain
    if self.includeManifestResponseCertificateChain {
      certificateChain = try CertificateChain(
        certificateStrings: CodeSigningConfiguration.separateCertificateChain(
          certificateChainInManifestResponse: manifestResponseCertificateChain ?? ""
        ) + [self.embeddedCertificateString]
      )
    } else {
      // check that the key used to sign the response is the same as the key in the code signing certificate
      if signatureHeaderInfo.keyId != self.keyIdFromMetadata {
        throw CodeSigningError.KeyIdMismatchError
      }

      if signatureHeaderInfo.algorithm != self.algorithmFromMetadata {
        // An app configured with ML-DSA-87 only accepts a signature that is declared as ML-DSA-87.
        // A header without alg is read as RSA, so it is rejected here too.
        if self.algorithmFromMetadata == .ML_DSA_87 {
          throw CodeSigningError.SignatureAlgorithmMismatchError(
            expectedAlgorithm: self.algorithmFromMetadata.rawValue,
            receivedAlgorithm: signatureHeaderInfo.hasAlgorithm ? signatureHeaderInfo.algorithm.rawValue : nil
          )
        }

        // note that for RSA a mismatched algorithm doesn't fail early. it still tries to verify the signature
        // with the algorithm specified in the configuration
        logger.warn(.systemCodeSigningAlgorithmMismatch, values: ["alg": "\(signatureHeaderInfo.algorithm)"])
      }

      // With only the embedded certificate, the metadata describes the signing key, so its algorithm
      // decides how the signature is verified.
      if self.algorithmFromMetadata == .ML_DSA_87 {
        return try validateMLDSA87Signature(signatureHeaderInfo: signatureHeaderInfo, signedData: signedData)
      }

      if MLDSA87CodeSigningCertificate.isMLDSA87Certificate(certificateString: embeddedCertificateString) {
        throw CodeSigningError.CertificateAlgorithmMismatchError(
          algorithm: self.algorithmFromMetadata.rawValue,
          certificateKeyDescription: "an ML-DSA-87 key"
        )
      }

      certificateChain = try CertificateChain(certificateStrings: [embeddedCertificateString])
    }

    // Certificate chains support only SHA256withRSA. This technically should be `metadata.algorithm` but
    // it breaks down when metadata is for a different key than the signing key (the case where intermediate
    // certs are served alongside the manifest and the metadata is for the root embedded cert).
    // If chains need more methods, we will need to be sure that we think about how to
    // specify what algorithm should be used in the chain case. One approach may be that in the case of
    // chains served alongside the manifest we fork the behavior to trust the `info.algorithm` while keeping
    // `metadata.algorithm` for the embedded case.
    let (secCertificate, _) = try certificateChain.codeSigningCertificate()

    guard let publicKey = secCertificate.publicKey else {
      throw CodeSigningError.CertificateMissingPublicKeyError
    }

    guard let signatureData = Data(base64Encoded: signatureHeaderInfo.signature) else {
      throw CodeSigningError.SignatureEncodingError
    }

    let isValid = try self.verifyRSASHA256SignedData(signedData: signedData, signatureData: signatureData, publicKey: publicKey)
    return SignatureValidationResult(
      validationResult: isValid ? ValidationResult.valid : ValidationResult.invalid,
      expoProjectInformation: try certificateChain.codeSigningCertificate().1.expoProjectInformation()
    )
  }

  /**
   * Validates a signature made with the key of an embedded, self-signed ML-DSA-87 certificate.
   */
  private func validateMLDSA87Signature(
    signatureHeaderInfo: SignatureHeaderInfo,
    signedData: Data
  ) throws -> SignatureValidationResult {
    let certificate = try MLDSA87CodeSigningCertificate(certificateString: embeddedCertificateString)

    guard let signatureData = Data(base64Encoded: signatureHeaderInfo.signature) else {
      throw CodeSigningError.SignatureEncodingError
    }

    let isValid = try certificate.isValidSignature(signatureData, for: signedData)
    return SignatureValidationResult(
      validationResult: isValid ? ValidationResult.valid : ValidationResult.invalid,
      expoProjectInformation: try certificate.x509Certificate.expoProjectInformation()
    )
  }

  private func verifyRSASHA256SignedData(signedData: Data, signatureData: Data, publicKey: SecKey) throws -> Bool {
    let hashBytes = signedData.sha256()
    var error: Unmanaged<CFError>?
    if SecKeyVerifySignature(publicKey, .rsaSignatureDigestPKCS1v15SHA256, hashBytes as CFData, signatureData as CFData, &error) {
      return true
    }
    if let error = error, (error.takeRetainedValue() as Error as NSError).code != errSecVerifyFailed {
      throw CodeSigningError.SecurityFrameworkSecKeyVerificationError(cause: error.takeRetainedValue())
    }
    return false
  }

  internal static func separateCertificateChain(certificateChainInManifestResponse: String) -> [String] {
    let startDelimiter = "-----BEGIN CERTIFICATE-----"
    let endDelimiter = "-----END CERTIFICATE-----"
    var certificateStringList = [] as [String]

    var currStartIndex = certificateChainInManifestResponse.startIndex
    while true {
      let startIndex = certificateChainInManifestResponse.firstIndex(of: startDelimiter, startingAt: currStartIndex)
      let endIndex = certificateChainInManifestResponse.firstIndex(of: endDelimiter, startingAt: currStartIndex)

      if let startIndex = startIndex, let endIndex = endIndex {
        let newEndIndex = certificateChainInManifestResponse.index(endIndex, offsetBy: endDelimiter.count)
        certificateStringList.append(String(certificateChainInManifestResponse[startIndex..<newEndIndex]))
        currStartIndex = newEndIndex
      } else {
        break
      }
    }

    return certificateStringList
  }
}

private extension SecCertificate {
  var publicKey: SecKey? {
    SecCertificateCopyKey(self)
  }
}

internal extension OSStatus {
  var isSuccess: Bool {
    self == errSecSuccess
  }
}

private extension Data {
  func sha256() -> Data {
    var digest = Data(count: Int(CC_SHA256_DIGEST_LENGTH))
    withUnsafeBytes { bytes in
      digest.withUnsafeMutableBytes { mutableBytes in
        _ = CC_SHA256(bytes.baseAddress, CC_LONG(count), mutableBytes.bindMemory(to: UInt8.self).baseAddress)
      }
    }
    return digest
  }
}

private extension String {
  func firstIndex(of: String, startingAt: String.Index) -> String.Index? {
    return self[startingAt...].range(of: of)?.lowerBound
  }
}

// swiftlint:enable identifier_name
