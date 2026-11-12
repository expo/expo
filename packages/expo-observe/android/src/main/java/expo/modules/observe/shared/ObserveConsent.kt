package expo.modules.observe.shared

import android.app.Application
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.content.edit
import expo.modules.observe.shared.crashreporting.CrashFileFormat
import expo.modules.observe.shared.crashreporting.ExitInfoProvider
import expo.modules.observe.shared.crashreporting.ExitInfoProviderImpl
import expo.modules.observe.shared.jserrors.PendingErrorStore
import expo.modules.observe.shared.storage.MetricsDatabase
import expo.modules.kotlin.exception.CodedException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.locks.ReentrantReadWriteLock
import kotlin.concurrent.withLock

/**
 * Whether the user consented to Observe collecting data. While not granted, app metrics stores
 * nothing and Observe sends nothing.
 */
internal object ObserveConsent {
  // Null until the application start hook calls `load`. Not granted while null, so nothing is
  // collected if the hook never runs.
  @Volatile
  private var granted: Boolean? = null

  val isGranted: Boolean
    get() = granted == true

  internal val isLoaded: Boolean
    get() = granted != null

  // After a revoke, a grant in the same process only saves the value.
  private var hasRevoked = false

  /** Reads the saved consent value, else the manifest value that the `expo-observe` config plugin writes. */
  @Synchronized
  fun load(context: Context) {
    hasRevoked = false
    granted = try {
      loadGranted(context)
    } catch (e: Exception) {
      Log.w(TAG, "[AppMetrics] Could not initialize Observe consent. Collection will retry on the next launch.", e)
      false
    }
  }

  private fun loadGranted(context: Context): Boolean {
    val savedConsent = AppMetricsPreferences.getObserveConsent(context)
    val deferredGrant = savedConsent == GRANTED_AT_NEXT_LAUNCH
    if (!deferredGrant) {
      if (!resolve(savedConsent, readManifestConsent(context))) {
        return false
      }
      if (AppMetricsPreferences.hasLastProcessedExitTimestamp(context)) {
        return true
      }
    }

    // The exit records are filtered by process name, so a secondary process would save a cutoff that
    // misses the crashes of the main process. Collection waits for the main process to save it.
    if (!isMainProcess(context)) {
      return false
    }

    // The exit records that exist now are from processes without consent, so the cursor skips them.
    // The cutoff is the newest record time, not the current time: a record can be later than the
    // current time, for example after the device clock moved back.
    val cutoff = readExitCutoff(ExitInfoProvider(ExitInfoProviderImpl(context)::readExitRecords))
    return if (deferredGrant) {
      // A grant after a revoke must skip exits since the revoke even if the old cursor survived.
      AppMetricsPreferences.saveObserveConsent(context, GRANTED, lastProcessedExitMillis = cutoff)
    } else {
      AppMetricsPreferences.saveExitCutoff(context, cutoff)
    }
  }

  internal data class Update(val changed: Boolean, val isSaved: Boolean)

