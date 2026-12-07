package expo.modules.kotlin.activityresult

import android.app.Activity
import android.content.Intent
import android.os.Handler
import android.os.Looper
import androidx.activity.result.ActivityResult
import androidx.annotation.MainThread

internal object EarlyActivityResults {
  private data class Key(val host: String, val requestCode: Int)
  private data class Entry(val result: ActivityResult, val expiresAt: Long, val expire: Runnable)

  private val handler by lazy { Handler(Looper.getMainLooper()) }
  private val entries = mutableMapOf<Key, Entry>()

  @MainThread
  fun capture(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?): Boolean {
    val expiresAt = ActivityResultStore(activity).getLaunchExpiry(requestCode) ?: return false
    val remainingTime = expiresAt - System.currentTimeMillis()
    if (remainingTime <= 0) {
      return false
    }
    val key = Key(activity.activityResultHost(), requestCode)
    if (key !in entries) {
      val expire = Runnable { entries.remove(key) }
      entries[key] = Entry(ActivityResult(resultCode, data), expiresAt, expire)
      handler.postDelayed(expire, remainingTime.coerceAtMost(EXPIRATION_TIME))
    }
    return true
  }

  @MainThread
  fun take(activity: Activity, requestCode: Int): ActivityResult? {
    val entry = entries.remove(Key(activity.activityResultHost(), requestCode)) ?: return null
    handler.removeCallbacks(entry.expire)
    return entry.result.takeIf { entry.expiresAt > System.currentTimeMillis() }
  }

  @MainThread
  fun takeAll(activity: Activity): Map<Int, ActivityResult> {
    val host = activity.activityResultHost()
    val matchingKeys = entries.keys.filter { it.host == host }
    return buildMap {
      for (key in matchingKeys) {
        take(activity, key.requestCode)?.let { put(key.requestCode, it) }
      }
    }
  }
}
