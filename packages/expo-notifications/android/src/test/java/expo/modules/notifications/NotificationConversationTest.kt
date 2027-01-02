package expo.modules.notifications

import androidx.test.core.app.ApplicationProvider
import expo.modules.core.arguments.MapArguments
import expo.modules.notifications.notifications.ArgumentsNotificationContentBuilder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class NotificationConversationTest {
  @Test
  fun `conversation is read from the content input`() {
    val content = contentWith(
      mapOf(
        "user" to mapOf("id" to "me", "name" to "You"),
        "title" to "Design team",
        "messages" to listOf(
          mapOf(
            "text" to "Is the build ready?",
            "date" to 1796220000000.0,
            "sender" to mapOf("id" to "u_12", "name" to "Kofi", "image" to "file:///data/kofi.jpg")
          ),
          mapOf("text" to "Almost", "date" to 1796220030000.0)
        )
      )
    )

    assertEquals(sampleConversation, content.conversation)
  }

  @Test
  fun `empty identifiers, titles and images are left out`() {
    val content = contentWith(
      mapOf(
        "user" to mapOf("id" to "", "name" to "You", "image" to ""),
        "title" to "",
        "messages" to listOf(mapOf("text" to "Hi", "date" to 1.0, "sender" to mapOf("id" to "", "name" to "Kofi")))
      )
    )

    val conversation = content.conversation!!
    assertNull(conversation.title)
    assertNull(conversation.user.id)
    assertNull(conversation.user.image)
    assertNull(conversation.messages.single().sender!!.id)
  }

  @Test
  fun `only the most recent messages are kept`() {
    val content = contentWith(
      mapOf(
        "user" to mapOf("name" to "You"),
        "messages" to (1..30).map { mapOf("text" to "Message $it", "date" to it.toDouble()) }
      )
    )

    assertEquals((6..30).map { "Message $it" }, content.conversation!!.messages.map { it.text })
  }

  @Test
  fun `an invalid conversation is ignored`() {
    val user = mapOf("name" to "You")
    val message = mapOf("text" to "Hi", "date" to 1.0)
    val invalid = listOf(
      "not an object",
      listOf(message),
      mapOf("messages" to listOf(message)),
      mapOf("user" to user, "messages" to emptyList<Any>()),
      mapOf("user" to mapOf("name" to ""), "messages" to listOf(message)),
      mapOf("user" to user, "messages" to listOf(mapOf("text" to "No date"))),
      mapOf("user" to user, "messages" to listOf(mapOf("text" to "Hi", "date" to Double.NaN))),
      mapOf("user" to user, "messages" to listOf(mapOf("text" to "Hi", "date" to Double.POSITIVE_INFINITY))),
      mapOf("user" to user, "messages" to listOf(message + ("sender" to "Kofi")))
    )

    for (conversation in invalid) {
      assertNull("$conversation", contentWith(conversation).conversation)
    }
  }

  private fun contentWith(conversation: Any) =
    ArgumentsNotificationContentBuilder(ApplicationProvider.getApplicationContext())
      .setPayload(MapArguments(mapOf("title" to "Title", "conversation" to conversation)))
      .build()
}
