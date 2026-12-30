package expo.modules.updates.events

import expo.modules.updates.statemachine.UpdatesStateContext

interface IUpdatesEventManagerObserver {
  fun onStateMachineContextEvent(context: UpdatesStateContext)
}

interface IUpdatesEventManager {
  fun setObserver(observer: IUpdatesEventManagerObserver)
  fun removeObserver(observer: IUpdatesEventManagerObserver)
  fun sendStateMachineContextEvent(context: UpdatesStateContext)
}
