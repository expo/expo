package expo.modules.notifications.notifications.presentation.builders

import android.app.NotificationChannel
import android.app.NotificationManager
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Parcel
import android.os.Parcelable
import androidx.core.app.NotificationCompat
import androidx.core.os.bundleOf
import androidx.test.core.app.ApplicationProvider
import expo.modules.notifications.notifications.interfaces.NotificationTrigger
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationContent
import expo.modules.notifications.notifications.model.NotificationConversation
import expo.modules.notifications.notifications.model.NotificationRequest
import expo.modules.notifications.service.delegates.SharedPreferencesNotificationCategoriesStore
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

// Group alert behavior is only honored by the platform starting with Android O.
@Config(sdk = [Build.VERSION_CODES.O])
@RunWith(RobolectricTestRunner::class)
class ExpoNotificationBuilderTest {
  private val context = ApplicationProvider.getApplicationContext<android.content.Context>()

  private val metaData = Bundle()

  init {
    shadowOf(context.packageManager).getInternalMutablePackageInfo(context.packageName).applicationInfo!!.metaData = metaData

    val notificationManager = context.getSystemService(NotificationManager::class.java)
    notificationManager.createNotificationChannel(
      NotificationChannel("expo_notifications_fallback_notification_channel", "Fallback", NotificationManager.IMPORTANCE_HIGH)
    )
  }

  @Test
  fun `build sets group, a summary-cleanup delete intent, and the default alert behavior when content has a group`() = runBlocking {
    val androidNotification = buildNotification(group = "group-a")

    assertEquals("group-a", androidNotification.group)
    assertNotNull(androidNotification.deleteIntent)
    assertEquals(NotificationCompat.GROUP_ALERT_ALL, NotificationCompat.getGroupAlertBehavior(androidNotification))
  }

  @Test
  fun `build does not set group when content has no group`() = runBlocking {
    val androidNotification = buildNotification(group = null)

    assertNull(androidNotification.group)
    assertNull(androidNotification.deleteIntent)
  }

  @Test
  fun `large icon decoding bounds the longer edge of panoramic images`() {
    val file = context.cacheDir.resolve("panorama.png")
    val bitmap = Bitmap.createBitmap(4096, 128, Bitmap.Config.ARGB_8888)
    file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }

