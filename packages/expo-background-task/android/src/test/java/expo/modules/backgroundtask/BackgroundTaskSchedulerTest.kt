package expo.modules.backgroundtask

import android.content.Context
import android.util.Log
import androidx.test.core.app.ApplicationProvider
import androidx.work.Configuration
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.testing.WorkManagerTestInitHelper
import org.junit.After
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.concurrent.Executor

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class BackgroundTaskSchedulerTest {
  private val context = ApplicationProvider.getApplicationContext<Context>()

  /**
   * Simulates the WorkManager database of a slow device: every WorkManager operation waits before it runs.
   */
  @Before
  fun initializeSlowWorkManager() {
    val slowExecutor = Executor { runnable ->
      Thread {
        Thread.sleep(300)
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
  }

  /**
   * The scheduler is a singleton, so every test ends with one registered task and it's removed here.
   */
  @After
  fun unregisterTask() {
    BackgroundTaskScheduler.unregisterTask(context)
    assertNotNull("the worker was never cancelled", awaitWorker { it.state.isFinished })
  }

  /**
   * On a cold headless start registerTask is called on the main thread, so it must return right away,
   * and the worker must still end up enqueued.
   */
  @Test
  fun registerTaskDoesNotBlockTheCallerOnASlowWorkManager() {
    val start = System.nanoTime()
    BackgroundTaskScheduler.registerTask(context, 15)
    val heldMs = (System.nanoTime() - start) / 1_000_000

    val worker = awaitWorker { it.state == WorkInfo.State.ENQUEUED }

    assertTrue("registerTask blocked the caller for $heldMs ms", heldMs < 500)
    assertNotNull("the worker was never enqueued", worker)
  }

  /**
   * Registering right after unregistering, for example to change the interval, must wait until the old
   * worker is cancelled. Otherwise it finds that worker still enqueued and doesn't schedule a new one.
   */
  @Test
  fun registerTaskRightAfterUnregisterTaskSchedulesANewWorker() {
    BackgroundTaskScheduler.registerTask(context, 15)
    val oldWorker = awaitWorker { it.state == WorkInfo.State.ENQUEUED }
    assertNotNull("the first worker was never enqueued", oldWorker)

    BackgroundTaskScheduler.unregisterTask(context)
    BackgroundTaskScheduler.registerTask(context, 30)

    val newWorker = awaitWorker { it.state == WorkInfo.State.ENQUEUED && it.id != oldWorker?.id }
    assertNotNull("the task is registered, but no new worker was enqueued", newWorker)
  }

  /**
   * Waits up to 30 s for a worker that matches the condition, and returns null if there is none.
   */
  private fun awaitWorker(condition: (WorkInfo) -> Boolean): WorkInfo? {
    val workManager = WorkManager.getInstance(context)
    val deadline = System.currentTimeMillis() + 30_000
    while (System.currentTimeMillis() < deadline) {
      workManager.getWorkInfosForUniqueWork("EXPO_BACKGROUND_WORKER").get().firstOrNull(condition)?.let {
        return it
      }
      Thread.sleep(200)
    }
    return null
  }
}