  /**
   * Saves the value and changes the gate. A grant after a revoke changes it only at the next launch.
   * A grant in a secondary process changes it only at the next launch of the main process.
   * When the save fails, a revoke still closes the gate, but a grant changes nothing: the next
   * launch would read the earlier value. A first grant that cannot read the exit records throws
   * and saves nothing.
   */
  @Synchronized
  internal fun update(
    context: Context,
    granted: Boolean,
    exitInfoProvider: ExitInfoProvider = ExitInfoProvider(ExitInfoProviderImpl(context)::readExitRecords)
  ): Update {
    // Only the main process can save the crash cutoff, see `loadGranted`.
    val deferGrant = granted && !isGranted && (hasRevoked || !isMainProcess(context))
    val isSaved = when {
      // A failed revoke keeps its value in memory, so a later write of the file saves it.
      !granted -> AppMetricsPreferences.saveObserveConsent(context, NOT_GRANTED, keepOnFailure = true)
      isGranted -> AppMetricsPreferences.saveObserveConsent(context, GRANTED)
      deferGrant -> AppMetricsPreferences.saveObserveConsent(context, GRANTED_AT_NEXT_LAUNCH)
      // The exit records that exist now are from before the grant, so the crash cursor skips them.
      // In the same write as the consent, so no launch reads `granted` without the cursor.
      else -> AppMetricsPreferences.saveObserveConsent(
        context,
        GRANTED,
        lastProcessedExitMillis = readExitCutoff(exitInfoProvider)
      )
    }
    if (granted == isGranted || (granted && (deferGrant || !isSaved))) {
      return Update(changed = false, isSaved = isSaved)
    }
    if (granted) {
      // Before the gate opens, so no reader sees the stored settings without them.
      ConsentGatedPreferences.saveUnsavedValues(context)
    }
    this.granted = granted
    hasRevoked = hasRevoked || !granted
    return Update(changed = true, isSaved = isSaved)
  }

  // `Application.getProcessName` needs API 28. Below API 30 there are no exit records to read.
  internal fun isMainProcess(context: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.R ||
      Application.getProcessName() == (context.applicationInfo.processName ?: context.packageName)

  private fun readExitCutoff(exitInfoProvider: ExitInfoProvider): Long =
    try {
      exitInfoProvider.getExitRecords().maxOfOrNull { it.timestampMillis } ?: 0L
    } catch (e: Exception) {
      throw ExitRecordsUnavailableException(e)
    }

  // Null when the manifest has no value. An empty string, which is an unknown value, when the
  // value is not a string or the manifest cannot be read.
  private fun readManifestConsent(context: Context): String? =
    try {
      val metaData = context.packageManager
        .getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
        .metaData
      if (metaData?.containsKey(CONSENT_META_DATA) == true) {
        metaData.getString(CONSENT_META_DATA).orEmpty()
      } else {
        null
      }
    } catch (e: Exception) {
      Log.w(TAG, "[AppMetrics] Failed to read the Observe consent from `AndroidManifest.xml`", e)
      ""
    }

  /** Consent from the saved value, else from the manifest `meta-data` value, granted when both are absent. */
  internal fun resolve(savedConsent: String?, consent: String?): Boolean {
    if (savedConsent != null) {
      return savedConsent == GRANTED
    }
    if (consent == null) {
      return true
    }
    if (consent != GRANTED && consent != NOT_GRANTED) {
      Log.w(
        TAG,
        "[AppMetrics] The `$CONSENT_META_DATA` meta-data in `AndroidManifest.xml` is '$consent', which is not " +
          "'granted' or 'not-granted', so Observe stays inactive. Set the `consent` option of the " +
          "`expo-observe` config plugin to 'granted' or 'not-granted', then run prebuild again."
      )
    }
    return consent == GRANTED
  }

  private const val CONSENT_META_DATA = "expo.modules.observe.CONSENT"
  private const val GRANTED = "granted"
  private const val NOT_GRANTED = "not-granted"

  // Saved by a grant after a revoke or in a secondary process. The next launch of the main process
  // saves `GRANTED` in its place.
  private const val GRANTED_AT_NEXT_LAUNCH = "granted-at-next-launch"
}

internal class ExitRecordsUnavailableException(cause: Exception) : CodedException(
  "Observe could not read the app exit records from the system, so collection did not start. Observe needs them " +
    "to skip crashes from before the grant. Call setConsent('granted') again.",
  cause
)

private val crashFilesLock = ReentrantReadWriteLock()

// Fatal error writers must never wait for cleanup. Only deletion needs exclusive access.
internal inline fun <T> writeCrashFileIfGranted(write: () -> T): T? {
  val lock = crashFilesLock.readLock()
  if (!lock.tryLock()) {
    return null
  }
  try {
    if (!ObserveConsent.isGranted) {
      return null
    }
    return write()
  } finally {
    lock.unlock()
  }
}

/**
 * Deletes the stored data at a launch without consent. A secondary process can wait for the main
 * process to save the crash cutoff, so only the main process deletes.
 */
internal fun deleteStoredDataIfNotGranted(context: Context) {
  if (!ObserveConsent.isGranted && ObserveConsent.isMainProcess(context)) {
    deleteStoredData(context)
  }
}

/** Deletes the metrics database, the crash files, the pending-error files, and the settings. */
internal fun deleteStoredData(context: Context) {
  context.deleteDatabase(MetricsDatabase.NAME)
  crashFilesLock.writeLock().withLock {
    CrashFileFormat.crashesDir(context).deleteRecursively()
    PendingErrorStore.directory(context).deleteRecursively()
  }
  AppMetricsPreferences.deleteStoredSettings(context)
}

/** Shared preferences that save nothing while consent is not granted. */
internal class ConsentGatedPreferences(private val name: String) {
  // Values set without consent. The app sends its config at startup, before the user can grant
  // consent. The first grant saves these values, so Observe does not send with the defaults.
  private val unsavedValues = ConcurrentHashMap<String, Any>()

