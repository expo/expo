package expo.modules.securestore

import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import android.preference.PreferenceManager
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.util.Log
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.securestore.encryptors.AESEncryptor
import expo.modules.securestore.encryptors.HybridAESEncryptor
import expo.modules.securestore.encryptors.KeyBasedEncryptor
import kotlinx.coroutines.runBlocking
import org.json.JSONException
import org.json.JSONObject
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.security.KeyStore.PrivateKeyEntry
import java.security.KeyStore.SecretKeyEntry
import java.security.UnrecoverableKeyException
import javax.crypto.BadPaddingException
import android.security.KeyStoreException as AndroidKeyStoreException

open class SecureStoreModule : Module() {
  private val mAESEncryptor = AESEncryptor()
  open val reactContext: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private lateinit var keyStore: KeyStore
  private lateinit var hybridAESEncryptor: HybridAESEncryptor
  private lateinit var authenticationHelper: AuthenticationHelper

  override fun definition() = ModuleDefinition {
    Name("ExpoSecureStore")

    AsyncFunction("setValueWithKeyAsync") Coroutine { value: String?, key: String?, options: SecureStoreOptions ->
      key ?: throw NullKeyException()
      return@Coroutine setItemImpl(key, value, options, false)
    }

    AsyncFunction("getValueWithKeyAsync") Coroutine { key: String, options: SecureStoreOptions ->
      return@Coroutine getItemImpl(key, options)
    }

    Function("setValueWithKeySync") { value: String?, key: String?, options: SecureStoreOptions ->
      key ?: throw NullKeyException()
      return@Function runBlocking {
        return@runBlocking setItemImpl(key, value, options, keyIsInvalidated = false)
      }
    }

    Function("getValueWithKeySync") { key: String, options: SecureStoreOptions ->
      return@Function runBlocking {
        return@runBlocking getItemImpl(key, options)
      }
    }

    AsyncFunction("deleteValueWithKeyAsync") { key: String, options: SecureStoreOptions ->
      try {
        deleteItemImpl(key, options)
      } catch (e: CodedException) {
        throw e
      } catch (e: Exception) {
        throw DeleteException(e.message, key, options.keychainService, e)
      }
    }

    Function("canUseBiometricAuthentication") {
      return@Function try {
        authenticationHelper.assertBiometricsSupport()
        true
      } catch (e: AuthenticationException) {
        false
      }
    }

    Function("canUseDeviceCredentialsAuthentication") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && authenticationHelper.isDeviceSecure()
    }

