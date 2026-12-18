// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation
import ExpoStructuredHeaders

struct SignatureHeaderFields {
  static let SignatureFieldKey = "sig"
  static let KeyIdFieldKey = "keyid"
  static let AlgorithmFieldKey = "alg"
}

internal final class SignatureHeaderInfo {
  static let DefaultKeyId = "root"

  let signature: String
  let keyId: String
  let algorithm: CodeSigningAlgorithm
  // Whether the header has an `alg` field. Without one, `algorithm` is rsa-v1_5-sha256.
  let hasAlgorithm: Bool

  private init(signature: String, keyId: String, algorithm: CodeSigningAlgorithm, hasAlgorithm: Bool) {
    self.signature = signature
    self.keyId = keyId
    self.algorithm = algorithm
    self.hasAlgorithm = hasAlgorithm
  }

  static func parseSignatureHeader(signatureHeader: String) throws -> SignatureHeaderInfo {
    let dictionary: StructuredDictionary
    do {
      dictionary = try StructuredHeaders.parseDictionary(signatureHeader)
    } catch {
      throw CodeSigningError.SignatureHeaderStructuredFieldParseError
    }

    guard let signatureFieldValue = dictionary[SignatureHeaderFields.SignatureFieldKey]?.item?.stringValue else {
      throw CodeSigningError.SignatureHeaderSigMissing
    }

    let algorithmFieldValue = dictionary[SignatureHeaderFields.AlgorithmFieldKey]?.item?.stringValue
    return SignatureHeaderInfo(
      signature: signatureFieldValue,
      keyId: dictionary[SignatureHeaderFields.KeyIdFieldKey]?.item?.stringValue ?? SignatureHeaderInfo.DefaultKeyId,
      algorithm: try CodeSigningAlgorithm.parseFromString(algorithmFieldValue),
      hasAlgorithm: algorithmFieldValue != nil
    )
  }
}
