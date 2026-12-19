import { NativeModule } from 'expo';

import type { Notification, NotificationBehavior } from './Notifications.types';

type HandleNotificationEvent = {
  /**
   * Identifier of the notification.
   */
  id: string;
  /**
   * Identifier of the native task that handles this notification. Two notifications can have the same `id`.
   * Native code from an earlier version of this package does not send it.
   */
  taskId?: string;
  notification: Notification;
};

export type NotificationsHandlerModuleEvents = {
  onHandleNotification: (event: HandleNotificationEvent) => void;
  onHandleNotificationTimeout: (event: HandleNotificationEvent) => void;
};

export class NotificationsHandlerModule extends NativeModule<NotificationsHandlerModuleEvents> {
  handleNotificationAsync?: (
    taskId: string,
    notificationBehavior: NotificationBehavior
  ) => Promise<void>;
}
