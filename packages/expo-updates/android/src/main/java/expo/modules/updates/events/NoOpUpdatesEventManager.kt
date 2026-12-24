package expo.modules.updates.events

import expo.modules.updates.statemachine.UpdatesStateContext

class NoOpUpdatesEventManager : IUpdatesEventManager {
  override fun setObserver(observer: IUpdatesEventManagerObserver) {}
  override fun removeObserver(observer: IUpdatesEventManagerObserver) {}
  override fun sendStateMachineContextEvent(context: UpdatesStateContext) {}
}
