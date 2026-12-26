package expo.modules.updates.codesigning

import android.util.Base64
import expo.modules.structuredheaders.structuredDictionary
import expo.modules.updates.codesigning.CertificateChain.Companion.expoProjectInformation
import expo.modules.updates.logging.UpdatesLogger
import expo.modules.updatesinterface.UpdatesLogMessage
import java.security.Signature
import java.security.cert.CertificateException
import java.security.interfaces.RSAPublicKey

enum class ValidationResult {
  VALID,
  INVALID,
  SKIPPED
}

data class SignatureValidationResult(val validationResult: ValidationResult, val expoProjectInformation: ExpoProjectInformation?)

/**
 * Contains all information about code signing.
 * @param embeddedCertificateString Implicitly trusted self-signed root certificate. May be the code signing certificate if only using embedded certificate (no chain).
 * @param codeSigningMetadata Metadata about the code signing certificate. May be the root certificate or a leaf certificate.
 * @param includeManifestResponseCertificateChain Should a certificate chain in the manifest response be evaluated when validating the signature. If true, ignores codeSigningMetadata when evaluating cert chain.
 * @param allowUnsignedManifests Should unsigned manifest responses be allowed. Used during Expo Go transition when not all expo-cli versions know how to sign using the new method yet the new Expo Go clients have certificates.
 */
