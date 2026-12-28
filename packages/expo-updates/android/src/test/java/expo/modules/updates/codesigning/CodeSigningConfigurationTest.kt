package expo.modules.updates.codesigning

import org.junit.Assert
import org.junit.Test

class CodeSigningConfigurationTest {
  @Test
  fun `separateCertificateChain handles end delimiter before begin delimiter`() {
    val cert = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----"
    val malformed = "-----END CERTIFICATE-----\n$cert"

    Assert.assertEquals(listOf(cert), CodeSigningConfiguration.separateCertificateChain(malformed))
    Assert.assertEquals(emptyList<String>(), CodeSigningConfiguration.separateCertificateChain("-----END CERTIFICATE-----"))
    Assert.assertEquals(emptyList<String>(), CodeSigningConfiguration.separateCertificateChain("-----BEGIN CERTIFICATE-----"))
  }
}
