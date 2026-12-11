package expo.modules.appmetrics.crashreporting

import android.app.ActivityManager
import android.app.Application
import android.app.ApplicationExitInfo
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowActivityManager

@RunWith(RobolectricTestRunner::class)
class ExitInfoProviderImplTest {
  private val context: Context
    get() = ApplicationProvider.getApplicationContext()

  private fun seedExitInfo(
    reason: Int = ApplicationExitInfo.REASON_CRASH,
    status: Int = 0,
    timestamp: Long = 1_700_000_000_000,
    pid: Int = 123,
    processName: String = Application.getProcessName(),
    description: String? = null,
    importance: Int = ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
  ) {
    val activityManager = context.getSystemService(ActivityManager::class.java)
    val builder = ShadowActivityManager.ApplicationExitInfoBuilder.newBuilder()
      .setReason(reason)
      .setStatus(status)
      .setImportance(importance)
      .setTimestamp(timestamp)
      .setPid(pid)
      .setProcessName(processName)
    description?.let { builder.setDescription(it) }
    shadowOf(activityManager).addApplicationExitInfo(builder.build())
  }

  @Test
  @Config(manifest = Config.NONE, sdk = [30])
  fun `maps exit records into ExitRecord`() {
    seedExitInfo(
      reason = ApplicationExitInfo.REASON_CRASH_NATIVE,
      status = 11,
      timestamp = 1_700_000_000_000,
      pid = 123,
      description = "Native crash"
    )

    val records = ExitInfoProviderImpl(context).getExitRecords()

    val record = records.single()
    assertEquals(ApplicationExitInfo.REASON_CRASH_NATIVE, record.reason)
    assertEquals(11, record.status)
    assertEquals(1_700_000_000_000, record.timestampMillis)
    assertEquals(123, record.pid)
    assertEquals("Native crash", record.description)
  }

  @Test
  @Config(manifest = Config.NONE, sdk = [30])
  fun `filters out records from other processes of the package`() {
    // ApplicationExitInfo reports every process of the package; a future
    // `:background` worker's death must not be attributed to the main session.
    seedExitInfo(processName = Application.getProcessName(), pid = 1)
    seedExitInfo(processName = "com.example.app:background", pid = 2)

    val records = ExitInfoProviderImpl(context).getExitRecords()

    assertEquals(listOf(1), records.map { it.pid })
  }

  @Test
  @Config(manifest = Config.NONE, sdk = [28])
  fun `returns no records below API 30`() {
    assertEquals(emptyList<ExitRecord>(), ExitInfoProviderImpl(context).getExitRecords())
  }

  @Test
  @Config(manifest = Config.NONE, sdk = [30])
  fun `retains background SIGKILL records without counting them as crashes`() {
    val signaled = ApplicationExitInfo.REASON_SIGNALED
    val cached = ActivityManager.RunningAppProcessInfo.IMPORTANCE_CACHED
    seedExitInfo(reason = signaled, status = 9, pid = 1, importance = cached)
    seedExitInfo(reason = signaled, status = 9, pid = 2)
    seedExitInfo(
      reason = signaled,
      status = 9,
      pid = 3,
      importance = ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE
    )
    seedExitInfo(reason = signaled, status = 11, pid = 4, importance = cached)

    val records = ExitInfoProviderImpl(context).getExitRecords().associateBy { it.pid }

    assertEquals(setOf(1, 2, 3, 4), records.keys)
    assertEquals(setOf(2, 3, 4), records.filterValues { it.isStandaloneCrash }.keys)
  }
}
