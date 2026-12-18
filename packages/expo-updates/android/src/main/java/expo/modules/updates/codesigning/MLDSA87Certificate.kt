package expo.modules.updates.codesigning

import android.util.Base64
import org.bouncycastle.asn1.ASN1Encoding
import org.bouncycastle.asn1.ASN1ObjectIdentifier
import org.bouncycastle.asn1.x509.AlgorithmIdentifier
import org.bouncycastle.asn1.x509.Certificate
import org.bouncycastle.asn1.x509.ExtendedKeyUsage
import org.bouncycastle.asn1.x509.KeyPurposeId
import org.bouncycastle.asn1.x509.KeyUsage
import org.bouncycastle.asn1.x509.TBSCertificate
import org.bouncycastle.crypto.params.MLDSAParameters
import org.bouncycastle.crypto.params.MLDSAPublicKeyParameters
import org.bouncycastle.crypto.signers.MLDSASigner
import java.security.SignatureException
import java.security.cert.CertificateException
import java.security.cert.CertificateExpiredException
import java.security.cert.CertificateNotYetValidException
import java.util.Date

// id-ml-dsa-87 from RFC 9881. It identifies both the public key and the signature.
private const val ML_DSA_87_OID = "2.16.840.1.101.3.4.3.19"

private const val ML_DSA_87_PUBLIC_KEY_LENGTH = 2592
private const val ML_DSA_87_SIGNATURE_LENGTH = 4627

private const val PEM_CERTIFICATE_START_DELIMITER = "-----BEGIN CERTIFICATE-----"
private const val PEM_CERTIFICATE_END_DELIMITER = "-----END CERTIFICATE-----"

// The Gradle property that adds Bouncy Castle to the app, and the first Bouncy Castle version that
// has the ML-DSA classes used here.
private const val ML_DSA_87_GRADLE_PROPERTY = "EX_UPDATES_ML_DSA_87_CODE_SIGNING"
private const val ML_DSA_87_MINIMUM_BOUNCY_CASTLE_VERSION = "1.84"

internal const val ML_DSA_87_VERIFIER_UNAVAILABLE_MESSAGE =
  "Code signing is configured with the algorithm \"ml-dsa-87\", but the app does not contain a Bouncy Castle library that can verify ML-DSA-87 signatures, so updates cannot be verified and are not applied. " +
    "expo-updates adds Bouncy Castle only when the Gradle property $ML_DSA_87_GRADLE_PROPERTY is true, and another dependency may force a version of org.bouncycastle:bcprov-jdk18on older than $ML_DSA_87_MINIMUM_BOUNCY_CASTLE_VERSION. " +
    "Set $ML_DSA_87_GRADLE_PROPERTY=true in android/gradle.properties, make sure that org.bouncycastle:bcprov-jdk18on resolves to $ML_DSA_87_MINIMUM_BOUNCY_CASTLE_VERSION or later, then rebuild the app."

/**
 * Whether the app contains a Bouncy Castle that can verify ML-DSA-87 signatures.
 *
 * Bouncy Castle is an optional dependency: it is only in the app when the Gradle property
 * EX_UPDATES_ML_DSA_87_CODE_SIGNING is true. A missing class is a [LinkageError], not an
 * [Exception], so nothing may use [MLDSA87Certificate] before this returns true.
 */
internal fun isMLDSA87VerifierAvailable(): Boolean {
  return try {
    MLDSASigner()
    MLDSAParameters.ml_dsa_87 != null
  } catch (e: LinkageError) {
    false
  }
}

/**
 * A self-signed ML-DSA-87 code signing certificate, as specified by RFC 9881.
 *
 * Android's certificate and signature providers support ML-DSA only on the newest Android
 * versions, so this class parses the certificate and verifies signatures with Bouncy Castle's
 * lightweight API on every version. It doesn't register a security provider.
 *
 * Certificate chains aren't supported: the certificate must be the one embedded in the app.
 */
