package expo.modules.updates.codesigning

import android.util.Base64
import expo.modules.updates.logging.UpdatesLogger
import expo.modules.updatesinterface.UpdatesLogEntryListener
import expo.modules.updatesinterface.UpdatesLogEntryListenerRegistry
import org.bouncycastle.asn1.ASN1ObjectIdentifier
import org.bouncycastle.asn1.ASN1Sequence
import org.bouncycastle.asn1.DERNull
import org.bouncycastle.asn1.DERSequence
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.security.SignatureException
import java.security.cert.CertificateException
import java.security.cert.CertificateExpiredException
import java.security.cert.CertificateNotYetValidException
import java.util.Collections
import java.util.Date
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

private const val NOT_CODE_SIGNING_CERTIFICATE_MESSAGE =
  "First certificate in chain is not a code signing certificate. Must have X509v3 Key Usage: Digital Signature and X509v3 Extended Key Usage: Code Signing"

@RunWith(RobolectricTestRunner::class)
class MLDSA87CodeSigningTest {
  @get:Rule
  val temporaryFolder = TemporaryFolder()
  private lateinit var logger: UpdatesLogger

  private val manifestBody = CertificateFixtures.testExpoUpdatesManifestBody.toByteArray()

  @Before
  fun setup() {
    logger = UpdatesLogger(temporaryFolder.newFolder())
  }

  private fun createConfiguration(
    certificateType: TestCertificateType,
    algorithmName: String? = "ml-dsa-87",
    includeManifestResponseCertificateChain: Boolean = false,
    allowUnsignedManifests: Boolean = false
  ): CodeSigningConfiguration {
    return CodeSigningConfiguration(
      getTestCertificate(certificateType),
      listOfNotNull(
        algorithmName?.let { CODE_SIGNING_METADATA_ALGORITHM_KEY to it },
        CODE_SIGNING_METADATA_KEY_ID_KEY to "test"
      ).toMap(),
      includeManifestResponseCertificateChain,
      allowUnsignedManifests
    )
  }

  private fun validate(
    configuration: CodeSigningConfiguration,
    signature: String,
    body: ByteArray = manifestBody
  ): SignatureValidationResult {
    return configuration.validateSignature(signature, body, null, logger)
  }

  @Test
  fun testParseFromString_ParsesMLDSA87() {
    assertEquals(CodeSigningAlgorithm.ML_DSA_87, CodeSigningAlgorithm.parseFromString("ml-dsa-87"))
  }

  @Test
  fun testParseSignatureHeader_ParsesMLDSA87Algorithm() {
    val signatureHeaderInfo = SignatureHeaderInfo.parseSignatureHeader(CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature)
    assertEquals("test", signatureHeaderInfo.keyId)
    assertEquals(CodeSigningAlgorithm.ML_DSA_87, signatureHeaderInfo.algorithm)
    assertEquals(4627, Base64.decode(signatureHeaderInfo.signature, Base64.DEFAULT).size)
  }