    OnCreate {
      authenticationHelper = AuthenticationHelper(reactContext, appContext.legacyModuleRegistry)
      hybridAESEncryptor = HybridAESEncryptor(reactContext, mAESEncryptor)

      val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER)
      keyStore.load(null)
      this@SecureStoreModule.keyStore = keyStore
    }
  }

  private suspend fun getItemImpl(key: String, options: SecureStoreOptions): String? {
    // We use a SecureStore-specific shared preferences file, which lets us do things like enumerate
    // its entries or clear all of them
    val prefs: SharedPreferences = getSharedPreferences()
    val keychainAwareKey = createKeychainAwareKey(key, options.keychainService)
    if (prefs.contains(keychainAwareKey)) {
      return readJSONEncodedItem(key, prefs, options)
    } else if (prefs.contains(key)) { // For backwards-compatibility try to read using the old key format
      return readJSONEncodedItem(key, prefs, options)
    }
    return null
  }

  private suspend fun readJSONEncodedItem(key: String, prefs: SharedPreferences, options: SecureStoreOptions): String? {
    val keychainAwareKey = createKeychainAwareKey(key, options.keychainService)

    val legacyEncryptedItemString = prefs.getString(key, null)
    val currentEncryptedItemString = prefs.getString(keychainAwareKey, null)
    val encryptedItemString = currentEncryptedItemString ?: legacyEncryptedItemString

    // It's not possible to efficiently remove all values from older versions of secure-store when an invalidated keychain is deleted.
    // In some edge cases it will lead to read errors until the value is removed from the shared preferences
    val legacyReadFailedWarning = if (currentEncryptedItemString == null) {
      ". This exception occurred when trying to read a value saved with an " +
        "older version of `expo-secure-store`. It usually means that the keychain you provided is incorrect, " +
        "but it might be raised because the keychain used to decrypt this key has been invalidated and deleted." +
        " If you are confident that the keychain you provided is correct and want to avoid this error in the " +
        "future you should save a new value under this key or use `deleteItemImpl()` and remove the existing one."
    } else {
      ""
    }

    encryptedItemString ?: return null

    val encryptedItem: JSONObject = try {
      JSONObject(encryptedItemString)
    } catch (e: JSONException) {
      Log.w(TAG, "Could not parse the encrypted JSON item for key $key under keychain ${options.keychainService}. Returning null", e)
      return null
    }

    val scheme = encryptedItem.optString(SCHEME_PROPERTY).takeIf { it.isNotEmpty() }
      ?: throw DecryptException("Could not find the encryption scheme used for key: $key", key, options.keychainService)
    val authenticationMethod = AuthenticationMethod.fromStoredItem(encryptedItem, key, options.keychainService)
    val usesKeystoreSuffix = encryptedItem.optBoolean(USES_KEYSTORE_SUFFIX_PROPERTY, false)

    try {
      when (scheme) {
        AESEncryptor.NAME -> {
          val secretKeyEntry = getKeyEntryCompat(SecretKeyEntry::class.java, mAESEncryptor, options, authenticationMethod, usesKeystoreSuffix) ?: run {
            Log.w(
              TAG,
              "An entry was found for key $key under keychain ${options.keychainService}, but there is no corresponding KeyStore key. " +
                "This situation occurs when the app is reinstalled. The value will be removed to avoid future errors. Returning null"
            )
            deleteItemImpl(key, options)
            return null
          }
          return mAESEncryptor.decryptItem(key, encryptedItem, secretKeyEntry, options, authenticationHelper)
        }
        HybridAESEncryptor.NAME -> {
          val privateKeyEntry = getKeyEntryCompat(PrivateKeyEntry::class.java, hybridAESEncryptor, options, authenticationMethod, usesKeystoreSuffix)
            ?: return null
          return hybridAESEncryptor.decryptItem(key, encryptedItem, privateKeyEntry, options, authenticationHelper)
        }
        else -> {
          throw DecryptException("The item for key $key in SecureStore has an unknown encoding scheme $scheme", key, options.keychainService)
        }
      }
    } catch (e: KeyPermanentlyInvalidatedException) {
      Log.w(TAG, "The requested key has been permanently invalidated. Returning null")
      return null
    } catch (e: BadPaddingException) {
      // The key from the KeyStore is unable to decode the entry. This is because a new key was generated, but the entries are encrypted using the old one.
      // This usually means that the user has reinstalled the app. We can safely remove the old value and return null as it's impossible to decrypt it.
      Log.w(
        TAG,
        "Failed to decrypt the entry for $key under keychain ${options.keychainService}. " +
          "The entry in shared preferences is out of sync with the keystore. It will be removed, returning null."
      )
      deleteItemImpl(key, options)
      return null
    } catch (e: GeneralSecurityException) {
      if (isKeyStoreKeyLost(e)) {
        Log.w(TAG, "The KeyStore key for $key under keychain ${options.keychainService} is no longer usable. Returning null", e)
        return null
      }
      throw (DecryptException(e.message, key, options.keychainService, e))
    } catch (e: CodedException) {
      throw e
    } catch (e: Exception) {
      throw (DecryptException(e.message, key, options.keychainService, e))
    }
  }

  private suspend fun setItemImpl(key: String, value: String?, options: SecureStoreOptions, keyIsInvalidated: Boolean) {
    val authenticationMethod = options.requireAuthentication
    if (authenticationMethod == AuthenticationMethod.DEVICE_CREDENTIALS && Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
      throw UnsupportedDeviceCredentialsException()
    }
    val keychainAwareKey = createKeychainAwareKey(key, options.keychainService)
    val prefs: SharedPreferences = getSharedPreferences()

    if (value == null) {
      val success = prefs.commitOrRestore(mapOf(keychainAwareKey to null))
      if (!success) {
        throw WriteException("Could not write a null value to SecureStore", key, options.keychainService)
      }
      return
    }

    try {
      if (keyIsInvalidated) {
        // Invalidated keys will block writing even though it's not possible to re-validate them
        // so we remove them before saving.
        val alias = mAESEncryptor.getExtendedKeyStoreAlias(options, authenticationMethod)
        removeKeyFromKeystore(alias, options.keychainService, authenticationMethod)
      }

      /* Android API 23+ supports storing symmetric keys in the keystore and on older Android
       versions we store an asymmetric key pair and use hybrid encryption. We store the scheme we
       use in the encrypted JSON item so that we know how to decode and decrypt it when reading
       back a value.
       */
      val secretKeyEntry: SecretKeyEntry = getOrCreateKeyEntry(SecretKeyEntry::class.java, mAESEncryptor, options, authenticationMethod)
      val encryptedItem = mAESEncryptor.createEncryptedItem(
        value,
        secretKeyEntry,
        options,
        authenticationHelper
      )
      encryptedItem.put(SCHEME_PROPERTY, AESEncryptor.NAME)
      saveEncryptedItem(encryptedItem, prefs, keychainAwareKey, key, authenticationMethod, options.keychainService)
    } catch (e: KeyPermanentlyInvalidatedException) {
      if (!keyIsInvalidated) {
        Log.w(TAG, "Key has been invalidated, retrying with the key deleted")
        return setItemImpl(key, value, options, true)
      }
      throw EncryptException("Encryption Failed. The key $key has been permanently invalidated and cannot be reinitialized", key, options.keychainService, e)
    } catch (e: GeneralSecurityException) {
      if (!keyIsInvalidated && isKeyStoreKeyLost(e)) {
        Log.w(TAG, "The KeyStore key is no longer usable, retrying with the key deleted", e)
        return setItemImpl(key, value, options, true)
      }
      throw EncryptException(e.message, key, options.keychainService, e)
    } catch (e: CodedException) {
      throw e
    } catch (e: Exception) {
      throw WriteException(e.message, key, options.keychainService, e)
    }
  }

  private fun deleteItemImpl(key: String, options: SecureStoreOptions) {
    val success = removeItem(
      getSharedPreferences(),
      PreferenceManager.getDefaultSharedPreferences(reactContext),
      key,
      createKeychainAwareKey(key, options.keychainService)
    )

    if (!success) {
      throw DeleteException("Could not delete the item from SecureStore", key, options.keychainService)
    }
  }

  private fun removeKeyFromKeystore(keyStoreAlias: String, keychainService: String, invalidatedAuthenticationMethod: AuthenticationMethod) {
    keyStore.deleteEntry(keyStoreAlias)
    removeAllEntriesUnderKeychainService(keychainService, invalidatedAuthenticationMethod)
  }

  private fun removeAllEntriesUnderKeychainService(keychainService: String, invalidatedAuthenticationMethod: AuthenticationMethod) {
    val sharedPreferences = getSharedPreferences()
    val allEntries: Map<String, *> = sharedPreferences.all

    // In order to avoid decryption failures we need to remove all entries that are using the deleted encryption key
    val staleKeys = mutableListOf<String>()
    for ((key: String, value) in allEntries) {
      val valueString = value as? String ?: continue
      val jsonEntry = try {
        JSONObject(valueString)
      } catch (e: JSONException) {
        continue
      }

      val entryKeychainService = jsonEntry.optString(KEYSTORE_ALIAS_PROPERTY)
      if (entryKeychainService != keychainService) {
        continue
      }
      val authenticationMethod = AuthenticationMethod.fromStoredValue(jsonEntry.opt(AuthenticationHelper.REQUIRE_AUTHENTICATION_PROPERTY))

      // Each authentication mode uses its own keystore alias, so only entries encrypted with the
      // invalidated alias become unreadable. Entries using other modes (or no authentication)
      // are still decryptable and must be kept.
      if (invalidatedAuthenticationMethod.isAuthenticationRequired && authenticationMethod == invalidatedAuthenticationMethod) {
        staleKeys.add(key)
        Log.w(TAG, "Removing entry: $key due to the encryption key being deleted")
      }
    }

    if (staleKeys.isNotEmpty()) {
      sharedPreferences.commitOrRestore(staleKeys.associateWith { null })
    }
  }

  /**
   * Each key is stored under a keychain service that requires authentication, or one that doesn't.
   * Keys used to be stored under a single keychain, which led to different behaviour on iOS and Android.
   * Because of that we need to check if there are any keys stored with the old secure-store key format.
   */
  private fun <E : KeyStore.Entry> getLegacyKeyEntry(
    keyStoreEntryClass: Class<E>,
    encryptor: KeyBasedEncryptor<E>,
    options: SecureStoreOptions
  ): E? {
    val keystoreAlias = encryptor.getKeyStoreAlias(options)
    val entry = getKeyStoreEntry(keyStore, keystoreAlias) ?: return null
    if (!keyStoreEntryClass.isInstance(entry)) {
      return null
    }
    return keyStoreEntryClass.cast(entry)
  }

  private fun <E : KeyStore.Entry> getKeyEntry(
    keyStoreEntryClass: Class<E>,
    encryptor: KeyBasedEncryptor<E>,
    options: SecureStoreOptions,
    authenticationMethod: AuthenticationMethod
  ): E? {
    val keystoreAlias = encryptor.getExtendedKeyStoreAlias(options, authenticationMethod)
    val entry = getKeyStoreEntry(keyStore, keystoreAlias) ?: return null
    if (!keyStoreEntryClass.isInstance(entry)) {
      throw KeyStoreException("The entry for the keystore alias \"$keystoreAlias\" is not a ${keyStoreEntryClass.simpleName}")
    }
    return keyStoreEntryClass.cast(entry)
      ?: throw KeyStoreException("The entry for the keystore alias \"$keystoreAlias\" couldn't be cast to the correct class")
  }

  private fun <E : KeyStore.Entry> getOrCreateKeyEntry(
    keyStoreEntryClass: Class<E>,
    encryptor: KeyBasedEncryptor<E>,
    options: SecureStoreOptions,
    authenticationMethod: AuthenticationMethod
  ): E {
    return getKeyEntry(keyStoreEntryClass, encryptor, options, authenticationMethod) ?: run {
      // Android won't allow us to generate the keys if the device doesn't support biometrics or no biometrics are enrolled
      when (authenticationMethod) {
        AuthenticationMethod.NONE -> Unit
        AuthenticationMethod.BIOMETRY -> authenticationHelper.assertBiometricsSupport()
        AuthenticationMethod.DEVICE_CREDENTIALS -> authenticationHelper.assertDeviceSecurity()
      }
      encryptor.initializeKeyStoreEntry(keyStore, options, authenticationMethod)
    }
  }

  private fun <E : KeyStore.Entry> getKeyEntryCompat(
    keyStoreEntryClass: Class<E>,
    encryptor: KeyBasedEncryptor<E>,
    options: SecureStoreOptions,
    authenticationMethod: AuthenticationMethod,
    usesKeystoreSuffix: Boolean
  ): E? {
    return if (usesKeystoreSuffix) {
      getKeyEntry(keyStoreEntryClass, encryptor, options, authenticationMethod)
    } else {
      getLegacyKeyEntry(keyStoreEntryClass, encryptor, options)
    }
  }

  fun getSharedPreferences(): SharedPreferences {
    return reactContext.getSharedPreferences(SHARED_PREFERENCES_NAME, Context.MODE_PRIVATE)
  }

  /**
   * Adds the keychain service as a prefix to the key in order to avoid conflicts in shared preferences
   * when there are two identical keys but saved with different keychains.
   */
  private fun createKeychainAwareKey(key: String, keychainService: String): String {
    return "$keychainService-$key"
  }

  companion object {
    const val TAG = "ExpoSecureStore"
    private const val SHARED_PREFERENCES_NAME = "SecureStore"
    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    private const val SCHEME_PROPERTY = "scheme"
    internal const val KEYSTORE_ALIAS_PROPERTY = "keystoreAlias"
    const val USES_KEYSTORE_SUFFIX_PROPERTY = "usesKeystoreSuffix"
    const val DEFAULT_KEYSTORE_ALIAS = "key_v1"
    const val AUTHENTICATED_KEYSTORE_SUFFIX = "keystoreAuthenticated"
    const val DEVICE_CREDENTIALS_KEYSTORE_SUFFIX = "keystoreDeviceCredentials"
    const val UNAUTHENTICATED_KEYSTORE_SUFFIX = "keystoreUnauthenticated"
  }
}

