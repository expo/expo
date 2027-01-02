package expo.modules.notifications

import android.net.Uri
import org.junit.Assert.*
import org.junit.Test
import java.io.*
import org.json.JSONObject
import expo.modules.notifications.notifications.enums.NotificationPriority
import expo.modules.notifications.notifications.model.NotificationContent
import expo.modules.notifications.notifications.model.NotificationRequest
import expo.modules.notifications.notifications.triggers.DateTrigger
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkStatic
import io.mockk.mockkConstructor
import org.junit.Before

const val mockData = "{\"key\":\"value\"}"

class NotificationContentSerializationTest {
  @Test
  fun `builder normalizes an empty group to null`() {
    assertNull(NotificationContent.Builder().setGroup("").build().group)
  }

  @Before
  fun setup() {
    // need to fake some Android classes
    mockkStatic(Uri::class)
    every { Uri.parse(any()) } returns mockk(relaxed = true)

    mockkConstructor(JSONObject::class)
    every { anyConstructed<JSONObject>().toString() } returns mockData
  }

  @Test
  fun testSerializationWithNullValues() {
    val originalContent = NotificationContent.Builder()
      .setTitle(null)
      .setText(null)
      .setSubtitle(null)
      .setBadgeCount(null)
      .setSound(null)
      .setBody(null)
      .setPriority(null)
      .setColor(null)
      .setCategoryId(null)
      .build()

    // Serialize and deserialize
    val deserializedContent = serializeAndDeserialize(originalContent)

    // Assert equality
    assertNotificationContentEquals(originalContent, deserializedContent)
  }

  @Test
  fun testDeserializationOfPreviouslySerializedContent() {
    val base64EncodedSerialized = "rO0ABXNyAEJleHBvLm1vZHVsZXMubm90aWZpY2F0aW9ucy5ub3RpZmljYXRpb25zLm1vZGVsLk5vdGlmaWNhdGlvbkNvbnRlbnQFhMvjE97pQgMADloADG1BdXRvRGlzbWlzc1oAF21TaG91bGRQbGF5RGVmYXVsdFNvdW5kWgAhbVNob3VsZFVzZURlZmF1bHRWaWJyYXRpb25QYXR0ZXJuWgAHbVN0aWNreUwAC21CYWRnZUNvdW50dAASTGphdmEvbGFuZy9OdW1iZXI7TAAFbUJvZHl0ABVMb3JnL2pzb24vSlNPTk9iamVjdDtMAAttQ2F0ZWdvcnlJZHQAEkxqYXZhL2xhbmcvU3RyaW5nO0wABm1Db2xvcnEAfgABTAAJbVByaW9yaXR5dABFTGV4cG8vbW9kdWxlcy9ub3RpZmljYXRpb25zL25vdGlmaWNhdGlvbnMvZW51bXMvTm90aWZpY2F0aW9uUHJpb3JpdHk7TAAGbVNvdW5kdAARTGFuZHJvaWQvbmV0L1VyaTtMAAltU3VidGl0bGVxAH4AA0wABW1UZXh0cQB+AANMAAZtVGl0bGVxAH4AA1sAEW1WaWJyYXRpb25QYXR0ZXJudAACW0p4cHQAClRlc3QgVGl0bGV0AAlUZXN0IFRleHR0AA1UZXN0IFN1YnRpdGxlc3IAEWphdmEubGFuZy5JbnRlZ2VyEuKgpPeBhzgCAAFJAAV2YWx1ZXhyABBqYXZhLmxhbmcuTnVtYmVyhqyVHQuU4IsCAAB4cAAAAAV3AQB0AAdVcmkoIzIpdyUAAAAABAAAAAAAAAAAAAAAAAAAAMgAAAAAAAAAyAAAAAAAAADIdAAPeyJrZXkiOiJ2YWx1ZSJ9c3EAfgALAAAAAXNxAH4ACwD/AAB3AQF0AA10ZXN0X2NhdGVnb3J5dwEAeA=="
    val serializedContent = java.util.Base64.getDecoder().decode(base64EncodedSerialized)
    val deserializedContent = ObjectInputStream(ByteArrayInputStream(serializedContent)).use {
      it.readObject() as NotificationContent
    }

    assertNotificationContentEquals(createSampleNotificationContent(), deserializedContent)
    assertNull(deserializedContent.imageUri)
    assertNull(deserializedContent.conversation)
  }

  @Test
  fun testSerializationWithCustomValues() {
    val originalContent = createSampleNotificationContent()

    // Serialize and deserialize
    val deserializedContent = serializeAndDeserialize(originalContent)

    // Assert equality
    assertNotificationContentEquals(originalContent, deserializedContent)
  }

  @Test
  fun testSerializationWithGroup() {
    val originalContent = NotificationContent.Builder()
      .setTitle("Grouped")
      .setText("Body")
      .setGroup("thread-1")
      .build()

    val deserializedContent = serializeAndDeserialize(originalContent)

    assertNotificationContentEquals(originalContent, deserializedContent)
    assertEquals("thread-1", deserializedContent.group)
  }

