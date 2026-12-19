package expo.modules.notifications.notifications.handling;

import android.content.Context;
import android.os.Bundle;
import android.os.Handler;
import android.os.ResultReceiver;

import java.util.UUID;

import expo.modules.kotlin.Promise;
import expo.modules.core.interfaces.services.EventEmitter;
import expo.modules.notifications.notifications.NotificationSerializer;
import expo.modules.notifications.notifications.model.Notification;
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord;
import expo.modules.notifications.service.NotificationsService;

/**
 * A "task" responsible for managing response to a single notification.
 */
public class SingleNotificationHandlerTask {
  /**
   * Name of the event asking the delegate for behavior.
   */
  private final static String HANDLE_NOTIFICATION_EVENT_NAME = "onHandleNotification";
  /**
   * Name of the event emitted if the delegate doesn't respond in time.
   */
  private final static String HANDLE_NOTIFICATION_TIMEOUT_EVENT_NAME = "onHandleNotificationTimeout";

  /**
   * Seconds since sending the {@link #HANDLE_NOTIFICATION_EVENT_NAME} until the task
   * is considered timed out.
   */
  private final static int SECONDS_TO_TIMEOUT = 3;

  private Handler mHandler;
  private EventEmitter mEventEmitter;
  private Notification mNotification;
  private Context mContext;
  private NotificationsHandler mDelegate;

  private Runnable mTimeoutRunnable = SingleNotificationHandlerTask.this::handleTimeout;

  private final String mTaskId = UUID.randomUUID().toString();

  private volatile boolean mIsFinished = false;

  /* package */ SingleNotificationHandlerTask(
    Context context,
    EventEmitter eventEmitter,
    Handler handler,
    Notification notification,
    NotificationsHandler delegate
  ) {
    mContext = context;
    mHandler = handler;
    mEventEmitter = eventEmitter;
    mNotification = notification;
    mDelegate = delegate;
  }

  /**
   * @return Identifier of the notification.
   */
  /* package */ String getIdentifier() {
    return mNotification.getNotificationRequest().getIdentifier();
  }

  /**
   * @return Unique identifier of the task. Two notifications can have the same identifier.
   */
  /* package */ String getTaskId() {
    return mTaskId;
  }

  /**
   * Starts the task, i.e. sends an event to the app's delegate and starts a timeout
   * after which the task finishes itself.
   */
  /* package */ void start() {
    Bundle eventBody = new Bundle();
    eventBody.putString("id", getIdentifier());
    eventBody.putString("taskId", mTaskId);
    eventBody.putBundle("notification", NotificationSerializer.toBundle(mNotification));
    mEventEmitter.emit(HANDLE_NOTIFICATION_EVENT_NAME, eventBody);

    mHandler.postDelayed(mTimeoutRunnable, SECONDS_TO_TIMEOUT * 1000);
  }

  /**
   * Stops the task abruptly (in case the app is being destroyed and there is no reason
   * to wait for the response anymore).
   */
  /* package */ void stop() {
    finish();
  }

  /**
   * Informs the task of a response - behavior requested by the app.
   *
   * @param behavior Behavior requested by the app
   * @param promise  Promise to fulfill once the behavior is applied to the notification.
   */
  /* package */ void processNotificationWithBehavior(final NotificationBehaviorRecord behavior, final Promise promise) {
    mHandler.post(new Runnable() {
      @Override
      public void run() {
        if (mIsFinished) {
          promise.reject(
            "ERR_NOTIFICATION_RESPONSE_TIMEOUT",
            "Notification has already been handled. Most probably the request has timed out.",
            null
          );
          return;
        }
        NotificationsService.Companion.present(mContext, mNotification, behavior, new ResultReceiver(mHandler) {
          @Override
          protected void onReceiveResult(int resultCode, Bundle resultData) {
            super.onReceiveResult(resultCode, resultData);
            if (resultCode == NotificationsService.SUCCESS_CODE) {
              promise.resolve();
            } else {
              Exception e = (Exception) resultData.getSerializable(NotificationsService.EXCEPTION_KEY);
              promise.reject("ERR_NOTIFICATION_PRESENTATION_FAILED", "Notification presentation failed.", e);
            }
          }
        });
        finish();
      }
    });
  }

  /**
   * Callback called by {@link #mTimeoutRunnable} after timeout time elapses.
   * <p>
   * Sends a timeout event to the app and presents the notification with a banner, in the
   * notification list, with a sound, and with a badge, because the app didn't ask for another
   * behavior. This is the same behavior the handler that applies until the app sets one of its own
   * asks for, so a notification shows the same way whether or not a slow handler is in place.
   */
  private void handleTimeout() {
    Bundle eventBody = new Bundle();
    eventBody.putString("id", getIdentifier());
    eventBody.putString("taskId", mTaskId);
    eventBody.putBundle("notification", NotificationSerializer.toBundle(mNotification));
    mEventEmitter.emit(HANDLE_NOTIFICATION_TIMEOUT_EVENT_NAME, eventBody);

    NotificationsService.Companion.present(mContext, mNotification, NotificationBehaviorRecord.ALLOW_ALL, null);

    finish();
  }

  /**
   * Callback called when the task fulfills its responsibility. Clears up {@link #mHandler}
   * and informs {@link #mDelegate} of the task's state.
   */
  private void finish() {
    mIsFinished = true;
    mHandler.removeCallbacks(mTimeoutRunnable);
    mDelegate.onTaskFinished(this);
  }
}
