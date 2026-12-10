package host.exp.exponent.kernel

import android.content.Context
import android.net.Uri
import android.util.Log
import host.exp.exponent.services.RESTApiClient
import host.exp.exponent.services.SessionStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

private const val TAG = "LaunchUrlDeviceLogin"
private const val CLIENT_ID = "expo-go"

/**
 * The `__expo_device_*` params of a launch URL: a device code that the tool that opens the URL
 * already approved with its own session. Same contract as `expo-dev-launcher`.
 */
data class LaunchUrlDeviceLoginRequest(
  val deviceCode: String,
  val matchValue: String
) {
  companion object {
    fun parse(uri: Uri): LaunchUrlDeviceLoginRequest? {
      if (!uri.isHierarchical) {
        return null
      }
      fun query(name: String) = uri.getQueryParameter(name)?.takeIf { it.isNotEmpty() }

      // The token call always sends Expo Go's own client ID, so a code for another client cannot work.
      if (query("__expo_device_client") != CLIENT_ID) {
        return null
      }
      return LaunchUrlDeviceLoginRequest(
        deviceCode = query("__expo_device_code") ?: return null,
        matchValue = query("__expo_device_match") ?: return null
      )
    }
  }
}

/**
 * Signs Expo Go in with the approved device code of a launch URL. A failure only writes a log
 * line: the launch continues with the session that Expo Go already has.
 */
suspend fun signInFromLaunchUrl(context: Context, request: LaunchUrlDeviceLoginRequest) {
  runCatching {
    val payload = JSONObject()
      .put("grant_type", "urn:ietf:params:oauth:grant-type:device_code")
      .put("client_id", CLIENT_ID)
      .put("device_code", request.deviceCode)
      .put("match_value", request.matchValue)
      .toString()
    val httpRequest = Request
      .Builder()
      .url(RESTApiClient.API_V2_BASE_URL + "auth/token")
      .post(payload.toRequestBody("application/json".toMediaType()))
      .build()
    // The project opens after this call, so it must not wait long.
    val client = OkHttpClient.Builder().callTimeout(10, TimeUnit.SECONDS).build()
    val data = withContext(Dispatchers.IO) {
      client.newCall(httpRequest).execute().use { JSONObject(it.body?.string().orEmpty()) }
    }.getJSONObject("data")
    if (!data.has("session_secret")) {
      // Only the server error code: never log the device code or the session secret.
      Log.w(TAG, "Could not sign in from the launch URL: ${data.optString("error")}")
      return
    }
    SessionStore.getInstance(context).add(data.getString("session_secret"))
  }.onFailure {
    // Only the class: the message of a JSON error can contain the response body.
    Log.w(TAG, "Could not sign in from the launch URL: ${it.javaClass.simpleName}")
  }
}
