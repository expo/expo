//  Copyright (c) 2026 650 Industries, Inc. All rights reserved.

import Foundation
import Testing

@testable import EXUpdates

@Suite("MLDSA87CodeSigningCertificate")
struct MLDSA87CodeSigningCertificateTests {
  @Test
  func `recognizes ML-DSA-87 certificates`() {
    #expect(MLDSA87CodeSigningCertificate.isMLDSA87Certificate(certificateString: getTestCertificate(.mldsa87Test)))
    #expect(MLDSA87CodeSigningCertificate.isMLDSA87Certificate(certificateString: getTestCertificate(.mldsa87OpenSSL)))
    #expect(!MLDSA87CodeSigningCertificate.isMLDSA87Certificate(certificateString: getTestCertificate(.test)))
    #expect(!MLDSA87CodeSigningCertificate.isMLDSA87Certificate(certificateString: "not a certificate"))
  }

  @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
  func `works for valid certificates`() throws {
    let certificate = try MLDSA87CodeSigningCertificate(certificateString: getTestCertificate(.mldsa87Test))
    #expect(try certificate.x509Certificate.expoProjectInformation() == nil)
    _ = try MLDSA87CodeSigningCertificate(certificateString: getTestCertificate(.mldsa87OpenSSL))
  }

  @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
  func `throws when the certificate is expired`() {
    #expect {
      try MLDSA87CodeSigningCertificate(certificateString: getTestCertificate(.mldsa87ValidityExpired))
    } throws: { error in
      guard case CodeSigningError.CertificateValidityError = error else {
        return false
      }
      return true
    }
  }

  @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
  func `throws when the certificate signature is invalid`() {
    #expect {
      try MLDSA87CodeSigningCertificate(certificateString: getTestCertificate(.mldsa87SignatureInvalid))
    } throws: { error in
      guard case CodeSigningError.CertificateSelfSignatureInvalidError = error else {
        return false
      }
      return true
    }
  }

  @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
  func `throws when the certificate has no key usage`() {
    #expect {
      try MLDSA87CodeSigningCertificate(certificateString: getTestCertificate(.mldsa87NoKeyUsage))
    } throws: { error in
      guard case CodeSigningError.CertificateMissingCodeSigningError = error else {
        return false
      }
      return true
    }
  }

  @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
  func `throws when the certificate has no code signing extended key usage`() {
    #expect {
      try MLDSA87CodeSigningCertificate(certificateString: getTestCertificate(.mldsa87NoCodeSigningExtendedUsage))
    } throws: { error in
      guard case CodeSigningError.CertificateMissingCodeSigningError = error else {
        return false
      }
      return true
    }
  }

  @Test(.enabled(if: MLDSA87CodeSigningCertificate.isSupported))
  func `throws when the certificate has a critical extension that is not processed`() {
    #expect {
      try MLDSA87CodeSigningCertificate(certificateString: getTestCertificate(.mldsa87UnknownCriticalExtension))
    } throws: { error in
      guard case let CodeSigningError.MLDSA87CertificateFormatError(reason) = error else {
        return false
      }
      return reason.contains("(1.2.3.4)")
    }
  }

  @Test
  func `throws when the certificate has an RSA key`() {
    #expect {
      try MLDSA87CodeSigningCertificate(certificateString: getTestCertificate(.test))
    } throws: { error in
      guard case CodeSigningError.CertificateAlgorithmMismatchError = error else {
        return false
      }
      return true
    }
  }

  // Exercise the bundled implementation directly even when the host OS has CryptoKit support.
  @Test
  func `bundled verifier checks exact bytes and rejects invalid buffer lengths`() throws {
    let pem = getTestCertificate(.mldsa87OpenSSL)
    let der = try #require(Crypto.decodePEMToDER(pem: Data(pem.utf8), pemType: .certificate))
    let fields = try DERCertificateFields(der: der)
    let signature = fields.signature
    let message = fields.tbsCertificate
    let key = fields.publicKey

    #expect(EXUpdatesVerifyMLDSA87(signature, message, key) == EXUpdatesHasMLDSA87Fallback())
    #expect(!EXUpdatesVerifyMLDSA87(signature, message + Data([0]), key))
    #expect(!EXUpdatesVerifyMLDSA87(signature, Data(), key))
    #expect(!EXUpdatesVerifyMLDSA87(signature.dropLast(), message, key))
    #expect(!EXUpdatesVerifyMLDSA87(signature + Data([0]), message, key))
    #expect(!EXUpdatesVerifyMLDSA87(signature, message, key.dropLast()))
    #expect(!EXUpdatesVerifyMLDSA87(signature, message, key + Data([0])))
  }

  // MARK: - DER reading

  private static let mldsa87ObjectIdentifier: [UInt8] = [0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x03, 0x13]

  private static func algorithmIdentifier(_ content: [UInt8]) throws -> DERAlgorithmIdentifier {
    var reader = DERReader(Data([0x30, UInt8(content.count)] + content))
    return try DERAlgorithmIdentifier(element: try reader.readElement())
  }

  @Test
  func `accepts the ML-DSA-87 algorithm identifier only without parameters`() throws {
    #expect(try Self.algorithmIdentifier(Self.mldsa87ObjectIdentifier).isMLDSA87)
    // RFC 9881 does not allow parameters, and an explicit NULL (05 00) is a parameter.
    #expect(try !Self.algorithmIdentifier(Self.mldsa87ObjectIdentifier + [0x05, 0x00]).isMLDSA87)
    // id-ml-dsa-65 ends in 18 instead of 19.
    let mldsa65ObjectIdentifier: [UInt8] = [0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x03, 0x12]
    #expect(try !Self.algorithmIdentifier(mldsa65ObjectIdentifier).isMLDSA87)
  }

  @Test
  func `reads elements with short and long lengths`() throws {
    var reader = DERReader(Data([0x04, 0x02, 0xaa, 0xbb, 0x04, 0x81, 0x80] + [UInt8](repeating: 0x01, count: 128)))
    let first = try reader.readElement()
    #expect(first.tag == 0x04)
    #expect(first.content == Data([0xaa, 0xbb]))
    #expect(first.encoded == Data([0x04, 0x02, 0xaa, 0xbb]))
    let second = try reader.readElement()
    #expect(second.content.count == 128)
    #expect(second.encoded.count == 131)
    #expect(reader.isAtEnd)
  }

  @Test(arguments: [
    // The content is shorter than the length says.
    [0x04, 0x03, 0xaa, 0xbb],
    // Only a tag.
    [0x04],
    // Indefinite length, which DER does not allow.
    [0x30, 0x80, 0x00, 0x00],
    // Long form for a length below 128.
    [0x04, 0x81, 0x02, 0xaa, 0xbb],
    // Long form with a leading zero byte.
    [0x04, 0x82, 0x00, 0x80] + [UInt8](repeating: 0x01, count: 128),
    // The length bytes are cut off.
    [0x04, 0x82, 0x01],
    // A tag number that continues in the next byte.
    [0x1f, 0x81, 0x00, 0x00]
  ] as [[UInt8]])
  func `rejects encodings that are not valid DER`(bytes: [UInt8]) {
    #expect {
      var reader = DERReader(Data(bytes))
      _ = try reader.readElement()
    } throws: { error in
      guard case CodeSigningError.MLDSA87CertificateFormatError = error else {
        return false
      }
      return true
    }
  }

  @Test
  func `rejects data after the certificate`() throws {
    let pem = getTestCertificate(.mldsa87Test)
    let der = try #require(Crypto.decodePEMToDER(pem: Data(pem.utf8), pemType: .certificate))
    _ = try DERCertificateFields(der: der)
    #expect {
      _ = try DERCertificateFields(der: der + Data([0x00]))
    } throws: { error in
      guard case CodeSigningError.MLDSA87CertificateFormatError = error else {
        return false
      }
      return true
    }
  }

  @Test
  func `reads the key and signature of an ML-DSA-87 certificate`() throws {
    let pem = getTestCertificate(.mldsa87Test)
    let der = try #require(Crypto.decodePEMToDER(pem: Data(pem.utf8), pemType: .certificate))
    let fields = try DERCertificateFields(der: der)
    #expect(fields.publicKeyAlgorithm.isMLDSA87)
    #expect(fields.signatureAlgorithm.isMLDSA87)
    #expect(fields.tbsSignatureAlgorithm.isMLDSA87)
    #expect(fields.publicKey.count == 2592)
    #expect(fields.signature.count == 4627)
    #expect(fields.issuer == fields.subject)
  }
}
