// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation

// swiftlint:disable identifier_name

public enum CodeSigningError: Error, Sendable, LocalizedError {
  public enum CertificateChainErrorReason: Sendable {
    case couldNotCreateSecTrust(osStatus: OSStatus)
    case couldNotSetAnchorOnSecTrust(osStatus: OSStatus)
    case couldNotSetAnchorOnlySettingOnSecTrust(osStatus: OSStatus)
    case couldNotDisableNetworkFetchOnSecTrust(osStatus: OSStatus)
    case secTrustEvaluationError(cause: Error?)

    var localizedDescription: String {
      switch self {
      case let .couldNotCreateSecTrust(osStatus):
        return "Could not create sec trust with certificates (OSStatus: \(osStatus))"
      case let .couldNotSetAnchorOnSecTrust(osStatus):
        return "Could not set anchor certificates on sec trust (OSStatus: \(osStatus))"
      case let .couldNotSetAnchorOnlySettingOnSecTrust(osStatus):
        return "Could not set anchor certificates only setting on sec trust (OSStatus: \(osStatus))"
      case let .couldNotDisableNetworkFetchOnSecTrust(osStatus):
        return "Could not disable network fetch on sec trust (OSStatus: \(osStatus))"
      case let .secTrustEvaluationError(cause):
        return "Sec trust evaluation error: \(cause?.localizedDescription ?? "Unknown evaluation error")"
      }
    }
  }

  case InvalidConfigurationField(String)
  case CertificateEncodingError
  case CertificateDERDecodeError
  case CertificateValidityError
  case CertificateMissingPublicKeyError
  case CertificateDigitalSignatureNotPresentError
  case CertificateMissingCodeSigningError
  case CertificateRootNotCA
  case CertificateProjectInformationChainError
  case KeyIdMismatchError
  case SecurityFrameworkSecKeyVerificationError(cause: Error)
  case CertificateEmptyError
  case CertificateChainError(reason: CertificateChainErrorReason)
  case CertificateRootNotSelfSigned
  case SignatureHeaderMissing
  case SignatureHeaderStructuredFieldParseError
  case SignatureHeaderSigMissing
  case SignatureHeaderSignatureEncodingError
  case SignatureEncodingError
  case AlgorithmParseError
  case InvalidExpoProjectInformationExtensionValue
  case AcceptSignatureHeaderSerializationError(cause: Error)
  case CertificateAlgorithmMismatchError(algorithm: String, certificateKeyDescription: String)
  case CertificateSelfSignatureInvalidError
  case MLDSA87CertificateFormatError(reason: String)
  case MLDSA87NotSupportedError
  case MLDSA87DevelopmentOptionsError(options: [String])
  case SignatureAlgorithmMismatchError(expectedAlgorithm: String, receivedAlgorithm: String?)
  case SignedDirectiveUnexpectedFieldsError(fields: [String])

