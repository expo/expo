package expo.modules.updates

import android.net.Uri
import expo.modules.updates.codesigning.TestCertificateType
import expo.modules.updates.codesigning.getTestCertificate
import expo.modules.updates.logging.UpdatesLogger
import expo.modules.updatesinterface.UpdatesLogEntryListener
import expo.modules.updatesinterface.UpdatesLogEntryListenerRegistry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.util.Collections

@RunWith(RobolectricTestRunner::class)
class UpdatesControllerTest {
  @get:Rule
  val temporaryFolder = TemporaryFolder()

  private lateinit var logger: UpdatesLogger
  private val invalidConfigurationEntries: MutableList<Map<String, Any>> = Collections.synchronizedList(mutableListOf())
  private val listener = UpdatesLogEntryListener { entry ->
    if (entry["key"] == "config.disabledInvalidConfiguration") {
      invalidConfigurationEntries.add(entry)
    }
  }

  @Before
  fun setUp() {
    logger = UpdatesLogger(temporaryFolder.newFolder())
    UpdatesLogEntryListenerRegistry.add(listener)
  }

  @After
  fun tearDown() {
    UpdatesLogEntryListenerRegistry.remove(listener)
  }

  private fun createConfiguration(codeSigningValues: Map<String, Any>): UpdatesConfiguration {
    return UpdatesConfiguration(
      context = null,
      overrideMap = mapOf(
        UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY to Uri.parse("https://example.com/manifest"),
        UpdatesConfiguration.UPDATES_CONFIGURATION_RUNTIME_VERSION_KEY to "1.0.0"
      ) + codeSigningValues,
      disableAntiBrickingMeasures = false,
      configOverride = null
    )
  }

  private fun createCodeSigningValues(
    certificateType: TestCertificateType,
    algorithmName: String,
    allowUnsignedManifests: Boolean = false
  ): Map<String, Any> {
    return mapOf(
      UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_CERTIFICATE to getTestCertificate(certificateType),
      UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_METADATA to mapOf("keyid" to "test", "alg" to algorithmName),
      UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_ALLOW_UNSIGNED_MANIFESTS to allowUnsignedManifests
    )
  }

  @Test
  fun `hasValidCodeSigningConfiguration is true without code signing`() {
    assertTrue(UpdatesController.hasValidCodeSigningConfiguration(createConfiguration(emptyMap()), logger))
    assertEquals(emptyList<Map<String, Any>>(), invalidConfigurationEntries)
  }

  @Test
  fun `rejects signing metadata without a usable certificate`() {
    val values = createCodeSigningValues(TestCertificateType.MLDSA87_VALID, "ml-dsa-87")
    val key = UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_CERTIFICATE
    for (invalid in listOf(values - key, values + (key to "  "))) {
      assertFalse(UpdatesController.hasValidCodeSigningConfiguration(createConfiguration(invalid), logger))
    }
  }

  @Test
  fun `only RSA certificates can use the default signing algorithm`() {
    val certificate = UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_CERTIFICATE
    val metadata = UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_METADATA
    val mlDsaCertificate = getTestCertificate(TestCertificateType.MLDSA87_VALID)
    val rsaCertificate = getTestCertificate(TestCertificateType.RSA_WITH_MLDSA87_OBJECT_IDENTIFIER_EXTENSION)
    for (values in listOf(emptyMap(), mapOf(metadata to mapOf("keyid" to "main")))) {
      val mlDsa = createConfiguration(values + (certificate to mlDsaCertificate))
      assertFalse(UpdatesController.hasValidCodeSigningConfiguration(mlDsa, logger))

      val rsa = createConfiguration(values + (certificate to rsaCertificate))
      assertTrue(UpdatesController.hasValidCodeSigningConfiguration(rsa, logger))
    }
  }

  @Test
  fun `hasValidCodeSigningConfiguration is true for valid code signing`() {
    val codeSigningValues = listOf(
      createCodeSigningValues(TestCertificateType.VALID, "rsa-v1_5-sha256"),
      createCodeSigningValues(TestCertificateType.MLDSA87_VALID, "ml-dsa-87"),
      // Expo Go allows unsigned manifests with its RSA certificate
      createCodeSigningValues(TestCertificateType.VALID, "rsa-v1_5-sha256", allowUnsignedManifests = true)
    )
    for (values in codeSigningValues) {
      assertTrue(UpdatesController.hasValidCodeSigningConfiguration(createConfiguration(values), logger))
    }
    assertEquals(emptyList<Map<String, Any>>(), invalidConfigurationEntries)
  }

  @Test
  fun `hasValidCodeSigningConfiguration is false and logs the cause once for an unknown algorithm`() {
    val configuration = createConfiguration(createCodeSigningValues(TestCertificateType.VALID, "unknown-algorithm"))

    assertFalse(UpdatesController.hasValidCodeSigningConfiguration(configuration, logger))

    assertEquals(1, invalidConfigurationEntries.size)
    val entry = invalidConfigurationEntries.first()
    assertEquals("warn", entry["level"])
    assertEquals(
      mapOf("reason" to "codeSigningConfigurationInvalid", "cause" to "Invalid code signing algorithm name: unknown-algorithm"),
      entry["values"]
    )
    assertEquals(
      "The expo-updates system is disabled due to an invalid configuration: Invalid code signing algorithm name: unknown-algorithm",
      entry["message"]
    )
  }

  @Test
  fun `hasValidCodeSigningConfiguration is false when ML-DSA-87 allows unsigned manifests`() {
    val configuration = createConfiguration(
      createCodeSigningValues(TestCertificateType.MLDSA87_VALID, "ml-dsa-87", allowUnsignedManifests = true)
    )

    assertFalse(UpdatesController.hasValidCodeSigningConfiguration(configuration, logger))

    assertEquals(1, invalidConfigurationEntries.size)
    val values = invalidConfigurationEntries.first()["values"] as Map<*, *>
    assertEquals("codeSigningConfigurationInvalid", values["reason"])
    assertTrue((values["cause"] as String).contains("codeSigningAllowUnsignedManifests"))
  }
}