  @Test
  fun testSerializationWithImage() {
    val originalContent = NotificationContent.Builder()
      .setTitle("With image")
      .setImage(Uri.parse("file:///data/image.jpg"))
      .build()

    val deserializedContent = serializeAndDeserialize(originalContent)

    assertNotificationContentEquals(originalContent, deserializedContent)
    assertNotNull(deserializedContent.imageUri)
  }

  @Test
  fun testDeserializationOfContentSerializedWithAnImage() {
    // Written by expo-notifications with `image` and before `conversation`.
    val base64EncodedSerialized = "rO0ABXNyAEJleHBvLm1vZHVsZXMubm90aWZpY2F0aW9ucy5ub3RpZmljYXRpb25zLm1vZGVsLk5vdGlmaWNhdGlvbkNvbnRlbnQFhMvjE97pQgMAEFoADG1BdXRvRGlzbWlzc1oAF21TaG91bGRQbGF5RGVmYXVsdFNvdW5kWgAhbVNob3VsZFVzZURlZmF1bHRWaWJyYXRpb25QYXR0ZXJuWgAHbVN0aWNreUwAC21CYWRnZUNvdW50dAASTGphdmEvbGFuZy9OdW1iZXI7TAAFbUJvZHl0ABVMb3JnL2pzb24vSlNPTk9iamVjdDtMAAttQ2F0ZWdvcnlJZHQAEkxqYXZhL2xhbmcvU3RyaW5nO0wABm1Db2xvcnEAfgABTAAGbUdyb3VwcQB+AANMAAZtSW1hZ2V0ABFMYW5kcm9pZC9uZXQvVXJpO0wACW1Qcmlvcml0eXQARUxleHBvL21vZHVsZXMvbm90aWZpY2F0aW9ucy9ub3RpZmljYXRpb25zL2VudW1zL05vdGlmaWNhdGlvblByaW9yaXR5O0wABm1Tb3VuZHEAfgAETAAJbVN1YnRpdGxlcQB+AANMAAVtVGV4dHEAfgADTAAGbVRpdGxlcQB+AANbABFtVmlicmF0aW9uUGF0dGVybnQAAltKeHB0AApXaXRoIGltYWdlcHBwdwEBcHcFAf////9wcHB3AQBwdwEAdAAIdGhyZWFkLTF0ABZmaWxlOi8vL2RhdGEvaW1hZ2UuanBneA=="
    val serializedContent = java.util.Base64.getDecoder().decode(base64EncodedSerialized)
    val deserializedContent = ObjectInputStream(ByteArrayInputStream(serializedContent)).use {
      it.readObject() as NotificationContent
    }

    assertEquals("With image", deserializedContent.title)
    assertEquals("thread-1", deserializedContent.group)
    assertNotNull(deserializedContent.imageUri)
    assertNull(deserializedContent.conversation)
  }

