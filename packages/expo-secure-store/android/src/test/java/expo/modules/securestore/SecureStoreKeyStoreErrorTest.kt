package expo.modules.securestore

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.security.InvalidKeyException
import java.security.UnrecoverableKeyException
import javax.crypto.IllegalBlockSizeException
import android.security.KeyStoreException as AndroidKeyStoreException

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
}
