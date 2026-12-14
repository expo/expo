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

  private init(signature: String, keyId: String, algorithm: CodeSigningAlgorithm) {
    self.signature = signature
    self.keyId = keyId
    self.algorithm = algorithm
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

    return SignatureHeaderInfo(
      signature: signatureFieldValue,
      keyId: dictionary[SignatureHeaderFields.KeyIdFieldKey]?.item?.stringValue ?? SignatureHeaderInfo.DefaultKeyId,
      algorithm: try CodeSigningAlgorithm.parseFromString(dictionary[SignatureHeaderFields.AlgorithmFieldKey]?.item?.stringValue)
    )
  }
}
