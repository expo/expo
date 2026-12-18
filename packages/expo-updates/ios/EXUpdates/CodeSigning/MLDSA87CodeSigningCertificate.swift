// Copyright 2015-present 650 Industries. All rights reserved.

import CryptoKit
import Foundation
#if canImport(EXUpdatesObjC)
import EXUpdatesObjC
#endif

/**
 * One element of a DER encoding: its tag, its content, and the complete encoding (tag, length and
 * content) as it appears in the input.
 */
internal struct DERElement {
  static let integerTag: UInt8 = 0x02
  static let bitStringTag: UInt8 = 0x03
  static let objectIdentifierTag: UInt8 = 0x06
  static let sequenceTag: UInt8 = 0x30
  static let explicitVersionTag: UInt8 = 0xa0

  let tag: UInt8
  let content: Data
  let encoded: Data
}

/**
 * Reads DER elements one after another from a buffer.
 *
 * The vendored ASN.1 decoder does not keep the bytes of the elements it decodes, and a certificate
 * signature is verified over the exact bytes of the TBSCertificate. This reader keeps them. It is
 * strict: lengths must be definite and in their shortest form, and nothing may reach past the
 * end of the buffer.
 */
internal struct DERReader {
  private let bytes: [UInt8]
  private var offset = 0

  init(_ data: Data) {
    self.bytes = [UInt8](data)
  }

  var isAtEnd: Bool {
    return offset == bytes.count
  }

  var nextTag: UInt8? {
    return offset < bytes.count ? bytes[offset] : nil
  }

  mutating func readElement() throws -> DERElement {
    let start = offset
    guard offset + 2 <= bytes.count else {
      throw CodeSigningError.MLDSA87CertificateFormatError(reason: "an element is truncated")
    }

    let tag = bytes[offset]
    // The low five tag bits all set means that the tag number continues in the following bytes.
    // No certificate field uses such a tag.
    guard tag & 0x1f != 0x1f else {
      throw CodeSigningError.MLDSA87CertificateFormatError(reason: "an element has an unsupported tag")
    }
    offset += 1

    let length = try readLength()
    guard length <= bytes.count - offset else {
      throw CodeSigningError.MLDSA87CertificateFormatError(reason: "an element is longer than its container")
    }

    let content = Data(bytes[offset..<(offset + length)])
    offset += length
    return DERElement(tag: tag, content: content, encoded: Data(bytes[start..<offset]))
  }

  mutating func readElement(tag: UInt8, name: String) throws -> DERElement {
    let element = try readElement()
    guard element.tag == tag else {
      throw CodeSigningError.MLDSA87CertificateFormatError(reason: "\(name) has an unexpected type")
    }
    return element
  }

  private mutating func readLength() throws -> Int {
    let firstByte = bytes[offset]
    offset += 1
    if firstByte < 0x80 {
      return Int(firstByte)
    }

    // Long form: the low seven bits give the number of length bytes that follow. 0x80 is the
    // indefinite form, which DER forbids. Certificates are far smaller than four length bytes allow.
    let lengthByteCount = Int(firstByte & 0x7f)
    guard (1...4).contains(lengthByteCount), offset + lengthByteCount <= bytes.count else {
      throw CodeSigningError.MLDSA87CertificateFormatError(reason: "an element has an invalid length")
    }

    var length = 0
    for _ in 0..<lengthByteCount {
      length = (length << 8) | Int(bytes[offset])
      offset += 1
    }

    // DER requires the shortest encoding: no leading zero byte, and no long form below 128.
    let hasLeadingZero = bytes[offset - lengthByteCount] == 0
    guard !hasLeadingZero, length >= 0x80 else {
      throw CodeSigningError.MLDSA87CertificateFormatError(reason: "an element length is not in its shortest form")
    }
    return length
  }
}

/**
 * An AlgorithmIdentifier: `SEQUENCE { algorithm OBJECT IDENTIFIER, parameters ANY OPTIONAL }`.
 */
internal struct DERAlgorithmIdentifier {
  // DER content of the OBJECT IDENTIFIER, without tag and length.
  let objectIdentifier: Data
  let hasParameters: Bool