internal fun removeItem(
  prefs: SharedPreferences,
  legacyPrefs: SharedPreferences,
  key: String,
  keychainAwareKey: String
): Boolean {
  val removedFromPrefs = prefs.commitOrRestore(mapOf(keychainAwareKey to null, key to null))
  val removedFromLegacyPrefs = legacyPrefs.commitOrRestore(mapOf(key to null))
  return removedFromPrefs && removedFromLegacyPrefs
}

internal fun saveEncryptedItem(
  encryptedItem: JSONObject,
  prefs: SharedPreferences,
  keychainAwareKey: String,
  legacyKey: String,
  authenticationMethod: AuthenticationMethod,
  keychainService: String
) {
  // We need a way to recognize entries that have been saved under an alias created with getExtendedKeychain
  encryptedItem.put(SecureStoreModule.USES_KEYSTORE_SUFFIX_PROPERTY, true)
  // In order to be able to have the same keys under different keychains
  // we need a way to recognize what is the keychain of the item when we read it
  encryptedItem.put(SecureStoreModule.KEYSTORE_ALIAS_PROPERTY, keychainService)
  encryptedItem.put(AuthenticationHelper.REQUIRE_AUTHENTICATION_PROPERTY, authenticationMethod.storedValue)

  val encryptedItemString = encryptedItem.toString()
  if (encryptedItemString.isNullOrEmpty()) { // JSONObject#toString() may return null
    throw WriteException("Could not JSON-encode the encrypted item for SecureStore - the string $encryptedItemString is null or empty", keychainAwareKey, keychainService)
  }

  // A legacy value under this key is removed in the same commit to avoid unexpected errors in the future
  val success = prefs.commitOrRestore(mapOf(keychainAwareKey to encryptedItemString, legacyKey to null))
  if (!success) {
    throw WriteException("Could not save the encrypted item to disk. The device may be out of storage or the app data directory may not be writable", keychainAwareKey, keychainService)
  }
}

