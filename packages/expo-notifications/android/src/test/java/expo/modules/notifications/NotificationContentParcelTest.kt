package expo.modules.notifications

import android.net.Uri
import android.os.Parcel
import expo.modules.notifications.notifications.model.NotificationContent
import expo.modules.notifications.notifications.model.NotificationConversation
import expo.modules.notifications.notifications.model.NotificationRequest
import expo.modules.notifications.notifications.triggers.TimeIntervalTrigger
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class NotificationContentParcelTest {
  @Test
  fun `group survives a Parcel round trip`() {
    val original = NotificationContent.Builder().setTitle("Title").setSticky(true).setGroup("group-a").build()

    val parcel = Parcel.obtain()
    try {
      original.writeToParcel(parcel, 0)
      parcel.setDataPosition(0)
      val restored = NotificationContent.CREATOR.createFromParcel(parcel)

      assertEquals("group-a", restored.group)
      assertEquals(true, restored.isSticky)
    } finally {
      parcel.recycle()
    }
  }

  @Test
  fun `image survives a Parcel round trip`() {
    val original = NotificationContent.Builder().setImage(Uri.parse("file:///data/image.jpg")).build()

    val parcel = Parcel.obtain()
    try {
      original.writeToParcel(parcel, 0)
      parcel.setDataPosition(0)
      val restored = NotificationContent.CREATOR.createFromParcel(parcel)

      assertEquals(Uri.parse("file:///data/image.jpg"), restored.imageUri)
    } finally {
      parcel.recycle()
    }
  }

  @Test
  fun `reading a request written before image support preserves the trigger`() {
    val parcel = Parcel.obtain()
    try {
      parcel.writeString("request-id")
      parcel.writeString(NotificationContent::class.java.name)
      // The legacy content ends at group, immediately followed by the request's trigger.
      parcel.writeString("Title")
      parcel.writeString("Body")
      parcel.writeString(null)
      parcel.writeSerializable(null)
      parcel.writeByte(0)
      parcel.writeParcelable(null, 0)
      parcel.writeByte(0)
      parcel.writeLongArray(null)
      parcel.writeString("""{"key":"value"}""")
      parcel.writeSerializable(null)
      parcel.writeSerializable(null)
      parcel.writeByte(1)
      parcel.writeString(null)
      parcel.writeByte(1)
      parcel.writeString("group-a")
      parcel.writeParcelable(TimeIntervalTrigger(null, 60L, false), 0)

      parcel.setDataPosition(0)
      val request = NotificationRequest.CREATOR.createFromParcel(parcel)
      val content = request.content as NotificationContent
      assertEquals("request-id", request.identifier)
      assertEquals("value", content.body?.getString("key"))
      assertEquals(true, content.isSticky)
      assertEquals("group-a", content.group)
      assertNull(content.imageUri)
      assertEquals(60L, (request.trigger as TimeIntervalTrigger).timeInterval)
    } finally {
      parcel.recycle()
    }
  }

  @Test
  fun `conversation survives a Parcel round trip`() {
    val original = NotificationContent.Builder().setConversation(sampleConversation).build()

    val parcel = Parcel.obtain()
    try {
      original.writeToParcel(parcel, 0)
      parcel.setDataPosition(0)
      val restored = NotificationContent.CREATOR.createFromParcel(parcel)

      assertEquals(sampleConversation, restored.conversation)
    } finally {
      parcel.recycle()
    }
  }

  @Test
  fun `a request with a conversation keeps its trigger after a Parcel round trip`() {
    val original = NotificationRequest(
      "request-id",
      NotificationContent.Builder().setConversation(sampleConversation).setImage(Uri.parse("file:///data/image.jpg")).build(),
      TimeIntervalTrigger(null, 60L, false)
    )

    val parcel = Parcel.obtain()
    try {
      original.writeToParcel(parcel, 0)
      parcel.setDataPosition(0)
      val request = NotificationRequest.CREATOR.createFromParcel(parcel)

      val content = request.content as NotificationContent
      assertEquals(sampleConversation, content.conversation)
      assertEquals(Uri.parse("file:///data/image.jpg"), content.imageUri)
      assertEquals(60L, (request.trigger as TimeIntervalTrigger).timeInterval)
    } finally {
      parcel.recycle()
    }
  }

  @Test
  fun `reading a request written before conversation support preserves the image and the trigger`() {
    val parcel = Parcel.obtain()
    try {
      parcel.writeString("request-id")
      parcel.writeString(NotificationContent::class.java.name)
      // The content as written with an image, immediately followed by the request's trigger.
      parcel.writeString("Title")
      parcel.writeString("Body")
      parcel.writeString(null)
      parcel.writeSerializable(null)
      parcel.writeByte(0)
      parcel.writeParcelable(null, 0)
      parcel.writeByte(0)
      parcel.writeLongArray(null)
      parcel.writeString(null)
      parcel.writeSerializable(null)
      parcel.writeSerializable(null)
      parcel.writeByte(1)
      parcel.writeString(null)
      parcel.writeByte(2)
      parcel.writeByte(0)
      parcel.writeString("group-a")
      parcel.writeParcelable(Uri.parse("file:///data/image.jpg"), 0)
      parcel.writeParcelable(TimeIntervalTrigger(null, 60L, false), 0)

      parcel.setDataPosition(0)
      val request = NotificationRequest.CREATOR.createFromParcel(parcel)
      val content = request.content as NotificationContent
      assertEquals("group-a", content.group)
      assertEquals(Uri.parse("file:///data/image.jpg"), content.imageUri)
      assertNull(content.conversation)
      assertEquals(60L, (request.trigger as TimeIntervalTrigger).timeInterval)
    } finally {
      parcel.recycle()
    }
  }
}

internal val sampleConversation = NotificationConversation(
  user = NotificationConversation.Person(id = "me", name = "You", image = null),
  title = "Design team",
  messages = listOf(
    NotificationConversation.Message(
      text = "Is the build ready?",
      date = 1796220000000L,
      sender = NotificationConversation.Person(id = "u_12", name = "Kofi", image = "file:///data/kofi.jpg")
    ),
    NotificationConversation.Message(text = "Almost", date = 1796220030000L, sender = null)
  )
)