  init(element: DERElement) throws {
    var reader = DERReader(element.content)
    self.objectIdentifier = try reader.readElement(
      tag: DERElement.objectIdentifierTag,
      name: "An algorithm identifier"
    ).content
    self.hasParameters = !reader.isAtEnd
  }

  // RFC 9881 requires the parameters to be absent. An explicit NULL is not allowed either.
  var isMLDSA87: Bool {
    return objectIdentifier == MLDSA87CodeSigningCertificate.algorithmObjectIdentifier && !hasParameters
  }
}

/**
 * The parts of an X.509 certificate that are needed to verify signatures made with its key and
 * the certificate's own signature.
 */
internal struct DERCertificateFields {
  let tbsCertificate: Data
  let tbsSignatureAlgorithm: DERAlgorithmIdentifier
  let issuer: Data
  let subject: Data
  let publicKeyAlgorithm: DERAlgorithmIdentifier
  let publicKey: Data
  let signatureAlgorithm: DERAlgorithmIdentifier
  let signature: Data

  init(der: Data) throws {
    // Certificate ::= SEQUENCE { tbsCertificate, signatureAlgorithm, signatureValue BIT STRING }
    var reader = DERReader(der)
    let certificate = try reader.readElement(tag: DERElement.sequenceTag, name: "The certificate")
    guard reader.isAtEnd else {
      throw CodeSigningError.MLDSA87CertificateFormatError(reason: "there is data after the certificate")
    }

    var certificateReader = DERReader(certificate.content)
    let tbsCertificate = try certificateReader.readElement(
      tag: DERElement.sequenceTag,
      name: "The signed part of the certificate"
    )
    let signatureAlgorithm = try certificateReader.readElement(
      tag: DERElement.sequenceTag,
      name: "The certificate signature algorithm"
    )
    let signature = try certificateReader.readElement(
      tag: DERElement.bitStringTag,
      name: "The certificate signature"
    )
    guard certificateReader.isAtEnd else {
      throw CodeSigningError.MLDSA87CertificateFormatError(reason: "there is data after the certificate signature")
    }

    // TBSCertificate ::= SEQUENCE { version [0] EXPLICIT OPTIONAL, serialNumber, signature,
    //   issuer, validity, subject, subjectPublicKeyInfo, ... }
    var tbsReader = DERReader(tbsCertificate.content)
    if tbsReader.nextTag == DERElement.explicitVersionTag {
      _ = try tbsReader.readElement()
    }
    _ = try tbsReader.readElement(tag: DERElement.integerTag, name: "The certificate serial number")
    let tbsSignatureAlgorithm = try tbsReader.readElement(
      tag: DERElement.sequenceTag,
      name: "The signed certificate signature algorithm"
    )
    let issuer = try tbsReader.readElement(tag: DERElement.sequenceTag, name: "The certificate issuer")
    _ = try tbsReader.readElement(tag: DERElement.sequenceTag, name: "The certificate validity")
    let subject = try tbsReader.readElement(tag: DERElement.sequenceTag, name: "The certificate subject")
    let subjectPublicKeyInfo = try tbsReader.readElement(
      tag: DERElement.sequenceTag,
      name: "The certificate public key"
    )

    // SubjectPublicKeyInfo ::= SEQUENCE { algorithm AlgorithmIdentifier, subjectPublicKey BIT STRING }
    var publicKeyReader = DERReader(subjectPublicKeyInfo.content)
    let publicKeyAlgorithm = try publicKeyReader.readElement(
      tag: DERElement.sequenceTag,
      name: "The certificate public key algorithm"
    )
    let publicKey = try publicKeyReader.readElement(
      tag: DERElement.bitStringTag,
      name: "The certificate public key"
    )
    guard publicKeyReader.isAtEnd else {
      throw CodeSigningError.MLDSA87CertificateFormatError(reason: "there is data after the certificate public key")
    }

    self.tbsCertificate = tbsCertificate.encoded
    self.tbsSignatureAlgorithm = try DERAlgorithmIdentifier(element: tbsSignatureAlgorithm)
    self.issuer = issuer.encoded
    self.subject = subject.encoded
    self.publicKeyAlgorithm = try DERAlgorithmIdentifier(element: publicKeyAlgorithm)
    self.publicKey = try DERCertificateFields.bitStringBytes(publicKey, name: "The certificate public key")
    self.signatureAlgorithm = try DERAlgorithmIdentifier(element: signatureAlgorithm)
    self.signature = try DERCertificateFields.bitStringBytes(signature, name: "The certificate signature")
  }

