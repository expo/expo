package expo.modules.updates.codesigning

import expo.modules.structuredheaders.StructuredHeaders

const val CODE_SIGNING_SIGNATURE_STRUCTURED_FIELD_KEY_SIGNATURE = "sig"
const val CODE_SIGNING_SIGNATURE_STRUCTURED_FIELD_KEY_KEY_ID = "keyid"
const val CODE_SIGNING_SIGNATURE_STRUCTURED_FIELD_KEY_ALGORITHM = "alg"

/**
 * @param hasAlgorithm Whether the header has an `alg` field. Without one, [algorithm] is the default, RSA.
 */
data class SignatureHeaderInfo(val signature: String, val keyId: String, val algorithm: CodeSigningAlgorithm, val hasAlgorithm: Boolean) {
  companion object {
    fun parseSignatureHeader(signatureHeader: String): SignatureHeaderInfo {
      val signatureMap = StructuredHeaders.parseDictionary(signatureHeader)

      val signature = signatureMap[CODE_SIGNING_SIGNATURE_STRUCTURED_FIELD_KEY_SIGNATURE]?.asItem()?.stringValue
        ?: throw Exception("Structured field $CODE_SIGNING_SIGNATURE_STRUCTURED_FIELD_KEY_SIGNATURE not found in expo-signature header")
      val keyId = signatureMap[CODE_SIGNING_SIGNATURE_STRUCTURED_FIELD_KEY_KEY_ID]?.asItem()?.stringValue
        ?: CODE_SIGNING_METADATA_DEFAULT_KEY_ID
      val alg = signatureMap[CODE_SIGNING_SIGNATURE_STRUCTURED_FIELD_KEY_ALGORITHM]?.asItem()?.stringValue

      return SignatureHeaderInfo(signature, keyId, CodeSigningAlgorithm.parseFromString(alg), alg != null)
    }
  }
}
