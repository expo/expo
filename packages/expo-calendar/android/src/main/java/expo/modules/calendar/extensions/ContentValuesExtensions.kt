package expo.modules.calendar.extensions

import android.content.ContentValues

fun ContentValues.putBooleanAsInt(key: String, value: Boolean?) {
  put(key, value?.let { if (it) 1 else 0 })
}
