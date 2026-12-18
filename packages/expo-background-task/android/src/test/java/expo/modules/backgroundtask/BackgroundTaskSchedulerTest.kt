package expo.modules.backgroundtask

import android.content.Context
import android.util.Log
import androidx.test.core.app.ApplicationProvider
import androidx.work.Configuration
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.testing.WorkManagerTestInitHelper
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.concurrent.Executor

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class BackgroundTaskSchedulerTest {
  /**
   * Simulates the WorkManager database of a slow device: every WorkManager operation waits
   * 2 s before it runs. On a cold headless start registerTask is called on the main thread,
   * so it must return right away, and the worker must still end up enqueued.
   */
  @Test
  fun registerTaskDoesNotBlockTheCallerOnASlowWorkManager() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val slowExecutor = Executor { runnable ->
      Thread {
        Thread.sleep(2_000)
        runnable.run()
      }.start()
    }
    WorkManagerTestInitHelper.initializeTestWorkManager(
      context,
      Configuration.Builder()
        .setExecutor(slowExecutor)
        .setTaskExecutor(slowExecutor)
        .setMinimumLoggingLevel(Log.DEBUG)
        .build()
    )

    val start = System.nanoTime()
    BackgroundTaskScheduler.registerTask(context, 15)
    val heldMs = (System.nanoTime() - start) / 1_000_000

    val workManager = WorkManager.getInstance(context)
    var infos: List<WorkInfo> = emptyList()
    val deadline = System.currentTimeMillis() + 30_000
    while (System.currentTimeMillis() < deadline) {
      infos = workManager.getWorkInfosForUniqueWork("EXPO_BACKGROUND_WORKER").get()
      if (infos.isNotEmpty()) break
      Thread.sleep(200)
    }

    assertTrue("registerTask blocked the caller for $heldMs ms", heldMs < 500)
    assertTrue("the worker was never enqueued", infos.isNotEmpty())
  }
}
