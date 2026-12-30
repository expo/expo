package expo.modules.taskmanager

import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import android.os.BadParcelableException
import android.os.Bundle
import android.os.PersistableBundle
import expo.modules.interfaces.taskManager.TaskConsumerInterface
import expo.modules.interfaces.taskManager.TaskExecutionCallback
import expo.modules.interfaces.taskManager.TaskInterface
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowJobScheduler

// API 28 is the last level where JobInfo.Builder.build() rejects a job with no constraint
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class TaskManagerUtilsTest {
  private val scopeKey = "testAppScopeKey"

  private fun stubTask(taskName: String = "testTask") = object : TaskInterface {
    override fun getName(): String = taskName
    override fun getAppScopeKey(): String = scopeKey
    override fun getAppUrl() = "appUrl"
    override fun getConsumer(): TaskConsumerInterface? = null
    override fun getOptions(): Map<String, Any>? = null
    override fun getOptionsBundle(): Bundle? = null
    override fun execute(data: Bundle?, error: Error?) = Unit
    override fun execute(data: Bundle?, error: Error?, callback: TaskExecutionCallback?) = Unit
    override fun setOptions(options: Map<String, Any>?) = Unit
  }

  // A data entry that can be told apart from the others once it has been merged.
  private fun entry(seq: Int) = PersistableBundle().apply { putInt("seq", seq) }

  private fun jobSchedulerOf(context: Context) =
    context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler

  private fun pendingJobsFor(context: Context, taskName: String) =
    jobSchedulerOf(context).allPendingJobs
      .filter { it.extras.getString("taskName") == taskName }
      .sortedBy { it.id }

  // The entries of a job in the order extractDataFromJobParams reads them: keys "0" to "dataSize - 1".
  private fun entriesOf(job: JobInfo): List<Int> {
    val extras = job.extras
    return (0 until extras.getInt("dataSize", 0)).map { extras.getPersistableBundle(it.toString())!!.getInt("seq") }
  }

  // A JobScheduler whose pending list cannot be read, as happens when a chunk of the
  // ParceledListSlice is lost. (A plain JobScheduler subclass cannot be used here:
  // Robolectric tries to attach its abstract ShadowJobScheduler to it.)
  @Implements(className = "android.app.JobSchedulerImpl", isInAndroidSdk = false)
  class UnreadableJobScheduler : ShadowJobScheduler.ShadowJobSchedulerImpl() {
    var scheduleCalls = 0

    @Implementation
    override fun getAllPendingJobs(): List<JobInfo> =
      throw BadParcelableException("Failure retrieving array; only received 60 of 140")

    @Implementation
    override fun schedule(job: JobInfo): Int {
      scheduleCalls++
      return super.schedule(job)
    }
  }

  // A JobScheduler that fails every schedule() call with a binder error.
  @Implements(className = "android.app.JobSchedulerImpl", isInAndroidSdk = false)
  class UnschedulableJobScheduler : ShadowJobScheduler.ShadowJobSchedulerImpl() {
    @Implementation
    override fun schedule(job: JobInfo): Int = throw BadParcelableException("binder failure")
  }

  @Test
  fun `scheduleJob schedules a job that the system accepts`() {
    val context = RuntimeEnvironment.getApplication()

    TaskManagerUtils().scheduleJob(context, stubTask(), listOf(PersistableBundle()))

    val jobScheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
    assertEquals(1, jobScheduler.allPendingJobs.size)
  }

  @Test
  @Config(shadows = [UnreadableJobScheduler::class])
  fun `scheduleJob drops the batch when the pending job list cannot be read`() {
    val context = RuntimeEnvironment.getApplication()

    // Must not throw: scheduleJob runs inside TaskBroadcastReceiver.onReceive.
    TaskManagerUtils().scheduleJob(context, stubTask(), listOf(entry(0)))

    val shadow = Shadow.extract<UnreadableJobScheduler>(jobSchedulerOf(context))
    assertEquals(0, shadow.scheduleCalls)
  }

  @Test
  @Config(shadows = [UnschedulableJobScheduler::class])
  fun `scheduleJob drops the batch when the job cannot be scheduled`() {
    val context = RuntimeEnvironment.getApplication()

    TaskManagerUtils().scheduleJob(context, stubTask(), listOf(entry(0)))

    assertTrue(jobSchedulerOf(context).allPendingJobs.isEmpty())
  }

  @Test
  fun `new data is merged into the newest job once a task has PER_TASK_MERGE_THRESHOLD jobs pending`() {
    val context = RuntimeEnvironment.getApplication()
    val utils = TaskManagerUtils()
    val task = stubTask()

    repeat(25) { utils.scheduleJob(context, task, listOf(entry(it))) }

    val jobs = pendingJobsFor(context, "testTask")
    assertEquals(20, jobs.size)
    assertEquals((0 until 20).toList(), jobs.map { it.id })
    // Older jobs are left exactly as they were scheduled.
    for (i in 0 until 19) {
      assertEquals(listOf(i), entriesOf(jobs[i]))
    }
    // The newest job took every later batch, in order.
    assertEquals(listOf(19, 20, 21, 22, 23, 24), entriesOf(jobs[19]))

    // Another task is counted separately and still gets a job of its own.
    utils.scheduleJob(context, stubTask("otherTask"), listOf(entry(100)))

    assertEquals(20, pendingJobsFor(context, "testTask").size)
    val otherJobs = pendingJobsFor(context, "otherTask")
    assertEquals(1, otherJobs.size)
    assertEquals(20, otherJobs[0].id)
    assertEquals(listOf(100), entriesOf(otherJobs[0]))
  }

  @Test
  fun `a merged job keeps at most MAX_MERGED_DATA_ENTRIES entries, oldest dropped first`() {
    val context = RuntimeEnvironment.getApplication()
    val utils = TaskManagerUtils()
    val task = stubTask()

    repeat(19) { utils.scheduleJob(context, task, listOf(entry(it))) }
    // A fresh job stores its whole batch: 65 entries under the keys "0" to "64".
    utils.scheduleJob(context, task, (19 until 84).map { entry(it) })
    assertEquals(65, pendingJobsFor(context, "testTask")[19].extras.getInt("dataSize"))

    // The 20th job is pending, so this batch is merged: 65 + 3 entries, capped at 60.
    utils.scheduleJob(context, task, listOf(entry(84), entry(85), entry(86)))

    val jobs = pendingJobsFor(context, "testTask")
    assertEquals(20, jobs.size)
    val merged = jobs[19]
    val extras = merged.extras
    assertEquals(19, merged.id)
    assertEquals(60, extras.getInt("dataSize"))
    // The oldest eight entries (19 to 26) are gone; the rest follow in order under the keys "0" to "59".
    assertEquals((27 until 87).toList(), entriesOf(merged))
    for (key in 60 until 65) {
      assertFalse("stale key $key", extras.containsKey(key.toString()))
    }
    // The task identity extras survive the rebuild.
    assertEquals(1, extras.getInt("expo.modules.taskManager"))
    assertEquals(scopeKey, extras.getString("appId"))
    assertEquals("testTask", extras.getString("taskName"))
    for (i in 0 until 19) {
      assertEquals(listOf(i), entriesOf(jobs[i]))
    }
  }

  @Test
  fun `merging tolerates a job whose dataSize is negative`() {
    val context = RuntimeEnvironment.getApplication()
    val utils = TaskManagerUtils()
    val task = stubTask()

    repeat(19) { utils.scheduleJob(context, task, listOf(entry(it))) }
    val corruptExtras = PersistableBundle().apply {
      putInt("expo.modules.taskManager", 1)
      putString("appId", scopeKey)
      putString("taskName", "testTask")
      putInt("dataSize", -3)
    }
    val corruptJob = JobInfo.Builder(19, ComponentName(context, TaskJobService::class.java))
      .setExtras(corruptExtras)
      .setOverrideDeadline(60 * 1000)
      .build()
    jobSchedulerOf(context).schedule(corruptJob)

    utils.scheduleJob(context, task, listOf(entry(50)))

    val merged = pendingJobsFor(context, "testTask")[19]
    assertEquals(1, merged.extras.getInt("dataSize"))
    assertEquals(listOf(50), entriesOf(merged))
  }
}
