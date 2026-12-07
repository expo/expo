package expo.modules.kotlin.activityresult

import android.app.Activity
import android.content.Context
import android.os.Bundle
import android.os.Parcel
import android.util.Base64
import android.util.Log
import java.util.WeakHashMap

private const val TAG = "ActivityResultStore"

// A replacement Activity has the same task and component. Different tasks or components
// must never use each other's launches, even when their contracts have the same keys.
internal fun Activity.activityResultHost() = "$taskId:${componentName.flattenToString()}"

/** Stores one launch per request code in its originating Activity's task and component. */
internal class ActivityResultStore(activity: Activity) {
  data class LiveRequest(val preferenceKey: String)

  companion object {
    // The original launch keeps its key alive while it can still deliver the primary callback.
    private val liveRequests = WeakHashMap<LiveRequest, Unit>()
  }

  val host = activity.activityResultHost()
  private val prefix = "$host:"
  private val preferences = activity.getSharedPreferences("expo.modules.kotlin.ActivityResults", Context.MODE_PRIVATE)

  fun persist(requestCode: Int, expiresAt: Long, state: Bundle): Boolean {
    val value = "$expiresAt:${state.toBase64()}"
    return preferences.edit().putString("$prefix$requestCode", value).commit()
  }

  fun contains(requestCode: Int): Boolean = preferences.contains("$prefix$requestCode")

  fun isTracked(requestCode: Int): Boolean = LiveRequest("$prefix$requestCode") in liveRequests

  fun trackLiveRequest(requestCode: Int) = LiveRequest("$prefix$requestCode").also { liveRequests[it] = Unit }

  fun stopTracking(request: LiveRequest) {
    liveRequests.remove(request)
  }

  fun discardRecovery(requestCode: Int) {
    if (!isTracked(requestCode)) {
      consume(requestCode)
    }
  }

  /** The registry calls this on the main thread, before it invokes a result callback. */
  fun consume(requestCode: Int): Boolean {
    if (!contains(requestCode)) {
      return false
    }
    val removed = preferences.edit().remove("$prefix$requestCode").commit()
    if (!removed) {
      Log.w(TAG, "Could not remove saved activity result")
    }
    return removed
  }

  fun getLaunchExpiry(requestCode: Int): Long? =
    preferences.getString("$prefix$requestCode", null)?.run { expiry() }?.takeIf { it > System.currentTimeMillis() }

  fun restore(): Map<Int, Bundle> {
    val now = System.currentTimeMillis()
    val states = mutableMapOf<Int, Bundle>()
    val editor = preferences.edit()
    var hasObsoleteEntries = false
    for ((key, value) in preferences.all) {
      val record = value as? String
      val expiresAt = record?.expiry()
      if (record == null || expiresAt == null || expiresAt <= now) {
        // Expiration closes recovery. Keep the record available for an original live callback.
        if (LiveRequest(key) !in liveRequests) {
          editor.remove(key)
          hasObsoleteEntries = true
        }
        continue
      }
      if (!key.startsWith(prefix)) {
        continue
      }
      val requestCode = key.removePrefix(prefix).toIntOrNull()
      val state = requestCode?.let { record.readState() }
      if (requestCode == null || state == null) {
        editor.remove(key)
        hasObsoleteEntries = true
        continue
      }
      state.putLong(EXPIRE_KEY, expiresAt)
      states[requestCode] = state
    }
    if (hasObsoleteEntries) {
      editor.commit()
    }
    return states
  }
}

private fun String.expiry(): Long? = substringBefore(':').toLongOrNull()

private fun String.readState(): Bundle? {
  val parcel = Parcel.obtain()
  return try {
    val bytes = Base64.decode(substringAfter(':'), Base64.DEFAULT)
    parcel.unmarshall(bytes, 0, bytes.size)
    parcel.setDataPosition(0)
    parcel.readBundle(ActivityResultStore::class.java.classLoader)
  } catch (_: RuntimeException) {
    Log.w(TAG, "Could not restore saved activity result")
    null
  } finally {
    parcel.recycle()
  }
}

private fun Bundle.toBase64(): String {
  val parcel = Parcel.obtain()
  return try {
    parcel.writeBundle(this)
    Base64.encodeToString(parcel.marshall(), Base64.DEFAULT)
  } finally {
    parcel.recycle()
  }
}