  /**
   * Returns the bytes of a BIT STRING. Its first content byte counts the unused bits in the last
   * byte, which is zero for keys and signatures because they are whole bytes.
   */
  private static func bitStringBytes(_ element: DERElement, name: String) throws -> Data {
    guard element.content.first == 0 else {
      throw CodeSigningError.MLDSA87CertificateFormatError(reason: "\(name) is not a whole number of bytes")
    }
    return Data(element.content.dropFirst())
  }
}

/**
 * A self-signed ML-DSA-87 (FIPS 204) code signing certificate, in the X.509 form of RFC 9881.
 *
 * The Security framework is not used for these certificates. The certificate is checked here
 * instead: validity period, issuer equal to subject, the certificate's own signature, critical
 * extensions, and the code signing key usages.
 */
internal final class MLDSA87CodeSigningCertificate {
  static let publicKeyByteCount = 2592
  static let signatureByteCount = 4627

  // DER content of the OBJECT IDENTIFIER id-ml-dsa-87, 2.16.840.1.101.3.4.3.19.
  static let algorithmObjectIdentifier = Data([0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x03, 0x13])
  // DER content of the OBJECT IDENTIFIER rsaEncryption, 1.2.840.113549.1.1.1.
  private static let rsaEncryptionObjectIdentifier = Data([0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01])

  // The extensions that may be critical. The basic constraints are among them because OpenSSL marks
  // them critical in a self-signed certificate. They have no effect on this certificate, which signs
  // updates and no other certificate.
  private static let processedCriticalExtensionObjectIdentifiers: Set<String> = [
    OID.keyUsage.rawValue,
    OID.extKeyUsage.rawValue,
    OID.basicConstraints.rawValue,
    CertificateChain.CodeSigningCertificateExpoProjectInformationOID
  ]

