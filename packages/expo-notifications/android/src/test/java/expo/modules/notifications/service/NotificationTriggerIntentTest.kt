package expo.modules.notifications.service

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import expo.modules.notifications.notifications.model.NotificationContent
import expo.modules.notifications.notifications.model.NotificationRequest
import expo.modules.notifications.service.interfaces.SchedulingDelegate
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import java.util.Date

@RunWith(RobolectricTestRunner::class)
class NotificationTriggerIntentTest {
  private val context = ApplicationProvider.getApplicationContext<Context>()
  private val request = NotificationRequest("reminder", NotificationContent.Builder().setTitle("Title").build(), null)
  private val schedulingDelegate: SchedulingDelegate = mockk(relaxed = true) {
    every { getScheduledNotification("reminder") } returns request
  }

  private val service = object : NotificationsService() {
    public override fun getSchedulingDelegate(context: Context) = schedulingDelegate
  }

  @Test
  fun `a trigger delivered before its date re-arms the notification without presenting it`() {
    service.handleIntent(context, triggerIntent(Date(System.currentTimeMillis() + 60_000)))

    verify(exactly = 1) { schedulingDelegate.scheduleNotification(request) }
    verify(exactly = 0) { schedulingDelegate.triggerNotification(any()) }
  }

  @Test
  fun `a trigger delivered after its date presents the notification`() {
    service.handleIntent(context, triggerIntent(Date(System.currentTimeMillis() - 1_000)))

    verify(exactly = 1) { schedulingDelegate.triggerNotification("reminder") }
    verify(exactly = 0) { schedulingDelegate.scheduleNotification(any()) }
  }

  @Test
  fun `a trigger armed without a date presents the notification`() {
    service.handleIntent(context, triggerIntent(null))

    verify(exactly = 1) { schedulingDelegate.triggerNotification("reminder") }
    verify(exactly = 0) { schedulingDelegate.scheduleNotification(any()) }
  }

  private fun triggerIntent(triggerDate: Date?) =
    shadowOf(NotificationsService.createNotificationTrigger(context, "reminder", triggerDate)).savedIntent
}
