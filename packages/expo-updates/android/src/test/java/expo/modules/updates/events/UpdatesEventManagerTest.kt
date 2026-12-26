package expo.modules.updates.events

import expo.modules.updates.logging.UpdatesLogger
import expo.modules.updates.statemachine.UpdatesStateContext
import org.junit.Assert
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class UpdatesEventManagerTest {
  @get:Rule
  val temporaryFolder = TemporaryFolder()

  private class StubObserver : IUpdatesEventManagerObserver {
    var receivedContext: UpdatesStateContext? = null
    override fun onStateMachineContextEvent(context: UpdatesStateContext) {
      receivedContext = context
    }
  }

  @Test
  fun `removeObserver only clears the slot if it still points at the caller`() {
    val manager = UpdatesEventManager(UpdatesLogger(temporaryFolder.newFolder()))
    val first = StubObserver()
    val second = StubObserver()

    manager.setObserver(first)
    manager.setObserver(second)
    manager.removeObserver(first)
    manager.sendStateMachineContextEvent(UpdatesStateContext())

    Assert.assertNotNull(second.receivedContext)
    Assert.assertNull(first.receivedContext)

    second.receivedContext = null
    manager.removeObserver(second)
    manager.sendStateMachineContextEvent(UpdatesStateContext())

    Assert.assertNull(second.receivedContext)
  }
}