  public var errorDescription: String? {
    switch self {
    case let .InvalidConfigurationField(key):
      return "Missing or invalid \(key). Check the certificate, metadata and signing options in Expo.plist and rebuild the app."
    case .CertificateEncodingError:
      return "Code signing certificate could not be encoded in a lossless manner using utf8 encoding"
    case .CertificateDERDecodeError:
      return "Code signing certificate data not in DER format"
    case .CertificateMissingPublicKeyError:
      return "Code signing certificate missing public key"
    case .CertificateValidityError:
      return "Certificate not valid"
    case .CertificateDigitalSignatureNotPresentError:
      return "Certificate digital signature not present"
    case .CertificateMissingCodeSigningError:
      return "Certificate missing code signing extended key usage"
    case .CertificateRootNotCA:
      return "Root certificate subject must be a Certificate Authority"
    case .CertificateProjectInformationChainError:
      return "Expo project information must be a subset or equal of that of parent certificates"
    case .KeyIdMismatchError:
      return "Key with keyid from signature not found in client configuration"
    case let .SecurityFrameworkSecKeyVerificationError(cause):
      return "Signature verification failed due to security framework sec key verification error: \(cause.localizedDescription)"
    case .CertificateEmptyError:
      return "No code signing certificates provided"
    case let .CertificateChainError(reason):
      return "Certificate chain error: \(reason.localizedDescription)"
    case .CertificateRootNotSelfSigned:
      return "Root certificate not self-signed"
    case .SignatureHeaderMissing:
      return "No expo-signature header specified"
    case .SignatureHeaderStructuredFieldParseError:
      return "expo-signature structured header parsing failed"
    case .SignatureHeaderSigMissing:
      return "Structured field sig not found in expo-signature header"
    case .SignatureHeaderSignatureEncodingError:
      return "Signature in header has invalid encoding"
    case .SignatureEncodingError:
      return "Invalid signature encoding"
    case .AlgorithmParseError:
      return "Invalid algorithm"
    case .InvalidExpoProjectInformationExtensionValue:
      return "Invalid Expo project information extension value"
    case let .AcceptSignatureHeaderSerializationError(cause):
      return "Failed to serialize expo-accept-signature header: \(cause.localizedDescription)"
    case let .CertificateAlgorithmMismatchError(algorithm, certificateKeyDescription):
      return "Code signing is configured with the algorithm \"\(algorithm)\", but the embedded code signing certificate contains " +
        "\(certificateKeyDescription), so updates cannot be verified. In the app config, set updates.codeSigningMetadata.alg to the " +
        "algorithm of the certificate, or set updates.codeSigningCertificate to a certificate for \"\(algorithm)\". Then rebuild the app."
    case .CertificateSelfSignatureInvalidError:
      return "The signature of the embedded code signing certificate is not valid. The certificate is likely corrupted or was " +
        "edited after it was generated. Generate a new certificate and rebuild the app."
    case let .MLDSA87CertificateFormatError(reason):
      return "The embedded ML-DSA-87 code signing certificate cannot be used: \(reason). The certificate must be a self-signed " +
        "X.509 certificate in the format of RFC 9881. Generate a new one with `npx expo-updates codesigning:generate` and rebuild the app."
    case .MLDSA87NotSupportedError:
      return "Code signing is configured with the algorithm \"ml-dsa-87\", which this version of the operating system cannot verify. " +
        "ML-DSA-87 needs iOS 26, tvOS 26 or macOS 26 or later, so updates are not applied on this device. " +
        "Update the operating system, or sign updates with \"rsa-v1_5-sha256\" for apps that support earlier versions."
    case let .MLDSA87DevelopmentOptionsError(options):
      let optionNames = options.joined(separator: " and ")
      return "Code signing is configured with the algorithm \"ml-dsa-87\" and with \(optionNames), which cannot be combined: " +
        "an update could then be accepted without a valid ML-DSA-87 signature. These options are only for RSA development " +
        "certificates, such as those of Expo Go. Remove \(optionNames) from Expo.plist and from any configuration override, " +
        "or configure code signing with an RSA certificate and \"rsa-v1_5-sha256\". Then rebuild the app."
    case let .SignatureAlgorithmMismatchError(expectedAlgorithm, receivedAlgorithm):
      let received = receivedAlgorithm.map { "alg=\"\($0)\"" } ?? "no alg"
      return "The expo-signature header must have alg=\"\(expectedAlgorithm)\", because code signing is configured with that algorithm, " +
        "but it has \(received). The update was probably signed with another algorithm. Sign updates with the " +
        "\"\(expectedAlgorithm)\" key of the embedded certificate and send alg=\"\(expectedAlgorithm)\" in the expo-signature header."
    case let .SignedDirectiveUnexpectedFieldsError(fields):
      return "The signed directive has unexpected fields: \(fields.joined(separator: ", ")). " +
        "A signed directive may only have these fields: \(UpdateDirective.signedDirectiveFields.joined(separator: ", ")). " +
        "The response was probably built from a signed update manifest, or the update server sent a malformed directive. " +
        "Check the directive part of the update server's response."
    }
  }
}

// swiftlint:enable identifier_name
