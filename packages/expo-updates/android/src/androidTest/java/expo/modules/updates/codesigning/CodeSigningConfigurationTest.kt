package expo.modules.updates.codesigning

import androidx.test.internal.runner.junit4.AndroidJUnit4ClassRunner
import androidx.test.platform.app.InstrumentationRegistry
import expo.modules.structuredheaders.StructuredHeadersException
import expo.modules.updates.logging.UpdatesLogger
import org.junit.Test
import org.junit.runner.RunWith
import java.security.SignatureException
import java.security.cert.CertificateException
import kotlin.test.assertFailsWith
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@RunWith(AndroidJUnit4ClassRunner::class)
class CodeSigningConfigurationTest {
  private val logger = UpdatesLogger(InstrumentationRegistry.getInstrumentation().targetContext.filesDir)

  @Test
  fun test_separateCertificateChain() {
    val leafCert = getTestCertificate(TestCertificateType.CHAIN_LEAF)
    val intermediateCert = getTestCertificate(TestCertificateType.CHAIN_INTERMEDIATE)
    val rootCert = getTestCertificate(TestCertificateType.CHAIN_ROOT)

    val testCert = getTestCertificate(TestCertificateType.VALID)

    val chain1 = CodeSigningConfiguration.separateCertificateChain(leafCert)
    assertEquals(1, chain1.size)

    val chain2 = CodeSigningConfiguration.separateCertificateChain(
      leafCert + intermediateCert
    )
    assertEquals(2, chain2.size)

    val chain3 = CodeSigningConfiguration.separateCertificateChain(
      leafCert + intermediateCert + rootCert
    )
    assertEquals(3, chain3.size)

    val chainWithABunchOfNewlinesAndStuff = CodeSigningConfiguration.separateCertificateChain(
      testCert + "\n\n\n\n" + testCert
    )
    assertEquals(2, chainWithABunchOfNewlinesAndStuff.size)
  }

  @Test
  fun test_getAcceptSignatureHeader_CreatesSignatureHeaderDefaultValues() {
    val testCert = getTestCertificate(TestCertificateType.VALID)
    val configuration = CodeSigningConfiguration(testCert, mapOf(), false, false)
    val signatureHeader = configuration.getAcceptSignatureHeader()
    assertEquals("sig, keyid=\"root\", alg=\"rsa-v1_5-sha256\"", signatureHeader)
  }

  @Test
  fun test_getAcceptSignatureHeader_CreatesSignatureHeaderValuesFromConfig() {
    val testCert = getTestCertificate(TestCertificateType.VALID)
    val configuration = CodeSigningConfiguration(
      testCert,
      mapOf(
        CODE_SIGNING_METADATA_ALGORITHM_KEY to "rsa-v1_5-sha256",
        CODE_SIGNING_METADATA_KEY_ID_KEY to "test"
      ),
      includeManifestResponseCertificateChain = false,
      allowUnsignedManifests = false
    )
    val signatureHeader = configuration.getAcceptSignatureHeader()
    assertEquals("sig, keyid=\"test\", alg=\"rsa-v1_5-sha256\"", signatureHeader)
  }

