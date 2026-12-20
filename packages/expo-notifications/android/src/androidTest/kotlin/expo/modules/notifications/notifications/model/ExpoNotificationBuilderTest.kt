package expo.modules.notifications.notifications.model

import android.app.Notification
import android.content.Context
import android.graphics.Color
import android.media.AudioAttributes
import android.net.Uri
import android.provider.Settings
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.test.filters.SmallTest
import androidx.test.platform.app.InstrumentationRegistry
import expo.modules.notifications.notifications.enums.NotificationPriority
import expo.modules.notifications.notifications.interfaces.INotificationContent
import expo.modules.notifications.notifications.presentation.builders.ExpoNotificationBuilder
import expo.modules.notifications.notifications.categories.NotificationCategoryRecord
import expo.modules.notifications.notifications.interfaces.NotificationTrigger
import expo.modules.notifications.notifications.triggers.ChannelAwareTrigger
import expo.modules.notifications.service.delegates.SharedPreferencesNotificationCategoriesStore
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@SmallTest
class ExpoNotificationBuilderTest {

  private lateinit var context: Context
  private lateinit var categoriesStore: SharedPreferencesNotificationCategoriesStore

  @Before
  fun setup() {
    context = InstrumentationRegistry.getInstrumentation().targetContext
    categoriesStore = SharedPreferencesNotificationCategoriesStore(context)
    val na = NotificationAction("test-action", "Test Action", true)
    val nc = NotificationCategory("test-category", listOf(na))
    categoriesStore.saveNotificationCategory(NotificationCategoryRecord.fromLegacy(nc))
  }

  private fun createTestNotificationBuilder(
    notificationContent: INotificationContent,
    trigger: NotificationTrigger? = null
  ): ExpoNotificationBuilder {
    val notificationRequest = NotificationRequest("test-1", notificationContent, trigger)
    val exNotification =
      Notification(notificationRequest)

    return ExpoNotificationBuilder(context, exNotification, categoriesStore)
  }

  private fun assertIsSilent(notification: Notification) {
    // Verifying sound is a bit tricky because of channels; so we use this "proxy"
    assertTrue("Notification should be silent", notification.group == "silent")
  }

  private fun assertIsNotSilent(notification: Notification) {
    // Verifying sound is a bit tricky because of channels; so we use this "proxy"
    assertTrue("Notification should not be silent", notification.group == null)
  }

  @Test
  fun buildMethodCreatesNotificationWithCorrectProperties() = runBlocking {
    val notificationContent = NotificationContent.Builder()
      .setTitle("Test Title")
      .setSubtitle("Test Subtitle")
      .setText("Test Text")
      .setSticky(true)
      .setColor(Color.RED)
      .setAutoDismiss(true)
      .setSound(Uri.parse("content://media/external/audio/media/123"))
      .setBody(JSONObject("{\"key\":\"value\"}"))
      .setPriority(NotificationPriority.HIGH)
      .setVibrationPattern(longArrayOf(100, 200, 300, 400))
      .setCategoryId("test-category")
      .setBadgeCount(999)
      .build()
    val androidNotification = createTestNotificationBuilder(notificationContent).build()

    // Verify the notification properties
    assertNotNull(androidNotification)

    // Check title, text, and subtitle
    assertEquals(notificationContent.title, NotificationCompat.getContentTitle(androidNotification))
    assertEquals(notificationContent.text, NotificationCompat.getContentText(androidNotification))
    assertEquals(notificationContent.subText, NotificationCompat.getSubText(androidNotification))
    assertEquals(notificationContent.color, NotificationCompat.getColor(androidNotification))
    assertEquals(notificationContent.isAutoDismiss, NotificationCompat.getAutoCancel(androidNotification))
    assertNull(androidNotification.getLargeIcon()) // in an app this could be a bitmap
    val action = androidNotification.actions.first()
    assertEquals("Test Action", action.title)
    assertEquals(notificationContent.badgeCount, androidNotification.number)

    // Check sticky flag
    assertTrue((androidNotification.flags and Notification.FLAG_ONGOING_EVENT) != 0)

    // Check body (JSON data in extras)
    val extras = androidNotification.extras
    assertEquals("{\"key\":\"value\"}", extras.getString(ExpoNotificationBuilder.EXTRAS_BODY_KEY))

    assertEquals(androidNotification.channelId, "expo_notifications_fallback_notification_channel")
    // deprecated fields, should be taken from channel when available
    assertEquals(NotificationCompat.PRIORITY_HIGH, androidNotification.priority)

    // vibration can be null if controlled by channel
    if (androidNotification.vibrate != null) {
      assertArrayEquals(longArrayOf(100, 200, 300, 400), androidNotification.vibrate)
    }
    assertIsNotSilent(androidNotification)
  }

  @Test
  fun buildMethodCreatesEmptyNotification() = runBlocking {
    val notificationContent = NotificationContent.Builder().build()
    val androidNotification = createTestNotificationBuilder(notificationContent).build()

    // Verify the notification properties
    assertNotNull(androidNotification)
    assertNull(NotificationCompat.getContentTitle(androidNotification))
    assertNull(NotificationCompat.getContentText(androidNotification))
    assertNull(NotificationCompat.getSubText(androidNotification))
    assertEquals(NotificationCompat.getColor(androidNotification), 0)
    assertFalse(NotificationCompat.getAutoCancel(androidNotification))
    assertNull(androidNotification.getLargeIcon())
    assertEquals(androidNotification.channelId, "expo_notifications_fallback_notification_channel")
    assertNull(androidNotification.actions)
    assertEquals(androidNotification.number, 0)
    assertIsNotSilent(androidNotification)
  }

  @Test
  fun customSoundAndDisabledVibrationAreNotSilent() = runBlocking {
    val notificationContent = NotificationContent.Builder()
      .setSound(Uri.parse("content://media/external/audio/media/123"))
      .disableVibrations()
      .build()
    val androidNotification = createTestNotificationBuilder(notificationContent).build()

    assertIsNotSilent(androidNotification)
  }

  @Test
  fun disablingSoundAndVibrationsTurnsNotificationIntoSilent() = runBlocking {
    val notificationContent = NotificationContent.Builder()
      .setSound(null)
      .disableVibrations()
      .build()
    val androidNotification = createTestNotificationBuilder(notificationContent).build()

    assertIsSilent(androidNotification)
  }

  @Test
  fun alarmChannelGivesAlarmCategory() = runBlocking {
    val channelId = "test-alarm-channel"
    NotificationManagerCompat.from(context).createNotificationChannel(
      NotificationChannelCompat.Builder(channelId, NotificationManagerCompat.IMPORTANCE_HIGH)
        .setName("Alarms")
        .setSound(
          Settings.System.DEFAULT_ALARM_ALERT_URI,
          AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build()
        )
        .build()
    )
    val notificationContent = NotificationContent.Builder().setTitle("Wake up").build()
    val androidNotification =
      createTestNotificationBuilder(notificationContent, ChannelAwareTrigger(channelId)).build()

    assertEquals(channelId, androidNotification.channelId)
    assertEquals(NotificationCompat.CATEGORY_ALARM, androidNotification.category)
  }

  @Test
  fun defaultChannelGivesNoCategory() = runBlocking {
    val androidNotification =
      createTestNotificationBuilder(NotificationContent.Builder().build()).build()

    assertNull(androidNotification.category)
  }
}