  /**
   * Whether this build can verify ML-DSA-87 signatures on this device.
   */
  static var isSupported: Bool {
    if #available(iOS 26.0, tvOS 26.0, macOS 26.0, *) {
      return true
    }
    return EXUpdatesHasMLDSA87Fallback()
  }

  let x509Certificate: X509Certificate
  private let publicKey: Data

  /**
   * Whether the certificate holds an ML-DSA-87 public key. Returns false for anything that cannot
   * be read as a certificate, so that the caller reports the problem in its own terms.
   */
  static func isMLDSA87Certificate(certificateString: String) -> Bool {
    guard let certificateData = certificateString.data(using: .utf8),
      let certificateDataDer = Crypto.decodePEMToDER(pem: certificateData, pemType: .certificate),
      let fields = try? DERCertificateFields(der: certificateDataDer) else {
      return false
    }
    return fields.publicKeyAlgorithm.objectIdentifier == algorithmObjectIdentifier
  }

  /**
   * Parses and validates the certificate. Throws unless it is a currently valid, self-signed
   * ML-DSA-87 code signing certificate.
   */
  required init(certificateString: String) throws {
    guard let certificateData = certificateString.data(using: .utf8) else {
      throw CodeSigningError.CertificateEncodingError
    }

    guard let certificateDataDer = Crypto.decodePEMToDER(pem: certificateData, pemType: .certificate) else {
      throw CodeSigningError.CertificateDERDecodeError
    }

    let x509Certificate = try X509Certificate(der: certificateDataDer)
    let fields = try DERCertificateFields(der: certificateDataDer)

    guard fields.publicKeyAlgorithm.objectIdentifier == MLDSA87CodeSigningCertificate.algorithmObjectIdentifier else {
      let isRSA = fields.publicKeyAlgorithm.objectIdentifier == MLDSA87CodeSigningCertificate.rsaEncryptionObjectIdentifier
      throw CodeSigningError.CertificateAlgorithmMismatchError(
        algorithm: CodeSigningAlgorithm.ML_DSA_87.rawValue,
        certificateKeyDescription: isRSA ? "an RSA key" : "a key that is not an ML-DSA-87 key"
      )
    }

    guard MLDSA87CodeSigningCertificate.isSupported else {
      throw CodeSigningError.MLDSA87NotSupportedError
    }

    guard fields.publicKeyAlgorithm.isMLDSA87 else {
      throw CodeSigningError.MLDSA87CertificateFormatError(reason: "its public key algorithm has parameters")
    }
    guard fields.publicKey.count == MLDSA87CodeSigningCertificate.publicKeyByteCount else {
      throw CodeSigningError.MLDSA87CertificateFormatError(
        reason: "its public key is \(fields.publicKey.count) bytes instead of \(MLDSA87CodeSigningCertificate.publicKeyByteCount)"
      )
    }
    guard fields.signatureAlgorithm.isMLDSA87, fields.tbsSignatureAlgorithm.isMLDSA87 else {
      throw CodeSigningError.MLDSA87CertificateFormatError(reason: "it is not signed with ML-DSA-87")
    }

    guard x509Certificate.checkValidity() else {
      throw CodeSigningError.CertificateValidityError
    }

    // The certificate is the trust anchor, so it has to be self-signed.
    guard fields.issuer == fields.subject else {
      throw CodeSigningError.CertificateRootNotSelfSigned
    }
    let isSelfSignatureValid = try MLDSA87CodeSigningCertificate.isValidSignature(
      fields.signature,
      for: fields.tbsCertificate,
      publicKey: fields.publicKey
    )
    guard isSelfSignatureValid else {
      throw CodeSigningError.CertificateSelfSignatureInvalidError
    }

    // RFC 5280 requires rejecting a certificate that has a critical extension which is not processed.
    // The Security framework does that for RSA certificates, and it is not used here.
    let unprocessedCriticalExtensions = x509Certificate.criticalExtensionOIDs.filter { objectIdentifier in
      !MLDSA87CodeSigningCertificate.processedCriticalExtensionObjectIdentifiers.contains(objectIdentifier)
    }
    guard unprocessedCriticalExtensions.isEmpty else {
      throw CodeSigningError.MLDSA87CertificateFormatError(
        reason: "it has a critical extension that expo-updates does not process (\(unprocessedCriticalExtensions.joined(separator: ", ")))"
      )
    }

    guard x509Certificate.isCodeSigningCertificate() else {
      throw CodeSigningError.CertificateMissingCodeSigningError
    }

    self.x509Certificate = x509Certificate
    self.publicKey = fields.publicKey
  }

  /**
   * Whether `signature` is a valid ML-DSA-87 signature of `signedData` made with the
   * certificate's key.
   */
  func isValidSignature(_ signature: Data, for signedData: Data) throws -> Bool {
    return try MLDSA87CodeSigningCertificate.isValidSignature(signature, for: signedData, publicKey: publicKey)
  }

  /**
   * Verifies a pure ML-DSA-87 signature with an empty context string. The message is signed as
   * it is, without hashing it first.
   */
  private static func isValidSignature(_ signature: Data, for signedData: Data, publicKey: Data) throws -> Bool {
    guard signature.count == signatureByteCount else {
      return false
    }

    // Select by OS availability only. Never retry a failed CryptoKit verification.
    guard #available(iOS 26.0, tvOS 26.0, macOS 26.0, *) else {
      guard EXUpdatesHasMLDSA87Fallback() else {
        throw CodeSigningError.MLDSA87NotSupportedError
      }
      return EXUpdatesVerifyMLDSA87(signature, signedData, publicKey)
    }

    let key: MLDSA87.PublicKey
    do {
      key = try MLDSA87.PublicKey(rawRepresentation: publicKey)
    } catch {
      throw CodeSigningError.MLDSA87CertificateFormatError(
        reason: "its public key was rejected (\(error.localizedDescription))"
      )
    }
    return key.isValidSignature(signature, for: signedData)
  }
}
