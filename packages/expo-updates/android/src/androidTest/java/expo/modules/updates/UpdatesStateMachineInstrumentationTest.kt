package expo.modules.updates

import androidx.test.internal.runner.junit4.AndroidJUnit4ClassRunner
import androidx.test.platform.app.InstrumentationRegistry
import expo.modules.updates.events.IUpdatesEventManager
import expo.modules.updates.events.IUpdatesEventManagerObserver
import expo.modules.updates.logging.UpdatesLogReader
import expo.modules.updates.logging.UpdatesLogger
import expo.modules.updates.statemachine.UpdatesStateContext
import expo.modules.updates.statemachine.UpdatesStateEvent
import expo.modules.updates.statemachine.UpdatesStateEventType
import expo.modules.updates.statemachine.UpdatesStateMachine
import expo.modules.updates.statemachine.UpdatesStateValue
import org.json.JSONObject
import org.junit.Assert
import org.junit.Test
import org.junit.runner.RunWith
import java.lang.reflect.Field
import java.lang.reflect.InvocationTargetException
import java.lang.reflect.Method
import java.util.Date

@RunWith(AndroidJUnit4ClassRunner::class)
class UpdatesStateMachineInstrumentationTest {
  private fun UpdatesStateMachine.processEventTest(event: UpdatesStateEvent) {
    val method: Method = UpdatesStateMachine::class.java.getDeclaredMethod("processEvent", UpdatesStateEvent::class.java)
    method.isAccessible = true

    try {
      method.invoke(this, event)
    } catch (e: InvocationTargetException) {
      throw e.targetException
    }
  }

  private fun UpdatesStateMachine.resetAndIncrementRestartCountTest() {
    val method: Method = UpdatesStateMachine::class.java.getDeclaredMethod("resetAndIncrementRestartCount")
    method.isAccessible = true

    try {
      method.invoke(this)
    } catch (e: InvocationTargetException) {
      throw e.targetException
    }
  }

  private fun UpdatesStateMachine.getState(): UpdatesStateValue {
    val field: Field = UpdatesStateMachine::class.java.getDeclaredField("state")
    field.isAccessible = true
    return field.get(this) as UpdatesStateValue
  }

  private val androidContext = InstrumentationRegistry.getInstrumentation().context
  private val logger = UpdatesLogger(androidContext.filesDir)

  /**
   * Waits for the warning the state machine writes when it drops an event. The persistent file log
   * handler writes asynchronously, so the entry may not be readable the moment the event returns.
   */
  private fun assertDroppedEventWarning(
    since: Date,
    state: UpdatesStateValue,
    eventType: UpdatesStateEventType
  ) {
    val expected = "invalid transition requested, event dropped: state = $state, event = $eventType"
    val reader = UpdatesLogReader(androidContext.filesDir)
    val deadline = System.currentTimeMillis() + 5000
    var logs: List<String> = emptyList()
    while (System.currentTimeMillis() < deadline) {
      logs = reader.getLogEntries(since)
      if (logs.any { it.contains(expected) }) {
        return
      }
      Thread.sleep(100)
    }
    Assert.fail("Expected a warning \"$expected\", got: $logs")
  }

  // Test classes
  class TestStateChangeEventManager : IUpdatesEventManager {
    var lastContext: UpdatesStateContext? = null
    var sendCount = 0
    override fun setObserver(observer: IUpdatesEventManagerObserver) = Unit
    override fun removeObserver(observer: IUpdatesEventManagerObserver) = Unit
    override fun sendStateMachineContextEvent(context: UpdatesStateContext) {
      lastContext = context
      sendCount++
    }
  }

