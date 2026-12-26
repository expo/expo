package expo.modules.securestore

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.InputStream
import java.io.OutputStream
import java.security.InvalidKeyException
import java.security.Key
import java.security.KeyStore
import java.security.KeyStoreSpi
import java.security.UnrecoverableKeyException
import java.security.cert.Certificate
import java.util.Date
import java.util.Enumeration
import javax.crypto.IllegalBlockSizeException
import javax.crypto.spec.SecretKeySpec
import android.security.KeyStoreException as AndroidKeyStoreException
import java.security.KeyStoreException as JavaKeyStoreException

// Internal codes from `android.system.keystore2.ResponseCode`. `getNumericErrorCode()` maps them to the public codes.
private const val SYSTEM_ERROR = 4
private const val KEY_NOT_FOUND = 7
private const val VALUE_CORRUPTED = 8
private const val BACKEND_BUSY = 18

@RunWith(RobolectricTestRunner::class)
class SecureStoreKeyStoreErrorTest {
  // The constructor is hidden in the public SDK
  private fun keyStoreException(errorCode: Int, message: String): AndroidKeyStoreException =
    AndroidKeyStoreException::class.java
      .getDeclaredConstructor(Int::class.javaPrimitiveType, String::class.java)
      .apply { isAccessible = true }
      .newInstance(errorCode, message)

  @Test
  fun `matches a corrupted key`() {
    val error = IllegalBlockSizeException().initCause(keyStoreException(VALUE_CORRUPTED, "Key blob corrupted"))
    assertTrue(isKeyStoreKeyLost(error))
  }

  @Test
  fun `matches a key that does not exist`() {
    val error = UnrecoverableKeyException("Failed to obtain information about key").initCause(keyStoreException(KEY_NOT_FOUND, "Key not found"))
    assertTrue(isKeyStoreKeyLost(error))
  }

  @Test
  fun `matches a causeless permanently invalidated key error`() {
    assertTrue(isKeyStoreKeyLost(UnrecoverableKeyException("User changed or deleted their auth credentials")))
  }

  @Test
  fun `does not match a causeless unknown key algorithm error`() {
    assertFalse(isKeyStoreKeyLost(UnrecoverableKeyException("Key algorithm unknown")))
  }

  @Test
  fun `does not match other KeyStore errors`() {
    assertFalse(isKeyStoreKeyLost(InvalidKeyException("Keystore operation failed", keyStoreException(BACKEND_BUSY, "Key not found"))))
    assertFalse(isKeyStoreKeyLost(InvalidKeyException("Keystore operation failed", keyStoreException(SYSTEM_ERROR, "System error"))))
  }

  @Test
  fun `does not match an error without a KeyStore cause`() {
    assertFalse(isKeyStoreKeyLost(InvalidKeyException("Key not found")))
  }

  @Test
  @Config(sdk = [32])
  fun `matches the error message before Android 13`() {
    assertTrue(isKeyStoreKeyLost(InvalidKeyException("Keystore operation failed", keyStoreException(KEY_NOT_FOUND, "Key not found"))))
    assertTrue(isKeyStoreKeyLost(IllegalBlockSizeException().initCause(keyStoreException(VALUE_CORRUPTED, "Key blob corrupted"))))
  }

  @Test
  @Config(sdk = [32])
  fun `does not match other error messages before Android 13`() {
    assertFalse(isKeyStoreKeyLost(InvalidKeyException("Keystore operation failed", keyStoreException(BACKEND_BUSY, "Unknown error"))))
    assertFalse(isKeyStoreKeyLost(InvalidKeyException("Keystore operation failed", keyStoreException(SYSTEM_ERROR, "System error"))))
  }

  @Test
  fun `propagates a KeyStore failure hidden by the alias check`() {
    val failure = UnrecoverableKeyException("Failed to obtain information about key")
      .apply { initCause(keyStoreException(SYSTEM_ERROR, "System error")) }
    val keyStore = keyStore { throw failure }

    val thrown = assertThrows(UnrecoverableKeyException::class.java) {
      getKeyStoreEntry(keyStore, "alias")
    }
    assertSame(failure, thrown)
  }

  @Test
  fun `returns null for a missing key`() {
    val keyStore = keyStore { null }

    assertNull(getKeyStoreEntry(keyStore, "alias"))
  }

  @Test
  @Config(sdk = [30])
  fun `returns null for a missing key before Android 12`() {
    val keyStore = keyStore(deleteEntry = {}) { null }

    assertNull(getKeyStoreEntry(keyStore, "alias"))
  }

  @Test
  @Config(sdk = [30])
  fun `throws when the KeyStore connection is lost before Android 12`() {
    val deletedAliases = mutableListOf<String>()
    val failure = JavaKeyStoreException("Failed to delete entry")
    val keyStore = keyStore(
      deleteEntry = {
        deletedAliases.add(it)
        throw failure
      }
    ) { null }

    val thrown = assertThrows(JavaKeyStoreException::class.java) {
      getKeyStoreEntry(keyStore, "alias")
    }
    assertSame(failure, thrown)
    assertFalse(isKeyStoreKeyLost(thrown))
    assertEquals(listOf(NONEXISTENT_KEYSTORE_ALIAS), deletedAliases)
  }

  @Test
  fun `throws when a key exists but its entry cannot be read`() {
    val keyStore = keyStore { SecretKeySpec(ByteArray(16), "AES") }

    assertThrows(KeyStoreException::class.java) {
      getKeyStoreEntry(keyStore, "alias")
    }
  }

  private fun keyStore(
    deleteEntry: (alias: String) -> Unit = { error("Unexpected call") },
    getKey: () -> Key?
  ): KeyStore {
    val spi = object : KeyStoreSpi() {
      override fun engineGetKey(alias: String, password: CharArray?): Key? = getKey()
      override fun engineContainsAlias(alias: String): Boolean = false
      override fun engineLoad(stream: InputStream?, password: CharArray?) = Unit

      override fun engineGetCertificateChain(alias: String): Array<Certificate> = error("Unexpected call")
      override fun engineGetCertificate(alias: String): Certificate = error("Unexpected call")
      override fun engineGetCreationDate(alias: String): Date = error("Unexpected call")
      override fun engineSetKeyEntry(alias: String, key: Key, password: CharArray?, chain: Array<out Certificate>?): Unit = error("Unexpected call")
      override fun engineSetKeyEntry(alias: String, key: ByteArray, chain: Array<out Certificate>?): Unit = error("Unexpected call")
      override fun engineSetCertificateEntry(alias: String, cert: Certificate): Unit = error("Unexpected call")
      override fun engineDeleteEntry(alias: String): Unit = deleteEntry(alias)
      override fun engineAliases(): Enumeration<String> = error("Unexpected call")
      override fun engineSize(): Int = error("Unexpected call")
      override fun engineIsKeyEntry(alias: String): Boolean = error("Unexpected call")
      override fun engineIsCertificateEntry(alias: String): Boolean = error("Unexpected call")
      override fun engineGetCertificateAlias(cert: Certificate): String = error("Unexpected call")
      override fun engineStore(stream: OutputStream?, password: CharArray?): Unit = error("Unexpected call")
    }
    return object : KeyStore(spi, null, "test") {}.apply { load(null) }
  }
}
