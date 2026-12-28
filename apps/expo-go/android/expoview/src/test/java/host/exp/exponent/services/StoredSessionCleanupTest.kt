package host.exp.exponent.services

import android.content.Context
import android.database.Cursor
import android.database.MatrixCursor
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import host.exp.exponent.TestApplication
import host.exp.exponent.storage.ExponentSharedPreferences
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class StoredSessionCleanupTest {
  private val context: Context = RuntimeEnvironment.getApplication()
  private val preferences = ExponentSharedPreferences(context)

  private val helper = FrameworkSQLiteOpenHelperFactory().create(
    SupportSQLiteOpenHelper.Configuration.builder(context)
      .name("updates-test.db")
      .callback(object : SupportSQLiteOpenHelper.Callback(1) {
        override fun onCreate(db: SupportSQLiteDatabase) {
          db.execSQL("CREATE TABLE updates (id INTEGER PRIMARY KEY, headers TEXT)")
        }

        override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
      })
      .build()
  ).apply { setWriteAheadLoggingEnabled(true) }

  @After
  fun tearDown() = helper.close()

  @Test
  fun removesTheSessionFromTheDatabaseFiles() {
    val database = helper.writableDatabase
    database.execSQL("INSERT INTO updates (headers) VALUES ('{\"Expo-Session\":\"stored-secret\"}'), ('{\"expo-channel-name\":\"main\"}')")

    removeStoredSessions(database, preferences)

    val headers = database.query("SELECT headers FROM updates ORDER BY id").use { cursor ->
      generateSequence { cursor.takeIf { it.moveToNext() } }.map { it.getString(0) }.toList()
    }
    assertEquals(listOf(null, "{\"expo-channel-name\":\"main\"}"), headers)
    assertNoSecretInDatabaseFiles()
  }

  @Test
  fun runsAgainAfterAFailedVacuum() {
    val database = helper.writableDatabase
    removeStoredSessions(database, preferences)
    insertSecret(database)

    database.beginTransaction()
    val interrupted = runCatching { removeStoredSessions(database, preferences) }
    database.setTransactionSuccessful()
    database.endTransaction()
    assertTrue(interrupted.isFailure)

    removeStoredSessions(database, preferences)

    assertNoSecretInDatabaseFiles()
  }

  @Test
  fun runsAgainAfterABusyCheckpoint() {
    val database = helper.writableDatabase
    insertSecret(database)
    val busyDatabase = object : SupportSQLiteDatabase by database {
      override fun query(query: String): Cursor =
        if (query.startsWith("PRAGMA wal_checkpoint")) {
          MatrixCursor(arrayOf("busy", "log", "checkpointed")).apply { addRow(arrayOf(1, -1, -1)) }
        } else {
          database.query(query)
        }
    }
    runCatching { removeStoredSessions(busyDatabase, preferences) }

    removeStoredSessions(database, preferences)

    assertNoSecretInDatabaseFiles()
  }

  @Test
  fun removesTheSessionOfDeletedUpdates() {
    val database = helper.writableDatabase
    insertSecret(database)
    database.execSQL("DELETE FROM updates")

    removeStoredSessions(database, preferences)

    assertNoSecretInDatabaseFiles()
  }

  private fun insertSecret(database: SupportSQLiteDatabase) =
    database.execSQL("INSERT INTO updates (headers) VALUES ('{\"Expo-Session\":\"stored-secret\"}')")

  private fun assertNoSecretInDatabaseFiles() =
    context.getDatabasePath("updates-test.db").parentFile?.listFiles().orEmpty().forEach {
      assertFalse(it.name, it.readBytes().decodeToString().contains("stored-secret"))
    }
}