internal fun getKeyStoreEntry(keyStore: KeyStore, alias: String): KeyStore.Entry? {
  // Android's containsAlias check can hide KeyStore failures, including when used by getEntry.
  if (keyStore.getKey(alias, null) == null) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
      // Before Android 12 getKey also returns null when the connection to the KeyStore service is lost.
      // Deleting an alias that never exists does nothing on a working connection and throws on a lost one.
      keyStore.deleteEntry(NONEXISTENT_KEYSTORE_ALIAS)
    }
    return null
  }
  return keyStore.getEntry(alias, null)
    ?: throw KeyStoreException("Could not read the entry for the keystore alias \"$alias\"")
}

/**
 * Matches KeyStore errors reporting a missing or corrupted key and the causeless
 * [UnrecoverableKeyException] Android uses to report permanent key invalidation.
 */
internal fun isKeyStoreKeyLost(error: Throwable): Boolean {
  // Cipher and KeyStore methods wrap the `android.security.KeyStoreException` in another exception
  val visited = mutableSetOf<Throwable>()
  var cause: Throwable? = error
  while (cause != null && visited.add(cause)) {
    if (cause is AndroidKeyStoreException) {
      return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        cause.numericErrorCode == AndroidKeyStoreException.ERROR_KEY_CORRUPTED ||
          cause.numericErrorCode == AndroidKeyStoreException.ERROR_KEY_DOES_NOT_EXIST
      } else {
        // Before Android 13 the error code isn't public, so the error message is matched
        val message = cause.message?.lowercase() ?: return false
        LOST_KEY_ERROR_MESSAGES.any { message.contains(it) }
      }
    }
    if (cause is UnrecoverableKeyException && cause.cause == null) {
      return cause.message == "User changed or deleted their auth credentials"
    }
    cause = cause.cause
  }
  return false
}

internal const val NONEXISTENT_KEYSTORE_ALIAS = "expo-secure-store-nonexistent"

private val LOST_KEY_ERROR_MESSAGES = listOf("key not found", "key does not exist", "key blob corrupted", "invalid key blob", "key blob is invalid")