    val icon = requireNotNull(ExpoNotificationBuilder.largeIconFromUri(context, Uri.fromFile(file)))
    assertTrue("Decoded width: ${icon.width}", icon.width <= 1024)
  }

  // NotificationCompat draws messages itself before Android P, with resources these tests don't load.
  @Config(sdk = [Build.VERSION_CODES.P])
  @Test
  fun `build draws a group conversation with MessagingStyle`() = runBlocking {
    val androidNotification = build(NotificationContent.Builder().setTitle("Title").setText("Text").setConversation(conversation).build())

    assertEquals(android.app.Notification.CATEGORY_MESSAGE, androidNotification.category)
    val style = requireNotNull(NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(androidNotification))
    assertEquals("You", style.user.name)
    assertEquals("me", style.user.key)
    assertEquals("Design team", style.conversationTitle)
    assertTrue(style.isGroupConversation)
    assertEquals(listOf("Kofi", null), style.messages.map { it.person?.name?.toString() })
    assertEquals(listOf("u_12", null), style.messages.map { it.person?.key })
    assertEquals(listOf("Is the build ready?", "Almost"), style.messages.map { it.text.toString() })
    assertEquals(listOf(1796220000000L, 1796220030000L), style.messages.map { it.timestamp })
  }

  @Config(sdk = [Build.VERSION_CODES.P])
  @Test
  fun `a conversation without a title is one-to-one`() = runBlocking {
    val androidNotification = build(NotificationContent.Builder().setConversation(conversation.copy(title = null)).build())

    val style = requireNotNull(NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(androidNotification))
    assertNull(style.conversationTitle)
    assertFalse(style.isGroupConversation)
  }

  @Config(sdk = [Build.VERSION_CODES.P])
  @Test
  fun `a sender's image becomes their icon`() = runBlocking {
    val file = context.cacheDir.resolve("kofi.png")
    file.outputStream().use { Bitmap.createBitmap(256, 256, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.PNG, 100, it) }
    val kofi = NotificationConversation.Person("u_12", "Kofi", Uri.fromFile(file).toString())
    val withImage = conversation.copy(messages = listOf(NotificationConversation.Message("Hi", 1796220000000L, kofi)))

    val androidNotification = build(NotificationContent.Builder().setConversation(withImage).build())

    val style = requireNotNull(NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(androidNotification))
    assertNotNull(style.messages.single().person?.icon)
    assertNull(style.user.icon)
  }

  @Test
  fun `images aren't decoded before Android P, which shows only names`() = runBlocking {
    val file = context.cacheDir.resolve("kofi.png")
    file.outputStream().use { Bitmap.createBitmap(256, 256, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.PNG, 100, it) }
    val kofi = NotificationConversation.Person("u_12", "Kofi", Uri.fromFile(file).toString())
    val withImage = conversation.copy(messages = listOf(NotificationConversation.Message("Hi", 1796220000000L, kofi)))

    val androidNotification = build(NotificationContent.Builder().setConversation(withImage).build())

    val style = requireNotNull(NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(androidNotification))
    assertEquals("Kofi", style.messages.single().person?.name?.toString())
    assertNull(style.messages.single().person?.icon)
  }

  @Config(sdk = [Build.VERSION_CODES.P])
  @Test
  fun `the config plugin's large icon is used for plain notifications but not conversations`() = runBlocking {
    metaData.putInt(ExpoNotificationBuilder.META_DATA_LARGE_ICON_KEY, android.R.drawable.ic_dialog_info)

    assertNotNull(build(NotificationContent.Builder().setTitle("Title").build()).getLargeIcon())
    assertNull(build(NotificationContent.Builder().setConversation(conversation).build()).getLargeIcon())
  }

  @Config(sdk = [Build.VERSION_CODES.P])
  @Test
  fun `a conversation's image is its large icon`() = runBlocking {
    val file = context.cacheDir.resolve("group.png")
    file.outputStream().use { Bitmap.createBitmap(512, 512, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.PNG, 100, it) }

    val androidNotification = build(NotificationContent.Builder().setConversation(conversation).setImage(Uri.fromFile(file)).build())

    assertNotNull(androidNotification.getLargeIcon())
  }

  @Test
  @GraphicsMode(GraphicsMode.Mode.NATIVE)
  fun `person icons are cropped to a circle`() {
    val file = context.cacheDir.resolve("portrait.png")
    val bitmap = Bitmap.createBitmap(600, 900, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.RED) }
    file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }

    val icon = requireNotNull(ExpoNotificationBuilder.personIcon(context, Uri.fromFile(file))).bitmap!!
    assertEquals(icon.width, icon.height)
    assertEquals(Color.TRANSPARENT, icon.getPixel(0, 0))
    assertEquals(Color.RED, icon.getPixel(icon.width / 2, icon.height / 2))
  }

  @Test
  @GraphicsMode(GraphicsMode.Mode.NATIVE)
  fun `a very thin image is cropped without scaling the whole image`() {
    val file = context.cacheDir.resolve("line.png")
    val bitmap = Bitmap.createBitmap(1024, 1, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.BLUE) }
    file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }

    val icon = requireNotNull(ExpoNotificationBuilder.personIcon(context, Uri.fromFile(file))).bitmap!!
    val size = (48 * context.resources.displayMetrics.density).toInt()
    assertEquals(size, icon.width)
    assertEquals(size, icon.height)
    assertEquals(Color.BLUE, icon.getPixel(size / 2, size / 2))
  }

  private val conversation = NotificationConversation(
    user = NotificationConversation.Person(id = "me", name = "You", image = null),
    title = "Design team",
    messages = listOf(
      NotificationConversation.Message("Is the build ready?", 1796220000000L, NotificationConversation.Person("u_12", "Kofi", null)),
      NotificationConversation.Message("Almost", 1796220030000L, null)
    )
  )

  private suspend fun buildNotification(group: String?): android.app.Notification {
    return build(NotificationContent.Builder().setTitle("Title").setText("Text").setGroup(group).build())
  }

  private suspend fun build(content: NotificationContent): android.app.Notification {
    val request = NotificationRequest("identifier", content, StubTrigger())
    val notification = Notification(request)
    return ExpoNotificationBuilder(context, notification, SharedPreferencesNotificationCategoriesStore(context)).build()
  }

  private class StubTrigger : NotificationTrigger {
    override fun toBundle() = bundleOf()
    override fun describeContents(): Int = 0
    override fun writeToParcel(dest: Parcel, flags: Int) {}

    companion object CREATOR : Parcelable.Creator<StubTrigger> {
      override fun createFromParcel(parcel: Parcel) = StubTrigger()
      override fun newArray(size: Int): Array<StubTrigger?> = arrayOfNulls(size)
    }
  }
}
