package expo.modules.securestore

import android.os.Build
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.InputStream
import java.io.OutputStream
import java.security.Key
import java.security.KeyStore
import java.security.KeyStoreSpi
import java.security.cert.Certificate
import java.util.Collections
import java.util.Date
import java.util.Enumeration

private const val ALIAS = "alias"

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [Build.VERSION_CODES.R])
class SecureStoreKeyLookupTest {
  @Test
  fun `finds the key after the Keystore daemon restarts`() {
    val spi = KeystoreDaemonClientSpi()
    val keyStore = TestKeyStore(spi).apply { load(null) }

    spi.stopDaemon()
    spi.startDaemon()

    assertTrue(keyStoreContainsKey(keyStore, ALIAS))
    assertFalse(keyStoreContainsKey(keyStore, "other"))
  }

  @Test
  fun `finds the key when the Keystore daemon starts after a lookup that failed`() {
    val spi = KeystoreDaemonClientSpi()
    val keyStore = TestKeyStore(spi).apply { load(null) }

    spi.stopDaemon()
    assertThrows(NullPointerException::class.java) { keyStoreContainsKey(keyStore, ALIAS) }
    spi.startDaemon()

    assertTrue(keyStoreContainsKey(keyStore, ALIAS))
  }
}

/**
 * Behaves like `AndroidKeyStoreSpi` on Android 11 and lower.
 * `load` connects to the Keystore daemon that runs at that moment.
 * `containsAlias` returns false for every alias when that daemon is gone, and throws when `load` found no daemon.
 */
private class KeystoreDaemonClientSpi : KeyStoreSpi() {
  private var daemon: Any? = Any()
  private var connection: Any? = null

  fun stopDaemon() {
    daemon = null
  }

  fun startDaemon() {
    daemon = Any()
  }

  override fun engineLoad(stream: InputStream?, password: CharArray?) {
    connection = daemon
  }

  override fun engineContainsAlias(alias: String?): Boolean {
    val connection = connection ?: throw NullPointerException("No connection to the Keystore daemon")
    return connection === daemon && alias == ALIAS
  }

  override fun engineGetKey(alias: String?, password: CharArray?): Key? = null

  override fun engineGetCertificateChain(alias: String?): Array<Certificate>? = null

  override fun engineGetCertificate(alias: String?): Certificate? = null

  override fun engineGetCreationDate(alias: String?): Date? = null

  override fun engineSetKeyEntry(alias: String?, key: Key?, password: CharArray?, chain: Array<out Certificate>?) = Unit

  override fun engineSetKeyEntry(alias: String?, key: ByteArray?, chain: Array<out Certificate>?) = Unit

  override fun engineSetCertificateEntry(alias: String?, cert: Certificate?) = Unit

  override fun engineDeleteEntry(alias: String?) = Unit

  override fun engineAliases(): Enumeration<String> = Collections.emptyEnumeration()

  override fun engineSize() = 0

  override fun engineIsKeyEntry(alias: String?) = false

  override fun engineIsCertificateEntry(alias: String?) = false

  override fun engineGetCertificateAlias(cert: Certificate?): String? = null

  override fun engineStore(stream: OutputStream?, password: CharArray?) = Unit
}

private class TestKeyStore(spi: KeyStoreSpi) : KeyStore(spi, null, "test")
