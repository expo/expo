package expo.modules.kotlin.activityresult

import android.app.Activity
import android.content.Context
import android.util.Base64
import android.util.Log
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.ObjectInputStream
import java.io.ObjectOutputStream
import java.io.ObjectStreamClass
import java.io.Serializable

internal data class ActivityResultOrigin(val taskId: Int, val component: String) {
  constructor(activity: Activity) : this(activity.taskId, activity.componentName.flattenToString())
}

internal data class ActivityResultLaunch(
  val origin: ActivityResultOrigin,
  val key: String,
  val contractClassName: String,
  val input: Serializable,
  val expiresAt: Long
)

/** Persists launch descriptors only. Returned Intents stay in the receiving process. */
internal class ActivityResultStore(context: Context) {
  private val preferences = context.applicationContext.getSharedPreferences("expo.modules.kotlin.ActivityResults.v1", Context.MODE_PRIVATE)
  private val classLoader = context.applicationContext.classLoader

  fun contains(requestCode: Int): Boolean = preferences.contains(requestCode.toString())

  fun save(requestCode: Int, launch: ActivityResultLaunch) {
    val bytes = ByteArrayOutputStream().use { output ->
      ObjectOutputStream(output).use { it.writeObject(launch.input) }
      output.toByteArray()
    }
    val record = JSONObject()
      .put("taskId", launch.origin.taskId)
      .put("component", launch.origin.component)
      .put("key", launch.key)
      .put("contract", launch.contractClassName)
      .put("expiresAt", launch.expiresAt)
      .put("input", Base64.encodeToString(bytes, Base64.NO_WRAP))
    check(preferences.edit().putString(requestCode.toString(), record.toString()).commit()) {
      "Could not save activity result launch"
    }
  }

  fun load(requestCode: Int, origin: ActivityResultOrigin): ActivityResultLaunch? {
    val value = preferences.getString(requestCode.toString(), null) ?: return null
    return try {
      val record = JSONObject(value)
      val expiresAt = record.getLong("expiresAt")
      if (expiresAt <= System.currentTimeMillis()) {
        remove(requestCode)
        return null
      }
      if (origin != ActivityResultOrigin(record.getInt("taskId"), record.getString("component"))) {
        return null
      }
      val input = object : ObjectInputStream(ByteArrayInputStream(Base64.decode(record.getString("input"), Base64.NO_WRAP))) {
        override fun resolveClass(desc: ObjectStreamClass): Class<*> =
          runCatching { Class.forName(desc.name, false, classLoader) }.getOrElse { super.resolveClass(desc) }
      }.use { it.readObject() as Serializable }
      ActivityResultLaunch(origin, record.getString("key"), record.getString("contract"), input, expiresAt)
    } catch (e: Exception) {
      Log.w("ActivityResultStore", "Could not restore activity result launch", e)
      remove(requestCode)
      null
    }
  }

  fun remove(requestCode: Int) {
    val key = requestCode.toString()
    if (preferences.contains(key) && !preferences.edit().remove(key).commit()) {
      Log.w("ActivityResultStore", "Could not remove activity result launch")
    }
  }

  fun pruneExpired() {
    val now = System.currentTimeMillis()
    val expired = preferences.all.filterValues { value ->
      runCatching { JSONObject(value as String).getLong("expiresAt") <= now }.getOrDefault(true)
    }.keys
    if (expired.isEmpty()) {
      return
    }
    val editor = preferences.edit()
    expired.forEach { editor.remove(it) }
    editor.commit()
  }
}
