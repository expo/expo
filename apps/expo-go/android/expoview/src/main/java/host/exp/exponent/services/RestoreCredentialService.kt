package host.exp.exponent.services

import android.content.Context
import android.os.Build
import android.util.Log
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CreateRestoreCredentialRequest
import androidx.credentials.CreateRestoreCredentialResponse
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetRestoreCredentialOption
import androidx.credentials.RestoreCredential
import androidx.credentials.exceptions.NoCredentialException
import androidx.credentials.exceptions.restorecredential.E2eeUnavailableException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.File
import java.io.IOException

/**
 * Keeps an Android restore key for the active session, so that Expo Go signs the user in
 * automatically on a new device.
 * See https://developer.android.com/identity/sign-in/restore-credentials-implementation
 */
class RestoreCredentialService(context: Context) {
  private val context = context.applicationContext
  private val credentialManager = CredentialManager.create(this.context)
  private val client = OkHttpClient()
  private val mutex = Mutex()

  // These files must not be in a backup. A restored copy would stop a new device from creating its own key.
  private val keyOwnerFile = File(this.context.noBackupFilesDir, "restore_credential_owner")
  private val restoreAttemptedFile = File(this.context.noBackupFilesDir, "restore_credential_attempted")

  private class HttpException(val statusCode: Int, url: String) : IOException("Unexpected code $statusCode from $url")

  private suspend fun <T> withCredentialLock(block: suspend () -> T): T = mutex.withLock {
    withContext(Dispatchers.IO) { block() }
  }

  private data class KeyOwner(val sessionId: String, val restoreKeyId: String)

  /**
   * Returns a new session secret when this device has a restore key from a previous device.
   * The service tries this one time for each installation.
   */
  suspend fun restore(): String? = withCredentialLock {
    if (!isSupported || restoreAttemptedFile.exists()) {
      return@withCredentialLock null
    }
    try {
      val options = post("login/options").toString()
      val credential = try {
        credentialManager
          .getCredential(context, GetCredentialRequest(listOf(GetRestoreCredentialOption(options))))
          .credential as? RestoreCredential
      } catch (_: NoCredentialException) {
        null
      }
      val sessionSecret = credential?.let {
        post("login/verify", body = credentialBody(it.authenticationResponseJson)).getString("sessionSecret")
      }
      restoreAttemptedFile.createNewFile()
      sessionSecret
    } catch (e: CancellationException) {
      throw e
    } catch (e: Exception) {
      if (e is IOException && (e !is HttpException || e.statusCode in 500..599)) {
        Log.w(TAG, "Could not restore the session, will try again on the next launch", e)
      } else {
        Log.w(TAG, "Could not restore the session", e)
        restoreAttemptedFile.createNewFile()
      }
      null
    }
  }

  /**
   * Makes the restore key on this device belong to [active]. Pass [removed] when a session was
   * signed out, because the server needs that session to delete its restore key.
   */
  suspend fun sync(
    active: StoredSession?,
    removed: StoredSession? = null,
    knownSessions: List<StoredSession> = emptyList()
  ) = withCredentialLock {
    if (!isSupported) {
      return@withCredentialLock
    }
    try {
      if (active != null) {
        // A device that had a session must not restore an old session after a sign-out.
        restoreAttemptedFile.createNewFile()
      }
      val user = active?.takeIf { it.userId != null && it.actorType == ActorType.User }
      val owner = readKeyOwner()
      if (owner != null && (owner.sessionId != user?.id || isKeyDueForRefresh())) {
        val ownerSession = (knownSessions + listOfNotNull(removed)).firstOrNull { it.id == owner.sessionId }
        delete(owner, ownerSession)
      }
      if (user != null && readKeyOwner() == null) {
        create(user)
      }
    } catch (e: CancellationException) {
      throw e
    } catch (e: Exception) {
      Log.w(TAG, "Could not update the restore key", e)
    }
  }

  private suspend fun create(session: StoredSession) {
    val options = post("register/options", session.sessionSecret).toString()
    val response = try {
      credentialManager.createCredential(context, CreateRestoreCredentialRequest(options))
    } catch (_: E2eeUnavailableException) {
      // Cloud backup needs a screen lock and an encrypted backup. Without them, the key still
      // moves in a device-to-device transfer.
      credentialManager.createCredential(context, CreateRestoreCredentialRequest(options, isCloudBackupEnabled = false))
    }
    val responseJson = (response as CreateRestoreCredentialResponse).responseJson
    val restoreKeyId = post("register/verify", session.sessionSecret, credentialBody(responseJson)).getString("id")
    keyOwnerFile.writeText("${session.id}\n$restoreKeyId")
  }

  private suspend fun delete(owner: KeyOwner, ownerSession: StoredSession?) {
    credentialManager.clearCredentialState(
      ClearCredentialStateRequest(ClearCredentialStateRequest.TYPE_CLEAR_RESTORE_CREDENTIAL)
    )
    keyOwnerFile.delete()
    if (ownerSession == null) {
      return
    }
    try {
      request("credentials/${owner.restoreKeyId}", ownerSession.sessionSecret) { delete() }
    } catch (e: IOException) {
      Log.w(TAG, "Could not delete the restore key on the server", e)
    }
  }

  private fun isKeyDueForRefresh() =
    System.currentTimeMillis() - keyOwnerFile.lastModified() > KEY_REFRESH_INTERVAL_MS

  private fun readKeyOwner(): KeyOwner? {
    val lines = keyOwnerFile.takeIf { it.exists() }?.readLines() ?: return null
    return if (lines.size == 2) {
      KeyOwner(lines[0], lines[1])
    } else {
      null
    }
  }

  private fun credentialBody(responseJson: String) = JSONObject().put("credential", JSONObject(responseJson))

  private fun post(route: String, sessionSecret: String? = null, body: JSONObject = JSONObject()): JSONObject {
    val responseBody = request(route, sessionSecret) {
      post(body.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
    }
    return JSONObject(responseBody).getJSONObject("data")
  }

  private fun request(route: String, sessionSecret: String?, method: Request.Builder.() -> Request.Builder): String {
    val request = Request.Builder()
      .url("${RESTApiClient.API_V2_BASE_URL}auth/passkey/restore/$route")
      .apply { sessionSecret?.let { addHeader("Expo-Session", it) } }
      .method()
      .build()
    return client.newCall(request).execute().use { response ->
      if (!response.isSuccessful) {
        throw HttpException(response.code, response.request.url.toString())
      }
      response.body?.string().orEmpty()
    }
  }

  companion object {
    private const val TAG = "RestoreCredentialService"

    // The server rejects a restore key that is older than the session lifetime (120 days).
    private const val KEY_REFRESH_INTERVAL_MS = 30L * 24 * 60 * 60 * 1000

    // Restore Credentials needs Android 9.
    private val isSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
  }
}