  @Test
  fun test_getAcceptSignatureHeader_CreatesSignatureHeaderEscapedValues() {
    val testCert = getTestCertificate(TestCertificateType.VALID)
    val configuration = CodeSigningConfiguration(
      testCert,
      mapOf(
        CODE_SIGNING_METADATA_ALGORITHM_KEY to "rsa-v1_5-sha256",
        CODE_SIGNING_METADATA_KEY_ID_KEY to """test"hello\"""
      ),
      includeManifestResponseCertificateChain = false,
      allowUnsignedManifests = false
    )
    val signatureHeader = configuration.getAcceptSignatureHeader()
    assertEquals("""sig, keyid="test\"hello\\", alg="rsa-v1_5-sha256"""", signatureHeader)
  }

  @Test
  fun test_getAcceptSignatureHeader_ThrowsForNonAsciiKeyId() {
    val testCert = getTestCertificate(TestCertificateType.VALID)
    assertFailsWith<StructuredHeadersException> {
      CodeSigningConfiguration(
        testCert,
        mapOf(
          CODE_SIGNING_METADATA_KEY_ID_KEY to "key-é"
        ),
        includeManifestResponseCertificateChain = false,
        allowUnsignedManifests = false
      )
    }
  }

  @Test
  fun test_validateSignature_Valid() {
    val testCert = getTestCertificate(TestCertificateType.VALID)
    val codeSigningConfiguration = CodeSigningConfiguration(
      testCert,
      mapOf(),
      includeManifestResponseCertificateChain = false,
      allowUnsignedManifests = false
    )
    val signatureValidationResult = codeSigningConfiguration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodySignature, CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
    assertEquals(SignatureValidationResult(ValidationResult.VALID, null), signatureValidationResult)
  }

  @Test
  fun test_validateSignature_ReturnsFalseWhenSignatureIsInvalid() {
    val testCert = getTestCertificate(TestCertificateType.VALID)
    val codeSigningConfiguration = CodeSigningConfiguration(
      testCert,
      mapOf(),
      includeManifestResponseCertificateChain = false,
      allowUnsignedManifests = false
    )

    val signatureValidationResult = codeSigningConfiguration.validateSignature("sig=\"aGVsbG8=\"", CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
    assertEquals(SignatureValidationResult(ValidationResult.INVALID, null), signatureValidationResult)
  }

  @Test
  fun test_validateSignature_ThrowsWhenKeyDoesNotMatch() {
    val testCert = getTestCertificate(TestCertificateType.VALID)
    val codeSigningConfiguration = CodeSigningConfiguration(
      testCert,
      mapOf(
        CODE_SIGNING_METADATA_KEY_ID_KEY to "test"
      ),
      includeManifestResponseCertificateChain = false,
      allowUnsignedManifests = false
    )

    val exception = assertFailsWith(
      exceptionClass = Exception::class,
      block = {
        codeSigningConfiguration.validateSignature("sig=\"aGVsbG8=\", keyid=\"other\"", CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
      }
    )
    assertEquals("Key with keyid=other from signature not found in client configuration", exception.message)
  }

  @Test
  fun test_validateSignature_DoesNotUseChainInManifestResponseIfFlagIsFalse() {
    val testCert = getTestCertificate(TestCertificateType.VALID)

    val leafCert = getTestCertificate(TestCertificateType.CHAIN_LEAF)
    val intermediateCert = getTestCertificate(TestCertificateType.CHAIN_INTERMEDIATE)

    val codeSigningConfiguration = CodeSigningConfiguration(
      testCert,
      mapOf(),
      includeManifestResponseCertificateChain = false,
      allowUnsignedManifests = false
    )
    val signatureValidationResult = codeSigningConfiguration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodySignature, CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), leafCert + intermediateCert, logger)
    assertEquals(SignatureValidationResult(ValidationResult.VALID, null), signatureValidationResult)
  }

  @Test
  fun test_validateSignature_DoesUseChainInManifestResponseIfFlagIsTrue() {
    val leafCert = getTestCertificate(TestCertificateType.CHAIN_LEAF)
    val intermediateCert = getTestCertificate(TestCertificateType.CHAIN_INTERMEDIATE)
    val rootCert = getTestCertificate(TestCertificateType.CHAIN_ROOT)
    val codeSigningConfiguration = CodeSigningConfiguration(
      rootCert,
      mapOf(
        CODE_SIGNING_METADATA_KEY_ID_KEY to "ca-root"
      ),
      includeManifestResponseCertificateChain = true,
      allowUnsignedManifests = false
    )
    val signatureValidationResult = codeSigningConfiguration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodyValidChainLeafSignature, CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), leafCert + intermediateCert, logger)
    assertEquals(SignatureValidationResult(ValidationResult.VALID, ExpoProjectInformation(projectId = "285dc9ca-a25d-4f60-93be-36dc312266d7", scopeKey = "@test/app")), signatureValidationResult)
  }

  @Test
  fun test_validateSignature_AllowsUnsignedManifestIfAllowUnsignedFlagIsTrue() {
    val testCert = getTestCertificate(TestCertificateType.VALID)
    val codeSigningConfiguration = CodeSigningConfiguration(
      testCert,
      mapOf(
        CODE_SIGNING_METADATA_KEY_ID_KEY to "test"
      ),
      includeManifestResponseCertificateChain = false,
      allowUnsignedManifests = true
    )
    val signatureValidationResult = codeSigningConfiguration.validateSignature(null, CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
    assertEquals(SignatureValidationResult(ValidationResult.SKIPPED, null), signatureValidationResult)
  }

  @Test
  fun test_validateSignature_ChecksSignedManifestIfAllowUnsignedFlagIsTrueButSignatureIsProvided() {
    val testCert = getTestCertificate(TestCertificateType.VALID)
    val codeSigningConfiguration = CodeSigningConfiguration(
      testCert,
      mapOf(),
      includeManifestResponseCertificateChain = false,
      allowUnsignedManifests = true
    )
    val signatureValidationResult = codeSigningConfiguration.validateSignature("sig=\"aGVsbG8=\"", CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
    assertEquals(SignatureValidationResult(ValidationResult.INVALID, null), signatureValidationResult)
  }

  private fun createMLDSA87Configuration(
    certificateType: TestCertificateType,
    algorithmName: String = "ml-dsa-87"
  ): CodeSigningConfiguration {
    return CodeSigningConfiguration(
      getTestCertificate(certificateType),
      mapOf(
        CODE_SIGNING_METADATA_ALGORITHM_KEY to algorithmName,
        CODE_SIGNING_METADATA_KEY_ID_KEY to "test"
      ),
      includeManifestResponseCertificateChain = false,
      allowUnsignedManifests = false
    )
  }

  @Test
  fun test_getAcceptSignatureHeader_MLDSA87() {
    val configuration = createMLDSA87Configuration(TestCertificateType.MLDSA87_VALID)
    assertEquals("sig, keyid=\"test\", alg=\"ml-dsa-87\"", configuration.getAcceptSignatureHeader())
  }

  @Test
  fun test_validateSignature_MLDSA87_Valid() {
    val configuration = createMLDSA87Configuration(TestCertificateType.MLDSA87_VALID)
    val signatureValidationResult = configuration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature, CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
    assertEquals(SignatureValidationResult(ValidationResult.VALID, null), signatureValidationResult)
  }

  @Test
  fun test_validateSignature_MLDSA87_ValidForCertificateAndSignatureFromOpenSSL() {
    val configuration = createMLDSA87Configuration(TestCertificateType.MLDSA87_OPENSSL)
    val signatureValidationResult = configuration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87OpenSSLSignature, CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
    assertEquals(SignatureValidationResult(ValidationResult.VALID, null), signatureValidationResult)
  }

  @Test
  fun test_validateSignature_MLDSA87_ReturnsExpoProjectInformation() {
    val configuration = createMLDSA87Configuration(TestCertificateType.MLDSA87_EXPO_PROJECT_INFORMATION)
    val signatureValidationResult = configuration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87OpenSSLSignature, CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
    assertEquals(SignatureValidationResult(ValidationResult.VALID, ExpoProjectInformation(projectId = "285dc9ca-a25d-4f60-93be-36dc312266d7", scopeKey = "@test/app")), signatureValidationResult)
  }

  @Test
  fun test_validateSignature_MLDSA87_ReturnsFalseWhenBodyIsChanged() {
    val configuration = createMLDSA87Configuration(TestCertificateType.MLDSA87_VALID)
    val signatureValidationResult = configuration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature, CertificateFixtures.testExpoUpdatesManifestBodyIncorrectProjectId.toByteArray(), null, logger)
    assertEquals(SignatureValidationResult(ValidationResult.INVALID, null), signatureValidationResult)
  }

  @Test
  fun test_validateSignature_MLDSA87_ReturnsFalseWhenSignatureIsFromAnotherKey() {
    val configuration = createMLDSA87Configuration(TestCertificateType.MLDSA87_VALID)
    val signatureValidationResult = configuration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87OpenSSLSignature, CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
    assertEquals(SignatureValidationResult(ValidationResult.INVALID, null), signatureValidationResult)
  }

  @Test
  fun test_validateSignature_MLDSA87_ThrowsWhenCertificateIsExpired() {
    val configuration = createMLDSA87Configuration(TestCertificateType.MLDSA87_VALIDITY_EXPIRED)
    val exception = assertFailsWith(
      exceptionClass = CertificateException::class,
      block = {
        configuration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature, CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
      }
    )
    assertTrue { exception.message!!.contains("Certificate expired at") }
  }

  @Test
  fun test_validateSignature_MLDSA87_ThrowsWhenCertificateSignatureIsInvalid() {
    val configuration = createMLDSA87Configuration(TestCertificateType.MLDSA87_SIGNATURE_INVALID)
    assertFailsWith(
      exceptionClass = SignatureException::class,
      block = {
        configuration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature, CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
      }
    )
  }

  @Test
  fun test_validateSignature_MLDSA87_ThrowsWhenCertificateIsNotCodeSigning() {
    for (certificateType in listOf(TestCertificateType.MLDSA87_NO_KEY_USAGE, TestCertificateType.MLDSA87_NOT_CODE_SIGNING_EXTENDED_USAGE)) {
      val configuration = createMLDSA87Configuration(certificateType)
      val exception = assertFailsWith(
        exceptionClass = CertificateException::class,
        block = {
          configuration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87OpenSSLSignature, CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
        }
      )
      assertEquals("First certificate in chain is not a code signing certificate. Must have X509v3 Key Usage: Digital Signature and X509v3 Extended Key Usage: Code Signing", exception.message)
    }
  }

  @Test
  fun test_validateSignature_ThrowsWhenAlgorithmIsRSAAndCertificateIsMLDSA87() {
    val configuration = createMLDSA87Configuration(TestCertificateType.MLDSA87_VALID, "rsa-v1_5-sha256")
    val exception = assertFailsWith(
      exceptionClass = CertificateException::class,
      block = {
        configuration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodyMLDSA87Signature, CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
      }
    )
    assertTrue { exception.message!!.startsWith("The code signing certificate contains an ML-DSA-87 public key, but the code signing metadata sets alg to \"rsa-v1_5-sha256\"") }
  }

  @Test
  fun test_validateSignature_ThrowsWhenAlgorithmIsMLDSA87AndCertificateIsRSA() {
    val configuration = createMLDSA87Configuration(TestCertificateType.VALID)
    val exception = assertFailsWith(
      exceptionClass = CertificateException::class,
      block = {
        configuration.validateSignature(CertificateFixtures.testExpoUpdatesManifestBodySignature + ", keyid=\"test\"", CertificateFixtures.testExpoUpdatesManifestBody.toByteArray(), null, logger)
      }
    )
    assertTrue { exception.message!!.startsWith("The code signing certificate does not contain an ML-DSA-87 public key (its key algorithm is 1.2.840.113549.1.1.1)") }
  }
}