class CodeSigningConfiguration internal constructor(
  private val embeddedCertificateString: String,
  private val codeSigningMetadata: Map<String, String>?,
  private val includeManifestResponseCertificateChain: Boolean,
  private val allowUnsignedManifests: Boolean,
  isMLDSA87VerifierAvailable: () -> Boolean
) {
  constructor(
    embeddedCertificateString: String,
    codeSigningMetadata: Map<String, String>?,
    includeManifestResponseCertificateChain: Boolean,
    allowUnsignedManifests: Boolean
  ) : this(
    embeddedCertificateString,
    codeSigningMetadata,
    includeManifestResponseCertificateChain,
    allowUnsignedManifests,
    ::isMLDSA87VerifierAvailable
  )

  private val algorithmFromMetadata: CodeSigningAlgorithm = CodeSigningAlgorithm.parseFromString(
    codeSigningMetadata?.get(CODE_SIGNING_METADATA_ALGORITHM_KEY)
  )

  init {
    // Older RSA builds can omit alg. Check the public key before advertising the RSA default,
    // including on Android versions that cannot parse an ML-DSA certificate.
    if (codeSigningMetadata?.get(CODE_SIGNING_METADATA_ALGORITHM_KEY) == null) {
      val isRSA = try {
        CertificateChain.parseCertificate(embeddedCertificateString).publicKey is RSAPublicKey
      } catch (_: CertificateException) {
        false
      }
      require(isRSA) {
        "Code signing metadata omits alg, but the embedded certificate could not be read as RSA. " +
          "For ML-DSA-87, set updates.codeSigningMetadata.alg to ml-dsa-87. Otherwise embed a valid RSA certificate. Rebuild the app."
      }
    }

    // Like an unknown algorithm, each of these makes the configuration invalid: no update is
    // requested or applied. Other algorithms skip all of them, so they never look for Bouncy Castle.
    if (algorithmFromMetadata == CodeSigningAlgorithm.ML_DSA_87) {
      // Both options exist for Expo Go and development certificates, which are RSA. With either
      // of them, an update could be accepted without a valid ML-DSA-87 signature. The certificate
      // chain is checked first, so that a configuration with both always gets the same error.
      if (includeManifestResponseCertificateChain) {
        throw Exception(
          mlDSA87UnsupportedOptionMessage(
            "codeSigningIncludeManifestResponseCertificateChain",
            "expo.modules.updates.CODE_SIGNING_INCLUDE_MANIFEST_RESPONSE_CERTIFICATE_CHAIN",
            "a certificate chain in the manifest response is verified with RSA whatever the algorithm is"
          )
        )
      }
      if (allowUnsignedManifests) {
        throw Exception(
          mlDSA87UnsupportedOptionMessage(
            "codeSigningAllowUnsignedManifests",
            "expo.modules.updates.CODE_SIGNING_ALLOW_UNSIGNED_MANIFESTS",
            "an update without a signature would be accepted"
          )
        )
      }
      if (!isMLDSA87VerifierAvailable()) {
        throw Exception(ML_DSA_87_VERIFIER_UNAVAILABLE_MESSAGE)
      }
    }
  }

  private val keyIdFromMetadata: String =
    codeSigningMetadata?.get(CODE_SIGNING_METADATA_KEY_ID_KEY) ?: CODE_SIGNING_METADATA_DEFAULT_KEY_ID

  private val acceptSignatureHeader: String = structuredDictionary {
    CODE_SIGNING_SIGNATURE_STRUCTURED_FIELD_KEY_SIGNATURE to true
    CODE_SIGNING_SIGNATURE_STRUCTURED_FIELD_KEY_KEY_ID to keyIdFromMetadata
    CODE_SIGNING_SIGNATURE_STRUCTURED_FIELD_KEY_ALGORITHM to algorithmFromMetadata.algorithmName
  }.serialize()

  fun validateSignature(
    signature: String?,
    bodyBytes: ByteArray,
    manifestResponseCertificateChain: String?,
    logger: UpdatesLogger
  ): SignatureValidationResult {
    if (signature == null) {
      if (!allowUnsignedManifests) {
        throw Exception("No expo-signature header specified")
      } else {
        // no-op
        return SignatureValidationResult(ValidationResult.SKIPPED, null)
      }
    }

    return validateSignatureInternal(
      SignatureHeaderInfo.parseSignatureHeader(signature),
      bodyBytes,
      manifestResponseCertificateChain,
      logger
    )
  }

  private fun validateSignatureInternal(
    info: SignatureHeaderInfo,
    bodyBytes: ByteArray,
    manifestResponseCertificateChain: String?,
    logger: UpdatesLogger
  ): SignatureValidationResult {
    if (includeManifestResponseCertificateChain) {
      // Certificate chains served alongside the manifest (Expo Go and development certificates)
      // only support SHA256withRSA. The algorithm in the metadata is for the embedded root
      // certificate, not for the leaf certificate that signs the manifest, so it can't be used here.
      // If chains need another algorithm, one approach is to trust `info.algorithm` for the leaf.
      return validateRSASHA256Signature(
        CertificateChain(
          separateCertificateChain(manifestResponseCertificateChain ?: "") + embeddedCertificateString
        ),
        info,
        bodyBytes
      )
    }

    // check that the key used to sign the response is the same as the key in the code signing certificate
    if (info.keyId != keyIdFromMetadata) {
      throw Exception("Key with keyid=${info.keyId} from signature not found in client configuration")
    }

    if (info.algorithm != algorithmFromMetadata) {
      // An app configured with ML-DSA-87 only accepts a signature that is declared as ML-DSA-87.
      // A header without alg is read as RSA, so it is rejected here too.
      if (algorithmFromMetadata == CodeSigningAlgorithm.ML_DSA_87) {
        val expectedAlgorithm = "alg=\"${algorithmFromMetadata.algorithmName}\""
        val receivedAlgorithm = if (info.hasAlgorithm) {
          "alg=\"${info.algorithm.algorithmName}\""
        } else {
          "no alg"
        }
        throw Exception(
          "The expo-signature header must have $expectedAlgorithm, because code signing is configured with that algorithm, but it has $receivedAlgorithm. " +
            "The update was probably signed with another algorithm. " +
            "Sign updates with the ML-DSA-87 key and send $expectedAlgorithm in the expo-signature header."
        )
      }

      // note that for RSA a mismatched algorithm doesn't fail early. it still tries to verify the signature with
      // the algorithm specified in the configuration
      logger.warn(UpdatesLogMessage.SystemCodeSigningAlgorithmMismatch, values = mapOf("alg" to info.algorithm.toString()))
    }

    return when (algorithmFromMetadata) {
      CodeSigningAlgorithm.RSA_SHA256 -> {
        try {
          validateRSASHA256Signature(CertificateChain(listOf(embeddedCertificateString)), info, bodyBytes)
        } catch (e: Exception) {
          // The check for ML-DSA-87 can match a valid RSA certificate, so it only runs after RSA
          // validation has failed, to replace an error that doesn't point at the algorithm.
          if (namesMLDSA87Algorithm(embeddedCertificateString)) {
            throw CertificateException(
              "The code signing certificate contains an ML-DSA-87 public key, but the code signing metadata sets alg to \"${algorithmFromMetadata.algorithmName}\" (the default when alg is not set). " +
                "The certificate was probably replaced without updating alg. " +
                "Set alg to \"${CodeSigningAlgorithm.ML_DSA_87.algorithmName}\", or embed an RSA certificate, then rebuild the app.",
              e
            )
          }
          throw e
        }
      }
      CodeSigningAlgorithm.ML_DSA_87 -> validateMLDSA87Signature(info, bodyBytes)
    }
  }

  private fun validateRSASHA256Signature(
    certificateChain: CertificateChain,
    info: SignatureHeaderInfo,
    bodyBytes: ByteArray
  ): SignatureValidationResult {
    val isValid = Signature.getInstance("SHA256withRSA").apply {
      initVerify(certificateChain.codeSigningCertificate.publicKey)
      update(bodyBytes)
    }.verify(Base64.decode(info.signature, Base64.DEFAULT))

    return SignatureValidationResult(
      if (isValid) {
        ValidationResult.VALID
      } else {
        ValidationResult.INVALID
      },
      certificateChain.codeSigningCertificate.expoProjectInformation()
    )
  }

  private fun validateMLDSA87Signature(info: SignatureHeaderInfo, bodyBytes: ByteArray): SignatureValidationResult {
    val certificate = MLDSA87Certificate.createValidated(embeddedCertificateString)
    val isValid = certificate.verifySignature(bodyBytes, Base64.decode(info.signature, Base64.DEFAULT))

    return SignatureValidationResult(
      if (isValid) {
        ValidationResult.VALID
      } else {
        ValidationResult.INVALID
      },
      certificate.expoProjectInformation()
    )
  }

  fun getAcceptSignatureHeader(): String = acceptSignatureHeader

  companion object {
    private const val PEM_CERTIFICATE_START_DELIMITER = "-----BEGIN CERTIFICATE-----"
    private const val PEM_CERTIFICATE_END_DELIMITER = "-----END CERTIFICATE-----"

    // DER encoding of the object identifier id-ml-dsa-87 (2.16.840.1.101.3.4.3.19) from RFC 9881,
    // with its tag and length.
    private val ML_DSA_87_OID_DER = byteArrayOf(
      0x06, 0x09, 0x60, 0x86.toByte(), 0x48, 0x01, 0x65, 0x03, 0x04, 0x03, 0x13
    )

    private fun mlDSA87UnsupportedOptionMessage(optionName: String, manifestMetadataName: String, consequence: String): String {
      return "Code signing is configured with the algorithm \"${CodeSigningAlgorithm.ML_DSA_87.algorithmName}\" and with $optionName, which cannot be combined: $consequence. " +
        "That option is only for RSA development certificates, such as those of Expo Go. " +
        "Turn off $optionName ($manifestMetadataName in AndroidManifest.xml), or configure code signing with an RSA certificate, then rebuild the app."
    }

    /**
     * Whether the encoded object identifier of ML-DSA-87 appears anywhere in the certificate.
     *
     * This runs for apps that are configured with another algorithm. Those apps may not contain
     * Bouncy Castle, so the certificate can't be parsed with it. This looks for the bytes of the
     * object identifier instead, without checking that they are the algorithm of the key or of the
     * signature. A valid RSA certificate can contain them too, for example in an extension, so
     * this must not decide whether a certificate is accepted. It only refines the error after RSA
     * validation has already failed. Returns false for anything that can't be read, so that other
     * certificates keep their existing error.
     */
    internal fun namesMLDSA87Algorithm(certificateString: String): Boolean {
      val startIndex = certificateString.indexOf(PEM_CERTIFICATE_START_DELIMITER)
      val endIndex = certificateString.indexOf(PEM_CERTIFICATE_END_DELIMITER)
      if (startIndex == -1 || endIndex < startIndex) {
        return false
      }

      val der = try {
        Base64.decode(
          certificateString.substring(startIndex + PEM_CERTIFICATE_START_DELIMITER.length, endIndex),
          Base64.DEFAULT
        )
      } catch (e: IllegalArgumentException) {
        return false
      }

      return (0..der.size - ML_DSA_87_OID_DER.size).any { offset ->
        ML_DSA_87_OID_DER.indices.all { index -> der[offset + index] == ML_DSA_87_OID_DER[index] }
      }
    }

    fun separateCertificateChain(certificateChainInManifestResponse: String): List<String> {
      val startDelimiter = "-----BEGIN CERTIFICATE-----"
      val endDelimiter = "-----END CERTIFICATE-----"
      val certificateStringList = mutableListOf<String>()
      var currStartIndex = 0
      while (true) {
        val startIndex = certificateChainInManifestResponse.indexOf(startDelimiter, currStartIndex)
        val endIndex = certificateChainInManifestResponse.indexOf(endDelimiter, currStartIndex)
        if (startIndex == -1 || endIndex == -1) {
          break
        }
        certificateStringList.add(certificateChainInManifestResponse.substring(startIndex, endIndex + endDelimiter.length))
        currStartIndex = endIndex + endDelimiter.length
      }

      return certificateStringList
    }
  }
}
