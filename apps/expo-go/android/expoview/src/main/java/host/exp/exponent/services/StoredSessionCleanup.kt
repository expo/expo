package host.exp.exponent.services

import androidx.sqlite.db.SupportSQLiteDatabase
import host.exp.exponent.storage.ExponentSharedPreferences
import host.exp.exponent.storage.ExponentSharedPreferences.ExponentSharedPreferencesKey

internal fun removeStoredSessions(database: SupportSQLiteDatabase, preferences: ExponentSharedPreferences) {
  val hasStoredSessions = database.query("SELECT 1 FROM updates WHERE headers LIKE '%Expo-Session%' LIMIT 1").use { it.moveToFirst() }
  if (!hasStoredSessions && preferences.getBoolean(ExponentSharedPreferencesKey.STORED_SESSIONS_REMOVED_KEY)) {
    return
  }
  preferences.setBoolean(ExponentSharedPreferencesKey.STORED_SESSIONS_REMOVED_KEY, false)
  database.execSQL("UPDATE updates SET headers = NULL WHERE headers LIKE '%Expo-Session%'")
  database.execSQL("VACUUM")
  val isBusy = database.query("PRAGMA wal_checkpoint(TRUNCATE)").use { it.moveToFirst() && it.getInt(0) != 0 }
  check(!isBusy) { "The updates database is in use. The cleanup runs again when the next project opens." }
  preferences.setBoolean(ExponentSharedPreferencesKey.STORED_SESSIONS_REMOVED_KEY, true)
}
