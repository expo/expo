package expo.modules.notifications.service.interfaces

import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.NotificationsService

/**
 * A delegate to [NotificationsService] responsible for handling Firebase events.
 */
interface FirebaseMessagingDelegate {
  /**
   * Called on new token, dispatches it to the registered token listeners.
   *
   * @param token New device push token.
   */
  fun onNewToken(token: String)

  fun onRegistered(installationId: String) {}

  fun onUnregistered(installationId: String) {}

  fun onMessageReceived(remoteMessage: RemoteMessage)

  fun onDeletedMessages()
}