  @Test
  fun testGetAcceptSignatureHeader_UsesMLDSA87Algorithm() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_VALID)
    assertEquals("sig, keyid=\"test\", alg=\"ml-dsa-87\"", configuration.getAcceptSignatureHeader())
  }

  @Test
  fun testValidateSignature_Valid() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_VALID)
    val result = validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature)
    assertEquals(SignatureValidationResult(ValidationResult.VALID, null), result)
  }

  @Test
  fun testValidateSignature_ValidForCertificateAndSignatureFromOpenSSL() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_OPENSSL)
    val result = validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87OpenSSLSignature)
    assertEquals(SignatureValidationResult(ValidationResult.VALID, null), result)
  }

  @Test
  fun testValidateSignature_ReturnsExpoProjectInformation() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_EXPO_PROJECT_INFORMATION)
    val result = validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87OpenSSLSignature)
    assertEquals(
      SignatureValidationResult(
        ValidationResult.VALID,
        ExpoProjectInformation(projectId = "285dc9ca-a25d-4f60-93be-36dc312266d7", scopeKey = "@test/app")
      ),
      result
    )
  }

  @Test
  fun testValidateSignature_InvalidWhenBodyIsChanged() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_VALID)
    val changedBody = manifestBody.copyOf().also { it[0] = (it[0] + 1).toByte() }
    val result = validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature, changedBody)
    assertEquals(SignatureValidationResult(ValidationResult.INVALID, null), result)
  }

  @Test
  fun testValidateSignature_InvalidWhenSignatureIsFromAnotherKey() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_VALID)
    val result = validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87OpenSSLSignature)
    assertEquals(SignatureValidationResult(ValidationResult.INVALID, null), result)
  }

  @Test
  fun testValidateSignature_InvalidWhenSignatureHasWrongLength() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_VALID)
    val result = validate(configuration, "sig=\"aGVsbG8=\", keyid=\"test\", alg=\"ml-dsa-87\"")
    assertEquals(SignatureValidationResult(ValidationResult.INVALID, null), result)
  }

  @Test
  fun testValidateSignature_ThrowsWhenSignatureHeaderHasAnotherAlgorithm() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_VALID)
    val signatureWithRSAAlgorithm = CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature
      .replace("alg=\"ml-dsa-87\"", "alg=\"rsa-v1_5-sha256\"")
    val exception = assertFailsWith<Exception> {
      validate(configuration, signatureWithRSAAlgorithm)
    }
    assertEquals(
      "The expo-signature header must have alg=\"ml-dsa-87\", because code signing is configured with that algorithm, but it has alg=\"rsa-v1_5-sha256\". " +
        "The update was probably signed with another algorithm. " +
        "Sign updates with the ML-DSA-87 key and send alg=\"ml-dsa-87\" in the expo-signature header.",
      exception.message
    )
  }

  @Test
  fun testValidateSignature_ThrowsWhenSignatureHeaderHasNoAlgorithm() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_VALID)
    val signatureWithoutAlgorithm = CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature
      .replace(", alg=\"ml-dsa-87\"", "")
    assertFalse(signatureWithoutAlgorithm.contains("alg="))
    val exception = assertFailsWith<Exception> {
      validate(configuration, signatureWithoutAlgorithm)
    }
    assertEquals(
      "The expo-signature header must have alg=\"ml-dsa-87\", because code signing is configured with that algorithm, but it has no alg. " +
        "The update was probably signed with another algorithm. " +
        "Sign updates with the ML-DSA-87 key and send alg=\"ml-dsa-87\" in the expo-signature header.",
      exception.message
    )
  }

  @Test
  fun testValidateSignature_RSAOnlyWarnsWhenSignatureHeaderHasAnotherAlgorithm() {
    val configuration = createConfiguration(TestCertificateType.VALID, "rsa-v1_5-sha256")
    val warnings: MutableList<Map<String, Any>> = Collections.synchronizedList(mutableListOf())
    val listener = UpdatesLogEntryListener { entry ->
      if (entry["key"] == "system.codeSigningAlgorithmMismatch") {
        warnings.add(entry)
      }
    }
    UpdatesLogEntryListenerRegistry.add(listener)
    val result = try {
      validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodySignature + ", keyid=\"test\", alg=\"ml-dsa-87\"")
    } finally {
      UpdatesLogEntryListenerRegistry.remove(listener)
    }
    assertEquals(SignatureValidationResult(ValidationResult.VALID, null), result)
    assertEquals(listOf("warn"), warnings.map { it["level"] })
  }

  @Test
  fun testValidateSignature_ThrowsWhenKeyDoesNotMatch() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_VALID)
    val exception = assertFailsWith<Exception> {
      validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature.replace("keyid=\"test\"", "keyid=\"other\""))
    }
    assertEquals("Key with keyid=other from signature not found in client configuration", exception.message)
  }

  @Test
  fun testValidateSignature_ThrowsWhenCertificateIsExpired() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_VALIDITY_EXPIRED)
    val exception = assertFailsWith<CertificateExpiredException> {
      validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature)
    }
    assertTrue { exception.message!!.contains("Certificate expired at") }
  }

  @Test
  fun testCreateValidated_ThrowsWhenCertificateIsNotYetValid() {
    val exception = assertFailsWith<CertificateNotYetValidException> {
      MLDSA87Certificate.createValidated(getTestCertificate(TestCertificateType.MLDSA87_VALID), Date(0))
    }
    assertTrue { exception.message!!.contains("Certificate not valid until") }
  }

  @Test
  fun testValidateSignature_ThrowsWhenCertificateSignatureIsInvalid() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_SIGNATURE_INVALID)
    val exception = assertFailsWith<SignatureException> {
      validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature)
    }
    assertEquals("ML-DSA-87 code signing certificate is not signed by its own key", exception.message)
  }

  @Test
  fun testValidateSignature_ThrowsWhenCertificateHasNoCodeSigningExtendedKeyUsage() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_NOT_CODE_SIGNING_EXTENDED_USAGE)
    val exception = assertFailsWith<CertificateException> {
      validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87OpenSSLSignature)
    }
    assertEquals(NOT_CODE_SIGNING_CERTIFICATE_MESSAGE, exception.message)
  }

  @Test
  fun testValidateSignature_ThrowsWhenCertificateHasNoKeyUsage() {
    val configuration = createConfiguration(TestCertificateType.MLDSA87_NO_KEY_USAGE)
    val exception = assertFailsWith<CertificateException> {
      validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87OpenSSLSignature)
    }
    assertEquals(NOT_CODE_SIGNING_CERTIFICATE_MESSAGE, exception.message)
  }

  @Test
  fun testValidateSignature_ThrowsWhenAlgorithmIsRSAAndCertificateIsMLDSA87() {
    // null means that alg is not set, which defaults to RSA
    for (algorithmName in listOf("rsa-v1_5-sha256", null)) {
      val configuration = createConfiguration(TestCertificateType.MLDSA87_VALID, algorithmName)
      val exception = assertFailsWith<CertificateException> {
        validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature)
      }
      assertEquals(
        "The code signing certificate contains an ML-DSA-87 public key, but the code signing metadata sets alg to \"rsa-v1_5-sha256\" (the default when alg is not set). " +
          "The certificate was probably replaced without updating alg. " +
          "Set alg to \"ml-dsa-87\", or embed an RSA certificate, then rebuild the app.",
        exception.message
      )
      // The error of the RSA validation that failed first
      assertNotNull(exception.cause)
    }
  }

  @Test
  fun testValidateSignature_ThrowsWhenAlgorithmIsMLDSA87AndCertificateIsRSA() {
    val configuration = createConfiguration(TestCertificateType.VALID)
    val exception = assertFailsWith<CertificateException> {
      validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodySignature + ", keyid=\"test\", alg=\"ml-dsa-87\"")
    }
    assertEquals(
      "The code signing certificate does not contain an ML-DSA-87 public key (its key algorithm is 1.2.840.113549.1.1.1), " +
        "but the code signing metadata sets alg to \"ml-dsa-87\". " +
        "The certificate was probably generated for another algorithm. " +
        "Set alg to the algorithm of the certificate, or embed an ML-DSA-87 certificate, then rebuild the app.",
      exception.message
    )
  }

  @Test
  fun testValidateSignature_RSAStillValidWithRSAAlgorithm() {
    val configuration = createConfiguration(TestCertificateType.VALID, "rsa-v1_5-sha256")
    val result = validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodySignature + ", keyid=\"test\"")
    assertEquals(SignatureValidationResult(ValidationResult.VALID, null), result)
  }

  @Test
  fun testValidateSignature_RSAValidWhenCertificateHasMLDSA87ObjectIdentifierInExtension() {
    val certificate = getTestCertificate(TestCertificateType.RSA_WITH_MLDSA87_OBJECT_IDENTIFIER_EXTENSION)
    assertTrue(CodeSigningConfiguration.namesMLDSA87Algorithm(certificate))

    // null means that alg is not set, which defaults to RSA
    for (algorithmName in listOf("rsa-v1_5-sha256", null)) {
      val configuration = createConfiguration(TestCertificateType.RSA_WITH_MLDSA87_OBJECT_IDENTIFIER_EXTENSION, algorithmName)
      val result = validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodySignature + ", keyid=\"test\"")
      assertEquals(SignatureValidationResult(ValidationResult.VALID, null), result)
    }
  }

  @Test
  fun testConstructor_ThrowsWhenAlgorithmIsMLDSA87AndCertificateChainIsIncluded() {
    // The certificate chain is reported first when both options are set.
    for (allowUnsignedManifests in listOf(false, true)) {
      val exception = assertFailsWith<Exception> {
        createConfiguration(
          TestCertificateType.MLDSA87_VALID,
          includeManifestResponseCertificateChain = true,
          allowUnsignedManifests = allowUnsignedManifests
        )
      }
      assertEquals(
        "Code signing is configured with the algorithm \"ml-dsa-87\" and with codeSigningIncludeManifestResponseCertificateChain, which cannot be combined: a certificate chain in the manifest response is verified with RSA whatever the algorithm is. " +
          "That option is only for RSA development certificates, such as those of Expo Go. " +
          "Turn off codeSigningIncludeManifestResponseCertificateChain (expo.modules.updates.CODE_SIGNING_INCLUDE_MANIFEST_RESPONSE_CERTIFICATE_CHAIN in AndroidManifest.xml), or configure code signing with an RSA certificate, then rebuild the app.",
        exception.message
      )
    }
  }

  @Test
  fun testConstructor_ThrowsWhenAlgorithmIsMLDSA87AndUnsignedManifestsAreAllowed() {
    val exception = assertFailsWith<Exception> {
      createConfiguration(TestCertificateType.MLDSA87_VALID, allowUnsignedManifests = true)
    }
    assertEquals(
      "Code signing is configured with the algorithm \"ml-dsa-87\" and with codeSigningAllowUnsignedManifests, which cannot be combined: an update without a signature would be accepted. " +
        "That option is only for RSA development certificates, such as those of Expo Go. " +
        "Turn off codeSigningAllowUnsignedManifests (expo.modules.updates.CODE_SIGNING_ALLOW_UNSIGNED_MANIFESTS in AndroidManifest.xml), or configure code signing with an RSA certificate, then rebuild the app.",
      exception.message
    )
  }

  @Test
  fun testRSA_AllowsCertificateChainAndUnsignedManifests() {
    // null means that alg is not set, which defaults to RSA
    for (algorithmName in listOf("rsa-v1_5-sha256", null)) {
      val configuration = createConfiguration(
        TestCertificateType.CHAIN_ROOT,
        algorithmName,
        includeManifestResponseCertificateChain = true,
        allowUnsignedManifests = true
      )
      val result = configuration.validateSignature(null, manifestBody, null, logger)
      assertEquals(SignatureValidationResult(ValidationResult.SKIPPED, null), result)
    }
  }

  @Test
  fun testCreateValidated_ThrowsWhenSignatureAlgorithmHasNullParameters() {
    // RFC 9881 requires the parameters to be absent. Replace the signature algorithm, the second
    // of the three certificate fields, with one that has an explicit NULL.
    val certificate = ASN1Sequence.getInstance(decodePEM(getTestCertificate(TestCertificateType.MLDSA87_VALID)))
    val signatureAlgorithmWithNull = DERSequence(arrayOf(ASN1ObjectIdentifier("2.16.840.1.101.3.4.3.19"), DERNull.INSTANCE))
    val changedCertificate = DERSequence(arrayOf(certificate.getObjectAt(0), signatureAlgorithmWithNull, certificate.getObjectAt(2)))

    val exception = assertFailsWith<CertificateException> {
      MLDSA87Certificate.createValidated(encodePEM(changedCertificate.encoded))
    }
    assertEquals("ML-DSA-87 code signing certificate is invalid: its signature algorithm must not have parameters", exception.message)
  }

  @Test
  fun testCreateValidated_ThrowsWhenCertificateIsNotPEM() {
    val exception = assertFailsWith<CertificateException> {
      MLDSA87Certificate.createValidated("not a certificate")
    }
    assertEquals("Code signing certificate is not a PEM-encoded X.509 certificate", exception.message)
  }

  @Test
  fun testCreateValidated_ThrowsWhenThereIsMoreThanOneCertificate() {
    val exception = assertFailsWith<CertificateException> {
      MLDSA87Certificate.createValidated(
        getTestCertificate(TestCertificateType.MLDSA87_VALID) + getTestCertificate(TestCertificateType.MLDSA87_OPENSSL)
      )
    }
    assertEquals(
      "Code signing certificate contains more than one certificate, but ML-DSA-87 code signing uses a single self-signed certificate. " +
        "The certificate file probably contains a certificate chain. " +
        "Embed a file with only the ML-DSA-87 code signing certificate, then rebuild the app.",
      exception.message
    )
  }

  @Test
  fun testCreateValidated_ThrowsWhenCertificateHasUnknownCriticalExtension() {
    val exception = assertFailsWith<CertificateException> {
      MLDSA87Certificate.createValidated(getTestCertificate(TestCertificateType.MLDSA87_UNKNOWN_CRITICAL_EXTENSION))
    }
    assertEquals(
      "ML-DSA-87 code signing certificate is invalid: it has a critical extension that expo-updates does not process (1.2.3.4), and such a certificate must be rejected. " +
        "The certificate was probably generated with extensions that are not needed for code signing. " +
        "Generate the certificate without that extension, or without marking it critical, then rebuild the app.",
      exception.message
    )
  }

  @Test
  fun testIsMLDSA87VerifierAvailable_TrueWithBouncyCastle() {
    assertTrue(isMLDSA87VerifierAvailable())
  }

  @Test
  fun testConstructor_ThrowsWhenAlgorithmIsMLDSA87AndVerifierIsUnavailable() {
    val exception = assertFailsWith<Exception> {
      CodeSigningConfiguration(
        getTestCertificate(TestCertificateType.MLDSA87_VALID),
        mapOf(CODE_SIGNING_METADATA_ALGORITHM_KEY to "ml-dsa-87", CODE_SIGNING_METADATA_KEY_ID_KEY to "test"),
        includeManifestResponseCertificateChain = false,
        allowUnsignedManifests = false,
        isMLDSA87VerifierAvailable = { false }
      )
    }
    assertEquals(
      "Code signing is configured with the algorithm \"ml-dsa-87\", but the app does not contain a Bouncy Castle library that can verify ML-DSA-87 signatures, so updates cannot be verified and are not applied. " +
        "expo-updates adds Bouncy Castle only when the Gradle property EX_UPDATES_ML_DSA_87_CODE_SIGNING is true, and another dependency may force a version of org.bouncycastle:bcprov-jdk18on older than 1.84. " +
        "Set EX_UPDATES_ML_DSA_87_CODE_SIGNING=true in android/gradle.properties, make sure that org.bouncycastle:bcprov-jdk18on resolves to 1.84 or later, then rebuild the app.",
      exception.message
    )
  }

  @Test
  fun testRSA_DoesNotLookForMLDSA87Verifier() {
    // null means that alg is not set, which defaults to RSA
    for (algorithmName in listOf("rsa-v1_5-sha256", null)) {
      val configuration = CodeSigningConfiguration(
        getTestCertificate(TestCertificateType.VALID),
        listOfNotNull(
          algorithmName?.let { CODE_SIGNING_METADATA_ALGORITHM_KEY to it },
          CODE_SIGNING_METADATA_KEY_ID_KEY to "test"
        ).toMap(),
        includeManifestResponseCertificateChain = false,
        allowUnsignedManifests = false,
        isMLDSA87VerifierAvailable = { throw AssertionError("An RSA configuration must not look for Bouncy Castle") }
      )
      val result = validate(configuration, CertificateFixtures.testExpoUpdatesManifestBodySignature + ", keyid=\"test\"")
      assertEquals(SignatureValidationResult(ValidationResult.VALID, null), result)
    }
  }

  @Test
  fun testNamesMLDSA87Algorithm() {
    assertTrue(CodeSigningConfiguration.namesMLDSA87Algorithm(getTestCertificate(TestCertificateType.MLDSA87_VALID)))
    assertTrue(CodeSigningConfiguration.namesMLDSA87Algorithm(getTestCertificate(TestCertificateType.MLDSA87_OPENSSL)))
    assertFalse(CodeSigningConfiguration.namesMLDSA87Algorithm(getTestCertificate(TestCertificateType.VALID)))
    assertFalse(CodeSigningConfiguration.namesMLDSA87Algorithm("not a certificate"))
    assertFalse(
      CodeSigningConfiguration.namesMLDSA87Algorithm("-----BEGIN CERTIFICATE-----\n!\n-----END CERTIFICATE-----")
    )
  }

  @Test
  fun testCreateValidated_ValidCertificateHasNoExpoProjectInformation() {
    val certificate = MLDSA87Certificate.createValidated(getTestCertificate(TestCertificateType.MLDSA87_VALID))
    assertNull(certificate.expoProjectInformation())
  }

  private fun decodePEM(pem: String): ByteArray {
    return Base64.decode(
      pem.replace("-----BEGIN CERTIFICATE-----", "").replace("-----END CERTIFICATE-----", ""),
      Base64.DEFAULT
    )
  }

  private fun encodePEM(der: ByteArray): String {
    return "-----BEGIN CERTIFICATE-----\n${Base64.encodeToString(der, Base64.DEFAULT)}-----END CERTIFICATE-----\n"
  }
}