  init {
    stores.add(this)
  }

  fun getString(context: Context, key: String): String? =
    read(inMemory = { unsavedValues[key] as? String }, stored = { preferences(context).getString(key, null) })

  fun getLong(context: Context, key: String, defaultValue: Long): Long =
    read(
      inMemory = { unsavedValues[key] as? Long ?: defaultValue },
      stored = { preferences(context).getLong(key, defaultValue) }
    )

  /** With `commit`, the value is on disk when this returns. */
  fun putString(context: Context, key: String, value: String, commit: Boolean = true) {
    write(inMemory = { unsavedValues[key] = value }, stored = { preferences(context).edit(commit) { putString(key, value) } })
  }

  fun putLong(context: Context, key: String, value: Long) {
    write(inMemory = { unsavedValues[key] = value }, stored = { preferences(context).edit(commit = true) { putLong(key, value) } })
  }

  fun remove(context: Context, key: String) {
    write(inMemory = { unsavedValues.remove(key) }, stored = { preferences(context).edit(commit = true) { remove(key) } })
  }

  // `update` changes the gate under the same lock. So a write cannot land in memory after the first
  // grant saved those values, or in storage after a revoke closed the gate and deleted the settings.
  private inline fun write(inMemory: () -> Unit, stored: () -> Unit) {
    synchronized(ObserveConsent) {
      if (ObserveConsent.isGranted) {
        stored()
      } else {
        inMemory()
      }
    }
  }

  // Like `write`, but a read with consent does not wait for the lock: a stale value read during a
  // transition changes nothing on disk.
  private inline fun <T> read(inMemory: () -> T, stored: () -> T): T {
    if (!ObserveConsent.isGranted) {
      synchronized(ObserveConsent) {
        if (!ObserveConsent.isGranted) {
          return inMemory()
        }
      }
    }
    return stored()
  }

  /** Deletes the settings file. Runs at a launch without consent and at a revoke. */
  fun delete(context: Context) {
    context.deleteSharedPreferences(name)
  }

  private fun preferences(context: Context) = context.getSharedPreferences(name, Context.MODE_PRIVATE)

  companion object {
    // A store that was never created holds no values in memory, so this list has every such value.
    private val stores = CopyOnWriteArrayList<ConsentGatedPreferences>()

    /** Saves the values kept in memory, then forgets them. Runs at the first grant. */
    internal fun saveUnsavedValues(context: Context) {
      for (store in stores) {
        if (store.unsavedValues.isEmpty()) {
          continue
        }
        store.preferences(context).edit(commit = true) {
          for ((key, value) in store.unsavedValues) {
            when (value) {
              is String -> putString(key, value)
              is Long -> putLong(key, value)
            }
          }
        }
        store.unsavedValues.clear()
      }
    }
  }
}
