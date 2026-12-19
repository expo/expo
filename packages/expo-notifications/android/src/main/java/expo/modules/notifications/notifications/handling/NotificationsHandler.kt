package expo.modules.notifications.notifications.handling

import android.os.Handler
import android.os.HandlerThread
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.notifications.NotificationWasAlreadyHandledException
import expo.modules.notifications.notifications.NotificationManager
import expo.modules.notifications.notifications.interfaces.NotificationListener
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.notifications.model.RemoteNotificationContent
import java.util.concurrent.ConcurrentHashMap

/**
 * [NotificationListener] responsible for managing app's reaction to incoming
 * notification.
 *
 *
 * It is responsible for managing lifecycles of [SingleNotificationHandlerTask]s
 * which are responsible: one for each notification. This module serves as holder
 * for all of them and a proxy through which app responds with the behavior.
 */
open class NotificationsHandler : Module(), NotificationListener {
  /**
   * [HandlerThread] which is the host to the notifications handler.
   */
  private lateinit var notificationsHandlerThread: HandlerThread

  /**
   * [Handler] on which lifecycle events are executed.
   */
  private lateinit var handler: Handler

  private val tasksMap = ConcurrentHashMap<String, SingleNotificationHandlerTask>()

  override fun definition() = ModuleDefinition {
    Name("ExpoNotificationsHandlerModule")

    Events(
      "onHandleNotification",
      "onHandleNotificationTimeout"
    )

    // Listen in NotificationManager only while JS listens here. JS starts listening as soon as the
    // app imports `expo-notifications`, which installs a default handler, so an app that never
    // calls `setNotificationHandler` still has one. JS stops listening only when the app passes
    // `null`, and a notification that arrives then is not presented while the app is in the
    // foreground.
    OnStartObserving("onHandleNotification") {
      NotificationManager.addListener(this@NotificationsHandler)
    }

    OnStopObserving("onHandleNotification") {
      NotificationManager.removeListener(this@NotificationsHandler)
    }

    OnCreate {
      notificationsHandlerThread = HandlerThread("NotificationsHandlerThread - " + this.javaClass.toString())
      notificationsHandlerThread.start()
      handler = Handler(notificationsHandlerThread.looper)
    }

    OnDestroy {
      NotificationManager.removeListener(this@NotificationsHandler)

      tasksMap.values.forEach(SingleNotificationHandlerTask::stop)

      // We don't have to use `quitSafely` here, cause all tasks were stopped
      notificationsHandlerThread.quit()
    }

    AsyncFunction("handleNotificationAsync", this@NotificationsHandler::handleNotificationAsync)
  }

  /**
   * Called by the app with [NotificationBehaviorRecord] representing requested behavior
   * that should be applied to the notification.
   *
   * @param taskId   Identifier of the task which asked for behavior.
   * @param behavior Behavior to apply to the notification.
   * @param promise  Promise to resolve once the notification is successfully presented
   * or fails to be presented.
   */
  private fun handleNotificationAsync(taskId: String, behavior: NotificationBehaviorRecord, promise: Promise) {
    // JS code from an earlier version of this package passes the notification identifier
    // instead of the task identifier.
    val task = tasksMap[taskId]
      ?: tasksMap.values.firstOrNull { it.identifier == taskId }
      ?: throw NotificationWasAlreadyHandledException(taskId)

    with(behavior) {
      task.processNotificationWithBehavior(
        behavior,
        promise
      )
    }
  }

  /**
   * Callback called by [NotificationManager] to inform its listeners of new messages.
   * Starts up a new [SingleNotificationHandlerTask] which will take it on from here.
   *
   * SingleNotificationHandlerTask.processNotificationWithBehavior can then present it
   *
   * @param notification Notification received
   */
  override fun onNotificationReceived(notification: Notification) {
    val context = appContext.reactContext ?: return
    val content = notification.notificationRequest.content
    if (content is RemoteNotificationContent && content.isDataOnly) {
      // We do not notify JS about data-only notifications, for consistency with iOS.
      // onDidReceiveNotification is triggered
      // and JS task will run if set up
      return
    }
    val task = SingleNotificationHandlerTask(
      context,
      appContext.eventEmitter(this),
      handler,
      notification,
      this
    )
    tasksMap[task.taskId] = task
    task.start()
  }

  /**
   * Callback called once [SingleNotificationHandlerTask] finishes.
   * A cue for removal of the task.
   *
   * @param task Task that just fulfilled its responsibility.
   */
  fun onTaskFinished(task: SingleNotificationHandlerTask) {
    tasksMap.remove(task.taskId)
  }
}