internal class MLDSA87Certificate private constructor(
  private val tbsCertificate: TBSCertificate,
  private val publicKey: MLDSAPublicKeyParameters
) {
  /**
   * Verifies a pure ML-DSA-87 signature with an empty context string. The signed message is
   * [signedBytes] itself, not a hash of it.
   */
  fun verifySignature(signedBytes: ByteArray, signature: ByteArray): Boolean {
    return verifyMLDSA87Signature(publicKey, signedBytes, signature)
  }

  fun expoProjectInformation(): ExpoProjectInformation? {
    return tbsCertificate.extensions
      ?.getExtension(ASN1ObjectIdentifier(EXPO_PROJECT_INFORMATION_OID))
      ?.extnValue
      ?.octets
      ?.let { CertificateChain.parseExpoProjectInformation(it.decodeToString()) }
  }

  companion object {
    // The extensions that may be critical. The basic constraints are among them because OpenSSL
    // marks them critical in a self-signed certificate. They have no effect on this certificate,
    // which signs updates and no other certificate.
    private val PROCESSED_CRITICAL_EXTENSION_OIDS = setOf(
      "2.5.29.15", // keyUsage
      "2.5.29.37", // extendedKeyUsage
      "2.5.29.19", // basicConstraints
      EXPO_PROJECT_INFORMATION_OID
    )

    /**
     * Parses the certificate and checks everything that makes it a valid code signing certificate:
     * the algorithms, the validity period, the self-signature, the critical extensions, and the
     * key usages.
     */
    fun createValidated(certificateString: String, now: Date = Date()): MLDSA87Certificate {
      val certificate = parseCertificate(certificateString)
      val tbsCertificate = certificate.tbsCertificate

      val subjectPublicKeyInfo = tbsCertificate.subjectPublicKeyInfo
      val publicKeyAlgorithm = subjectPublicKeyInfo.algorithm
      if (publicKeyAlgorithm.algorithm.id != ML_DSA_87_OID) {
        throw CertificateException(
          "The code signing certificate does not contain an ML-DSA-87 public key (its key algorithm is ${publicKeyAlgorithm.algorithm.id}), " +
            "but the code signing metadata sets alg to \"${CodeSigningAlgorithm.ML_DSA_87.algorithmName}\". " +
            "The certificate was probably generated for another algorithm. " +
            "Set alg to the algorithm of the certificate, or embed an ML-DSA-87 certificate, then rebuild the app."
        )
      }
      requireMLDSA87AlgorithmIdentifier(publicKeyAlgorithm, "public key algorithm")
      requireMLDSA87AlgorithmIdentifier(certificate.signatureAlgorithm, "signature algorithm")
      requireMLDSA87AlgorithmIdentifier(tbsCertificate.signature, "signature algorithm in the signed fields")

      val publicKeyData = subjectPublicKeyInfo.publicKeyData
      if (publicKeyData.padBits != 0 || publicKeyData.bytes.size != ML_DSA_87_PUBLIC_KEY_LENGTH) {
        throw CertificateException(
          "ML-DSA-87 code signing certificate is invalid: the public key must be $ML_DSA_87_PUBLIC_KEY_LENGTH bytes, found ${publicKeyData.bytes.size} bytes"
        )
      }
      val publicKey = MLDSAPublicKeyParameters(MLDSAParameters.ml_dsa_87, publicKeyData.octets)

      val notBefore = tbsCertificate.startDate.date
      val notAfter = tbsCertificate.endDate.date
      if (now.after(notAfter)) {
        throw CertificateExpiredException("Certificate expired at $notAfter (compared to $now)")
      }
      if (now.before(notBefore)) {
        throw CertificateNotYetValidException("Certificate not valid until $notBefore (compared to $now)")
      }

      if (tbsCertificate.issuer != tbsCertificate.subject) {
        throw CertificateException("Root certificate not self-signed")
      }
      // The signature covers the DER encoding of the signed fields. The certificate was parsed
      // from DER, so encoding them again gives back the signed bytes.
      val signedBytes = tbsCertificate.getEncoded(ASN1Encoding.DER)
      val certificateSignature = certificate.signature
      if (certificateSignature.padBits != 0 || !verifyMLDSA87Signature(publicKey, signedBytes, certificateSignature.octets)) {
        throw SignatureException("ML-DSA-87 code signing certificate is not signed by its own key")
      }

      requireNoUnprocessedCriticalExtension(tbsCertificate)
      if (!isCodeSigningCertificate(tbsCertificate)) {
        throw CertificateException("First certificate in chain is not a code signing certificate. Must have X509v3 Key Usage: Digital Signature and X509v3 Extended Key Usage: Code Signing")
      }

      return MLDSA87Certificate(tbsCertificate, publicKey)
    }

    private fun parseCertificate(certificateString: String): Certificate {
      val startIndex = certificateString.indexOf(PEM_CERTIFICATE_START_DELIMITER)
      val endIndex = certificateString.indexOf(PEM_CERTIFICATE_END_DELIMITER)
      if (startIndex == -1 || endIndex < startIndex) {
        throw CertificateException("Code signing certificate is not a PEM-encoded X.509 certificate")
      }
      // Only the first certificate would be used, so a second one is rejected instead of ignored.
      if (certificateString.indexOf(PEM_CERTIFICATE_START_DELIMITER, startIndex + PEM_CERTIFICATE_START_DELIMITER.length) != -1) {
        throw CertificateException(
          "Code signing certificate contains more than one certificate, but ML-DSA-87 code signing uses a single self-signed certificate. " +
            "The certificate file probably contains a certificate chain. " +
            "Embed a file with only the ML-DSA-87 code signing certificate, then rebuild the app."
        )
      }

      return try {
        val der = Base64.decode(
          certificateString.substring(startIndex + PEM_CERTIFICATE_START_DELIMITER.length, endIndex),
          Base64.DEFAULT
        )
        Certificate.getInstance(der)
      } catch (e: Exception) {
        throw CertificateException("Code signing certificate is not a valid X.509 certificate", e)
      }
    }

    /**
     * RFC 9881 requires the algorithm parameters to be absent. An explicit NULL is not allowed.
     */
    private fun requireMLDSA87AlgorithmIdentifier(algorithmIdentifier: AlgorithmIdentifier, description: String) {
      if (algorithmIdentifier.algorithm.id != ML_DSA_87_OID) {
        throw CertificateException(
          "ML-DSA-87 code signing certificate is invalid: its $description is ${algorithmIdentifier.algorithm.id}, expected ML-DSA-87 ($ML_DSA_87_OID)"
        )
      }
      if (algorithmIdentifier.parameters != null) {
        throw CertificateException("ML-DSA-87 code signing certificate is invalid: its $description must not have parameters")
      }
    }

    /**
     * RFC 5280 requires rejecting a certificate that has a critical extension that the verifier
     * does not process.
     */
    private fun requireNoUnprocessedCriticalExtension(tbsCertificate: TBSCertificate) {
      val unprocessedExtensionOIDs = tbsCertificate.extensions
        ?.criticalExtensionOIDs
        ?.map { it.id }
        ?.filterNot { it in PROCESSED_CRITICAL_EXTENSION_OIDS }
      if (!unprocessedExtensionOIDs.isNullOrEmpty()) {
        throw CertificateException(
          "ML-DSA-87 code signing certificate is invalid: it has a critical extension that expo-updates does not process (${unprocessedExtensionOIDs.joinToString()}), and such a certificate must be rejected. " +
            "The certificate was probably generated with extensions that are not needed for code signing. " +
            "Generate the certificate without that extension, or without marking it critical, then rebuild the app."
        )
      }
    }

    private fun isCodeSigningCertificate(tbsCertificate: TBSCertificate): Boolean {
      val extensions = tbsCertificate.extensions ?: return false
      val keyUsage = KeyUsage.fromExtensions(extensions) ?: return false
      val extendedKeyUsage = ExtendedKeyUsage.fromExtensions(extensions) ?: return false
      return keyUsage.hasUsages(KeyUsage.digitalSignature) && extendedKeyUsage.hasKeyPurposeId(KeyPurposeId.id_kp_codeSigning)
    }

    private fun verifyMLDSA87Signature(publicKey: MLDSAPublicKeyParameters, signedBytes: ByteArray, signature: ByteArray): Boolean {
      if (signature.size != ML_DSA_87_SIGNATURE_LENGTH) {
        return false
      }
      // Without ParametersWithContext, the signer uses an empty context string. It rejects the
      // pre-hash (HashML-DSA) parameter sets.
      return MLDSASigner().apply {
        init(false, publicKey)
        update(signedBytes, 0, signedBytes.size)
      }.verifySignature(signature)
    }
  }
}
