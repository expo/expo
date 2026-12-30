package expo.modules.updates.events

import expo.modules.updates.logging.UpdatesErrorCode
import expo.modules.updates.logging.UpdatesLogger
import expo.modules.updates.statemachine.UpdatesStateContext
import expo.modules.updatesinterface.UpdatesLogMessage
import java.lang.ref.WeakReference

class UpdatesEventManager(private val logger: UpdatesLogger) : IUpdatesEventManager {
  private val observerLock = Any()
  private var observer: WeakReference<IUpdatesEventManagerObserver>? = null

  override fun setObserver(observer: IUpdatesEventManagerObserver) {
    synchronized(observerLock) {
      this.observer = WeakReference(observer)
    }
  }

  override fun removeObserver(observer: IUpdatesEventManagerObserver) {
    synchronized(observerLock) {
      if (this.observer?.get() === observer) {
        this.observer = null
      }
    }
  }

  override fun sendStateMachineContextEvent(context: UpdatesStateContext) {
    logger.debug("Sending state machine context to observer")

    val observer = synchronized(observerLock) { this.observer?.get() } ?: run {
      logger.debug("Unable to send state machine context to observer, no observer", UpdatesErrorCode.JSRuntimeError)
      return
    }

    try {
      observer.onStateMachineContextEvent(context)
      logger.debug("Sent state machine context to observer")
    } catch (e: Exception) {
      logger.error(UpdatesLogMessage.SystemObserverSendFailed, e)
    }
  }
}
