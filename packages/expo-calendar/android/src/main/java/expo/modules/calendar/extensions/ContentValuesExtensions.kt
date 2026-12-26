package expo.modules.calendar.extensions

import android.content.ContentValues

fun ContentValues.putBooleanAsInt(key: String, value: Boolean?) {
  when (value) {
    true -> put(key, 1)
    false -> put(key, 0)
    null -> putNull(key)
  }
}