  @Test
  fun test_defaultState() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())
    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())
  }

  @Test
  fun test_sequenceNumbers() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())
    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())

    Assert.assertEquals(0, machine.context.sequenceNumber)

    machine.processEventTest(UpdatesStateEvent.StartStartup())
    machine.processEventTest(UpdatesStateEvent.Check())
    machine.processEventTest(UpdatesStateEvent.CheckCompleteUnavailable())
    machine.processEventTest(UpdatesStateEvent.EndStartup())

    Assert.assertEquals(4, machine.context.sequenceNumber)
  }

  @Test
  fun test_restart() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())
    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())

    Assert.assertEquals(false, machine.context.isRestarting)
    machine.processEventTest(UpdatesStateEvent.Restart())
    Assert.assertEquals(true, machine.context.isRestarting)
    Assert.assertEquals(1, machine.context.sequenceNumber)

    machine.resetAndIncrementRestartCountTest()
    Assert.assertEquals(1, machine.context.restartCount)
    Assert.assertEquals(false, machine.context.isRestarting)
    Assert.assertEquals(2, machine.context.sequenceNumber)
  }

  @Test
  fun test_handleStartStartupAndEndStartup() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())

    machine.processEventTest(UpdatesStateEvent.StartStartup())

    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())
    Assert.assertTrue(testStateChangeEventManager.lastContext!!.isStartupProcedureRunning)

    machine.processEventTest(UpdatesStateEvent.EndStartup())

    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())
    Assert.assertFalse(testStateChangeEventManager.lastContext!!.isStartupProcedureRunning)
  }

  @Test
  fun test_handleCheckAndCheckCompleteAvailable() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())

    machine.processEventTest(UpdatesStateEvent.Check())

    Assert.assertEquals(UpdatesStateValue.Checking, machine.getState())
    Assert.assertTrue(testStateChangeEventManager.lastContext!!.isChecking)

    machine.processEventTest(
      UpdatesStateEvent.CheckCompleteWithUpdate(
        JSONObject("{\"updateId\":\"0000-xxxx\"}")
      )
    )
    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())
    Assert.assertFalse(machine.context.isChecking)
    Assert.assertTrue(machine.context.isUpdateAvailable)
    Assert.assertFalse(machine.context.isUpdatePending)
    Assert.assertEquals("0000-xxxx", machine.context.latestManifest?.get("updateId"))
    Assert.assertFalse(testStateChangeEventManager.lastContext!!.isChecking)
    Assert.assertTrue(testStateChangeEventManager.lastContext!!.isUpdateAvailable)
    Assert.assertFalse(testStateChangeEventManager.lastContext!!.isUpdatePending)
  }

  @Test
  fun test_handleCheckCompleteUnavailable() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())

    machine.processEventTest(UpdatesStateEvent.Check())

    Assert.assertEquals(UpdatesStateValue.Checking, machine.getState())
    Assert.assertTrue(testStateChangeEventManager.lastContext!!.isChecking)

    machine.processEventTest(UpdatesStateEvent.CheckCompleteUnavailable())

    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())
    Assert.assertFalse(machine.context.isChecking)
    Assert.assertFalse(machine.context.isUpdateAvailable)
    Assert.assertFalse(machine.context.isUpdatePending)
    Assert.assertNull(machine.context.latestManifest)

    Assert.assertFalse(testStateChangeEventManager.lastContext!!.isChecking)
    Assert.assertFalse(testStateChangeEventManager.lastContext!!.isUpdateAvailable)
    Assert.assertFalse(testStateChangeEventManager.lastContext!!.isUpdatePending)
    Assert.assertNull(testStateChangeEventManager.lastContext!!.latestManifest)
  }

  @Test
  fun test_handleCompletedDownloadWithUpdate() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())

    machine.processEventTest(UpdatesStateEvent.Download())

    Assert.assertEquals(UpdatesStateValue.Downloading, machine.getState())
    Assert.assertTrue(testStateChangeEventManager.lastContext!!.isDownloading)

    machine.processEventTest(
      UpdatesStateEvent.DownloadCompleteWithUpdate(
        JSONObject("{\"updateId\":\"0000-xxxx\"}")
      )
    )
    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())

    Assert.assertFalse(machine.context.isDownloading)
    Assert.assertNull(machine.context.downloadError)
    Assert.assertEquals("0000-xxxx", machine.context.latestManifest?.get("updateId"))
    Assert.assertEquals("0000-xxxx", machine.context.downloadedManifest?.get("updateId"))
    Assert.assertTrue(machine.context.isUpdateAvailable)
    Assert.assertTrue(machine.context.isUpdatePending)

    Assert.assertFalse(testStateChangeEventManager.lastContext!!.isDownloading)
    Assert.assertNull(testStateChangeEventManager.lastContext!!.downloadError)
    Assert.assertEquals("0000-xxxx", testStateChangeEventManager.lastContext!!.latestManifest?.get("updateId"))
    Assert.assertEquals("0000-xxxx", testStateChangeEventManager.lastContext!!.downloadedManifest?.get("updateId"))
    Assert.assertTrue(testStateChangeEventManager.lastContext!!.isUpdateAvailable)
    Assert.assertTrue(testStateChangeEventManager.lastContext!!.isUpdatePending)
  }

  @Test
  fun should_handle_completed_download_with_rollback() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())

    machine.processEventTest(UpdatesStateEvent.Download())
    Assert.assertEquals(UpdatesStateValue.Downloading, machine.getState())

    machine.processEventTest(UpdatesStateEvent.DownloadCompleteWithRollback())
    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())
    Assert.assertFalse(machine.context.isDownloading)
    Assert.assertNull(machine.context.downloadError)
    Assert.assertTrue(machine.context.isUpdatePending)
  }

  @Test
  fun test_handleDownloadProgress() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())

    machine.processEventTest(UpdatesStateEvent.Download())
    Assert.assertEquals(UpdatesStateValue.Downloading, machine.getState())
    Assert.assertEquals(0.0, testStateChangeEventManager.lastContext!!.downloadProgress, 0.001)

    machine.processEventTest(UpdatesStateEvent.DownloadProgress(0.5))
    Assert.assertEquals(UpdatesStateValue.Downloading, machine.getState())
    Assert.assertEquals(0.5, testStateChangeEventManager.lastContext!!.downloadProgress, 0.001)

    machine.processEventTest(UpdatesStateEvent.DownloadCompleteUnavailable())
    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())
    Assert.assertEquals(1.0, testStateChangeEventManager.lastContext!!.downloadProgress, 0.001)
  }

  @Test
  fun test_downloadProgressIsSentOncePerOnePercentStep() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())

    machine.processEventTest(UpdatesStateEvent.Download())
    val assetCount = 556
    for (asset in 0 until assetCount) {
      for (chunk in 1..4) {
        machine.processEventTest(UpdatesStateEvent.DownloadProgress((asset + chunk / 4.0) / assetCount))
      }
    }

    Assert.assertEquals(101, testStateChangeEventManager.sendCount)
    Assert.assertEquals(1.0, testStateChangeEventManager.lastContext!!.downloadProgress, 0.0)
  }

  @Test
  fun test_downloadProgressIsOneWhenADownloadCompletes() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())

    machine.processEventTest(UpdatesStateEvent.Download())
    machine.processEventTest(UpdatesStateEvent.DownloadProgress(0.5))
    machine.processEventTest(UpdatesStateEvent.DownloadCompleteWithUpdate(JSONObject("{\"updateId\":\"0000-xxxx\"}")))
    Assert.assertEquals(1.0, testStateChangeEventManager.lastContext!!.downloadProgress, 0.0)

    machine.processEventTest(UpdatesStateEvent.Download())
    machine.processEventTest(UpdatesStateEvent.DownloadCompleteWithRollback())
    Assert.assertEquals(1.0, testStateChangeEventManager.lastContext!!.downloadProgress, 0.0)
  }

  @Test
  fun test_handleRollback() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())
    val commitTime = Date()
    machine.processEventTest(UpdatesStateEvent.Check())

    Assert.assertEquals(UpdatesStateValue.Checking, machine.getState())
    Assert.assertTrue(testStateChangeEventManager.lastContext!!.isChecking)

    machine.processEventTest(UpdatesStateEvent.CheckCompleteWithRollback(commitTime))
    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())

    Assert.assertFalse(machine.context.isChecking)
    Assert.assertNull(machine.context.checkError)
    Assert.assertTrue(machine.context.isUpdateAvailable)
    Assert.assertFalse(machine.context.isUpdatePending)
    Assert.assertEquals(commitTime, machine.context.rollback?.commitTime)

    Assert.assertFalse(testStateChangeEventManager.lastContext!!.isChecking)
    Assert.assertNull(testStateChangeEventManager.lastContext!!.checkError)
    Assert.assertTrue(testStateChangeEventManager.lastContext!!.isUpdateAvailable)
    Assert.assertFalse(testStateChangeEventManager.lastContext!!.isUpdatePending)
    Assert.assertEquals(commitTime, testStateChangeEventManager.lastContext!!.rollback?.commitTime)
  }

  @Test
  fun test_checkError() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())

    machine.processEventTest(UpdatesStateEvent.Check())

    Assert.assertEquals(UpdatesStateValue.Checking, machine.getState())
    Assert.assertTrue(testStateChangeEventManager.lastContext!!.isChecking)

    machine.processEventTest(
      UpdatesStateEvent.CheckError("A serious error has occurred")
    )
    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())

    Assert.assertFalse(machine.context.isChecking)
    Assert.assertNotNull(machine.context.checkError)
    Assert.assertFalse(machine.context.isUpdateAvailable)
    Assert.assertFalse(machine.context.isUpdatePending)
    Assert.assertNull(machine.context.rollback)

    Assert.assertFalse(testStateChangeEventManager.lastContext!!.isChecking)
    Assert.assertNotNull(testStateChangeEventManager.lastContext!!.checkError)
    Assert.assertFalse(testStateChangeEventManager.lastContext!!.isUpdateAvailable)
    Assert.assertFalse(testStateChangeEventManager.lastContext!!.isUpdatePending)
    Assert.assertNull(testStateChangeEventManager.lastContext!!.rollback)
  }

  @Test
  fun test_invalidTransitions() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, UpdatesStateValue.entries.toSet())
    machine.processEventTest(UpdatesStateEvent.Check())
    Assert.assertEquals(UpdatesStateValue.Checking, machine.getState())

    // An event that is not allowed from the current state is dropped with a warning rather than
    // throwing, and the state does not change
    val since = Date(Date().time - 1000)

    machine.processEventTest(UpdatesStateEvent.Download())
    Assert.assertEquals(UpdatesStateValue.Checking, machine.getState())

    machine.processEventTest(UpdatesStateEvent.DownloadCompleteUnavailable())
    Assert.assertEquals(UpdatesStateValue.Checking, machine.getState())

    assertDroppedEventWarning(since, UpdatesStateValue.Checking, UpdatesStateEventType.Download)
    assertDroppedEventWarning(since, UpdatesStateValue.Checking, UpdatesStateEventType.DownloadCompleteUnavailable)
  }

  @Test
  fun test_invalidStateValues() {
    val testStateChangeEventManager = TestStateChangeEventManager()
    // can only be idle
    val machine = UpdatesStateMachine(logger, testStateChangeEventManager, setOf(UpdatesStateValue.Idle))

    // An event whose destination state is not a valid state value is dropped the same way
    val since = Date(Date().time - 1000)

    machine.processEventTest(UpdatesStateEvent.Download())
    Assert.assertEquals(UpdatesStateValue.Idle, machine.getState())

    assertDroppedEventWarning(since, UpdatesStateValue.Idle, UpdatesStateEventType.Download)
  }
}
