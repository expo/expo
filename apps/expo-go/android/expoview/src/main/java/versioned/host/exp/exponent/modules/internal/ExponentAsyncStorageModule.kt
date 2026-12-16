// Copyright 2015-present 650 Industries. All rights reserved.
package versioned.host.exp.exponent.modules.internal

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.module.annotations.ReactModule
import expo.modules.manifests.core.Manifest
import host.exp.exponent.kernel.ExperienceKey
import org.asyncstorage.AsyncStorageModule
import org.asyncstorage.NativeAsyncStorageSpec
import org.asyncstorage.storage.StorageRegistry
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

private const val TABLE = "catalystLocalStorage"
private const val KEY = "key"
private const val VALUE = "value"

// SQLite versions before 3.32 allow 999 variables in one statement.
private const val MAX_SQL_KEYS = 999
private const val MAX_DATABASE_SIZE = 6L * 1024L * 1024L

/**
 * The async-storage 2.x database of one experience. The default export of async-storage 3.x
 * (the `legacy_` methods) must keep this name and schema, or the stored data is lost.
 */
private class LegacyDatabase(context: Context, name: String) : SQLiteOpenHelper(context, name, null, 1) {
  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL("CREATE TABLE $TABLE ($KEY TEXT PRIMARY KEY, $VALUE TEXT NOT NULL)")
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

  override fun onOpen(db: SQLiteDatabase) {
    db.setMaximumSize(MAX_DATABASE_SIZE)
  }
}

@ReactModule(name = AsyncStorageModule.NAME)
class ExponentAsyncStorageModule(private val reactContext: ReactApplicationContext, manifest: Manifest) :
  NativeAsyncStorageSpec(reactContext) {
  private val scope = "scoped-experience-" + ExperienceKey.fromManifest(manifest).getUrlEncodedScopeKey()
  private val legacyDatabase = LegacyDatabase(reactContext, "RKStorage-$scope")
  private val legacyExecutor = Executors.newSingleThreadExecutor()

  override fun getName() = AsyncStorageModule.NAME

  override fun invalidate() {
    legacyExecutor.execute { legacyDatabase.close() }
    legacyExecutor.shutdown()
    super.invalidate()
  }

  // URL-encoded text has no "~" and no "/". Thus two experiences cannot get the same name,
  // and the name cannot point to a different directory.
  private fun storage(db: String) =
    StorageRegistry.getRNStorage(reactContext.applicationContext, "$scope~${URLEncoder.encode(db, "UTF-8")}")

  override fun getValues(db: String, keys: ReadableArray, promise: Promise) = storage(db).get(keys, promise)

  override fun setValues(db: String, values: ReadableArray, promise: Promise) = storage(db).set(values, promise)

  override fun removeValues(db: String, keys: ReadableArray, promise: Promise) = storage(db).remove(keys, promise)

  override fun getKeys(db: String, promise: Promise) = storage(db).allKeys(promise)

  override fun clearStorage(db: String, promise: Promise) = storage(db).clear(promise)

  private fun legacy(promise: Promise, block: (SQLiteDatabase) -> Any?) {
    fun reject(e: Exception) {
      val userInfo = Arguments.createMap().apply { putString("type", "LegacyStorageException") }
      promise.reject("AsyncStorageError", e.message ?: e.toString(), e, userInfo)
    }
    try {
      legacyExecutor.execute {
        try {
          promise.resolve(block(legacyDatabase.writableDatabase))
        } catch (e: Exception) {
          reject(e)
        }
      }
    } catch (e: RejectedExecutionException) {
      // The module is invalidated.
      reject(e)
    }
  }

  private fun SQLiteDatabase.transaction(block: () -> Unit): Nothing? {
    beginTransaction()
    try {
      block()
      setTransactionSuccessful()
    } finally {
      endTransaction()
    }
    return null
  }

  private fun SQLiteDatabase.getValues(keys: List<String>): Map<String, String> {
    val values = mutableMapOf<String, String>()
    keys.chunked(MAX_SQL_KEYS).forEach { chunk ->
      query(TABLE, arrayOf(KEY, VALUE), "$KEY IN (${chunk.joinToString { "?" }})", chunk.toTypedArray(), null, null, null).use {
        while (it.moveToNext()) {
          values[it.getString(0)] = it.getString(1)
        }
      }
    }
    return values
  }

  private fun SQLiteDatabase.setValue(key: String, value: String) {
    val row = ContentValues().apply {
      put(KEY, key)
      put(VALUE, value)
    }
    insertWithOnConflict(TABLE, null, row, SQLiteDatabase.CONFLICT_REPLACE)
  }

  private fun ReadableArray.toKeys() = toArrayList().map { it as String }

  private fun ReadableArray.toPairs() = toArrayList().map {
    val pair = it as List<*>
    require(pair.size == 2) { "An entry must be a [key, value] pair." }
    pair[0] as String to pair[1] as String
  }

  override fun legacy_multiGet(keys: ReadableArray, promise: Promise) = legacy(promise) { db ->
    val keyList = keys.toKeys()
    val values = db.getValues(keyList)
    Arguments.createArray().apply {
      keyList.forEach { key ->
        pushArray(
          Arguments.createArray().apply {
            pushString(key)
            pushString(values[key])
          }
        )
      }
    }
  }

  override fun legacy_multiSet(kvPairs: ReadableArray, promise: Promise) = legacy(promise) { db ->
    val pairs = kvPairs.toPairs()
    db.transaction { pairs.forEach { (key, value) -> db.setValue(key, value) } }
  }

  override fun legacy_multiRemove(keys: ReadableArray, promise: Promise) = legacy(promise) { db ->
    db.transaction {
      keys.toKeys().chunked(MAX_SQL_KEYS).forEach { chunk ->
        db.delete(TABLE, "$KEY IN (${chunk.joinToString { "?" }})", chunk.toTypedArray())
      }
    }
  }

  override fun legacy_multiMerge(kvPairs: ReadableArray, promise: Promise) = legacy(promise) { db ->
    val pairs = kvPairs.toPairs()
    db.transaction {
      val current = db.getValues(pairs.map { it.first })
      pairs.forEach { (key, value) ->
        val old = current[key]
        db.setValue(
          key,
          if (old == null) {
            value
          } else {
            JSONObject(old).deepMerge(JSONObject(value)).toString()
          }
        )
      }
    }
  }

  override fun legacy_getAllKeys(promise: Promise) = legacy(promise) { db ->
    Arguments.createArray().apply {
      db.query(TABLE, arrayOf(KEY), null, null, null, null, null).use {
        while (it.moveToNext()) {
          pushString(it.getString(0))
        }
      }
    }
  }

  override fun legacy_clear(promise: Promise) = legacy(promise) { db ->
    db.delete(TABLE, null, null)
    null
  }
}

private fun JSONObject.deepMerge(other: JSONObject): JSONObject {
  other.keys().forEach { key ->
    val old = optJSONObject(key)
    val new = other.optJSONObject(key)
    put(
      key,
      if (old != null && new != null) {
        old.deepMerge(new)
      } else {
        other.get(key)
      }
    )
  }
  return this
}
