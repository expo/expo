package expo.modules.notifications

import android.net.Uri
import android.os.Bundle
import androidx.core.os.bundleOf
import expo.modules.notifications.notifications.NotificationSerializer
import expo.modules.notifications.notifications.model.NotificationContent
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class NotificationSerializerTest {
  @Test
  fun `JSON nulls are kept as present keys with null values`() {
    val bundle = NotificationSerializer.toBundle(JSONObject("""{"present":"value","absent":null}"""))

    assertEquals("value", bundle.getString("present"))
    assertTrue(bundle.containsKey("absent"))
    assertNull(bundle.getString("absent"))
  }

  @Test
  fun `nested objects and arrays are converted`() {
    val bundle = NotificationSerializer.toBundle(JSONObject("""{"nested":{"a":1},"list":[1,null]}"""))

    assertEquals(1, bundle.getBundle("nested")?.getInt("a"))
    @Suppress("DEPRECATION") // JSON arrays are stored as untyped ArrayLists.
    assertEquals(listOf(1, null), bundle.get("list"))
  }

  @Test
  fun `a null input serializes to null`() {
    assertNull(NotificationSerializer.toBundle(null as JSONObject?))
  }

  private fun serializedContent(extras: android.os.Bundle): android.os.Bundle =
    NotificationSerializer.toResponseBundleFromExtras(extras)
      .getBundle("notification")!!
      .getBundle("request")!!
      .getBundle("content")!!

  @Test
  fun `toResponseBundleFromExtras passes threadIdentifier through`() {
    val content = serializedContent(bundleOf("title" to "t", "threadIdentifier" to "thread-1"))
    assertEquals("thread-1", content.getString("threadIdentifier"))
  }

  @Test
  fun `toResponseBundleFromExtras normalizes empty threadIdentifier to null`() {
    val content = serializedContent(bundleOf("title" to "t", "threadIdentifier" to ""))
    assertNull(content.getString("threadIdentifier"))
  }

  @Test
  fun `content image is serialized`() {
    val content = NotificationContent.Builder().setImage(Uri.parse("file:///data/image.jpg")).build()
    assertEquals("file:///data/image.jpg", NotificationSerializer.toBundle(content).getString("image"))
  }

  @Test
  fun `content without an image has a null image`() {
    val content = NotificationContent.Builder().setTitle("t").build()
    val bundle = NotificationSerializer.toBundle(content)
    assertTrue(bundle.containsKey("image"))
    assertNull(bundle.getString("image"))
  }

  @Test
  fun `toResponseBundleFromExtras returns a null image`() {
    val content = serializedContent(bundleOf("title" to "t"))
    assertTrue(content.containsKey("image"))
    assertNull(content.getString("image"))
  }

  @Test
  fun `content conversation is serialized`() {
    val content = NotificationContent.Builder().setConversation(sampleConversation).build()
    val conversation = NotificationSerializer.toBundle(content).getBundle("conversation")!!

    assertEquals("You", conversation.getBundle("user")?.getString("name"))
    assertEquals("Design team", conversation.getString("title"))
    val messages = conversation.getParcelableArrayList<Bundle>("messages")!!
    assertEquals(2, messages.size)
    assertEquals("Is the build ready?", messages[0].getString("text"))
    assertEquals(1796220000000L, messages[0].getLong("date"))
    assertEquals("file:///data/kofi.jpg", messages[0].getBundle("sender")?.getString("image"))
    assertFalse(messages[1].containsKey("sender"))
  }

  @Test
  fun `content without a conversation has no conversation key`() {
    val content = NotificationContent.Builder().setTitle("t").build()
    assertFalse(NotificationSerializer.toBundle(content).containsKey("conversation"))
  }
}