  @Test
  fun testDeserializationOfScheduledRequestSerializedWithAnImage() {
    // A whole scheduled request, as SharedPreferencesNotificationsStore saved it with `image` and before `conversation`.
    val stored = "rO0ABXNyAEJleHBvLm1vZHVsZXMubm90aWZpY2F0aW9ucy5ub3RpZmljYXRpb25zLm1vZGVsLk5vdGlmaWNhdGlvblJlcXVlc3Qh0U2SN2f7BQIAA0wACG1Db250ZW50dABKTGV4cG8vbW9kdWxlcy9ub3RpZmljYXRpb25zL25vdGlmaWNhdGlvbnMvaW50ZXJmYWNlcy9JTm90aWZpY2F0aW9uQ29udGVudDtMAAttSWRlbnRpZmllcnQAEkxqYXZhL2xhbmcvU3RyaW5nO0wACG1UcmlnZ2VydABJTGV4cG8vbW9kdWxlcy9ub3RpZmljYXRpb25zL25vdGlmaWNhdGlvbnMvaW50ZXJmYWNlcy9Ob3RpZmljYXRpb25UcmlnZ2VyO3hwc3IAQmV4cG8ubW9kdWxlcy5ub3RpZmljYXRpb25zLm5vdGlmaWNhdGlvbnMubW9kZWwuTm90aWZpY2F0aW9uQ29udGVudAWEy+MT3ulCAwAQWgAMbUF1dG9EaXNtaXNzWgAXbVNob3VsZFBsYXlEZWZhdWx0U291bmRaACFtU2hvdWxkVXNlRGVmYXVsdFZpYnJhdGlvblBhdHRlcm5aAAdtU3RpY2t5TAALbUJhZGdlQ291bnR0ABJMamF2YS9sYW5nL051bWJlcjtMAAVtQm9keXQAFUxvcmcvanNvbi9KU09OT2JqZWN0O0wAC21DYXRlZ29yeUlkcQB+AAJMAAZtQ29sb3JxAH4ABkwABm1Hcm91cHEAfgACTAAGbUltYWdldAARTGFuZHJvaWQvbmV0L1VyaTtMAAltUHJpb3JpdHl0AEVMZXhwby9tb2R1bGVzL25vdGlmaWNhdGlvbnMvbm90aWZpY2F0aW9ucy9lbnVtcy9Ob3RpZmljYXRpb25Qcmlvcml0eTtMAAZtU291bmRxAH4ACEwACW1TdWJ0aXRsZXEAfgACTAAFbVRleHRxAH4AAkwABm1UaXRsZXEAfgACWwARbVZpYnJhdGlvblBhdHRlcm50AAJbSnhwdAALRGVzaWduIHRlYW10ABpZYXc6IFB1c2hpbmcgdGhlIGJ1aWxkIG5vd3BwdwEBcHcFAf////9wcHB3AQBwdwEAdAAIdGhyZWFkLTF0ABVmaWxlOi8vL2RhdGEvdGVhbS5wbmd4dAAHY2hhdF80MnNyAD1leHBvLm1vZHVsZXMubm90aWZpY2F0aW9ucy5ub3RpZmljYXRpb25zLnRyaWdnZXJzLkRhdGVUcmlnZ2VyxbP86iRU5V8CAANaAAphbGFybUNsb2NrSgAJdGltZXN0YW1wTAAJY2hhbm5lbElkcQB+AAJ4cgBFZXhwby5tb2R1bGVzLm5vdGlmaWNhdGlvbnMubm90aWZpY2F0aW9ucy50cmlnZ2Vycy5DaGFubmVsQXdhcmVUcmlnZ2VyxcsrywNUXkoCAAFMAAljaGFubmVsSWRxAH4AAnhwdAAIbWVzc2FnZXMAAAABojcOFwBxAH4AFA=="

    val request = ObjectInputStream(ByteArrayInputStream(java.util.Base64.getDecoder().decode(stored))).use {
      it.readObject() as NotificationRequest
    }

    assertEquals("chat_42", request.identifier)
    assertEquals("Design team", request.content.title)
    assertEquals("thread-1", (request.content as NotificationContent).group)
    assertNotNull((request.content as NotificationContent).imageUri)
    assertNull((request.content as NotificationContent).conversation)
    assertEquals(1796220000000L, (request.trigger as DateTrigger).timestamp)
    assertEquals("messages", (request.trigger as DateTrigger).channelId)
  }

  @Test
  fun testSerializationWithConversation() {
    val originalContent = NotificationContent.Builder()
      .setTitle("Design team")
      .setConversation(sampleConversation)
      .build()

    val deserializedContent = serializeAndDeserialize(originalContent)

    assertNotificationContentEquals(originalContent, deserializedContent)
    assertEquals(sampleConversation, deserializedContent.conversation)
  }

  private fun createSampleNotificationContent(): NotificationContent {
    return NotificationContent.Builder()
      .setTitle("Test Title")
      .setText("Test Text")
      .setSubtitle("Test Subtitle")
      .setBadgeCount(5)
      .setSound(Uri.parse("content://media/external/audio/media/123"))
      .setVibrationPattern(longArrayOf(0, 200, 200, 200))
      .setBody(JSONObject(mockData))
      .setPriority(NotificationPriority.HIGH)
      .setColor(0xFF0000)
      .setAutoDismiss(true)
      .setCategoryId("test_category")
      .setSticky(false)
      .build()
  }

  private fun serializeAndDeserialize(content: NotificationContent): NotificationContent {
    val byteArrayOutputStream = ByteArrayOutputStream()
    ObjectOutputStream(byteArrayOutputStream).use { it.writeObject(content) }
    return ObjectInputStream(ByteArrayInputStream(byteArrayOutputStream.toByteArray())).use {
      it.readObject() as NotificationContent
    }
  }

  private fun assertNotificationContentEquals(expected: NotificationContent, actual: NotificationContent) {
    assertEquals(expected.title, actual.title)
    assertEquals(expected.text, actual.text)
    assertEquals(expected.subText, actual.subText)
    assertEquals(expected.badgeCount, actual.badgeCount)
    assertEquals(expected.shouldPlayDefaultSound, actual.shouldPlayDefaultSound)
    assertEquals(expected.soundName, actual.soundName)
    assertEquals(expected.shouldUseDefaultVibrationPattern, actual.shouldUseDefaultVibrationPattern)
    assertArrayEquals(expected.vibrationPattern, actual.vibrationPattern)
    assertEquals(expected.body?.toString(), actual.body?.toString())
    assertEquals(expected.priority, actual.priority)
    assertEquals(expected.color, actual.color)
    assertEquals(expected.isAutoDismiss, actual.isAutoDismiss)
    assertEquals(expected.categoryId, actual.categoryId)
    assertEquals(expected.isSticky, actual.isSticky)
    assertEquals(expected.group, actual.group)
  }
}
