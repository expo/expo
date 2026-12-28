package expo.modules.sharing

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.text.SpannableString
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class ShareIntentDataParserTest {
  private val context: Context = RuntimeEnvironment.getApplication()
  private val photoUri: Uri = Uri.fromFile(
    File(context.cacheDir, "photo.png").apply { writeBytes(byteArrayOf(1, 2, 3)) }
  )

  private fun sendIntent(type: String, text: CharSequence? = null, stream: Uri? = null) =
    Intent(Intent.ACTION_SEND).apply {
      this.type = type
      text?.let { putExtra(Intent.EXTRA_TEXT, it) }
      stream?.let { putExtra(Intent.EXTRA_STREAM, it) }
    }

  private fun parse(intent: Intent) =
    SimpleShareIntentDataParser.parse(context, intent).map { it.shareType to it.value }

  private fun resolve(intent: Intent) =
    ResolvingShareIntentDataParser.parse(context, intent)

  @Test
  fun `a caption with an attachment gives the text first, then the file`() {
    val intent = sendIntent("image/png", text = "Look at this", stream = photoUri)

    assertEquals(
      listOf(ShareType.Text to "Look at this", ShareType.Image to photoUri.toString()),
      parse(intent)
    )
    val resolved = resolve(intent)
    assertEquals(
      listOf(ShareType.Text to "Look at this", ShareType.Image to photoUri.toString()),
      resolved.map { it.shareType to it.value }
    )
    assertNotNull(resolved[1].contentUri)
  }

  @Test
  fun `a blank caption with an attachment is ignored`() {
    val intent = sendIntent("image/png", text = " ", stream = photoUri)

    assertEquals(listOf(ShareType.Image to photoUri.toString()), parse(intent))
    assertEquals(listOf(ShareType.Image to photoUri.toString()), resolve(intent).map { it.shareType to it.value })
  }

  @Test
  fun `blank text without an attachment is kept`() {
    val intent = sendIntent("text/plain", text = " ")

    assertEquals(listOf(ShareType.Text to " "), parse(intent))
    assertEquals(listOf(ShareType.Text to " "), resolve(intent).map { it.shareType to it.value })
  }

  @Test
  fun `text shared with a MIME type other than text-plain is kept`() {
    val intent = sendIntent("text/html", text = "<b>Hello</b>")

    assertEquals(listOf(ShareType.Text to "<b>Hello</b>"), parse(intent))
    assertEquals(listOf(ShareType.Text to "<b>Hello</b>"), resolve(intent).map { it.shareType to it.value })
  }

  @Test
  fun `styled text is kept`() {
    // `ShareCompat.IntentBuilder.setHtmlText()` puts a `Spanned` into `EXTRA_TEXT`.
    val intent = sendIntent("text/html", text = SpannableString("Hello"))

    assertEquals(listOf(ShareType.Text to "Hello"), parse(intent))
    assertEquals(listOf(ShareType.Text to "Hello"), resolve(intent).map { it.shareType to it.value })
  }

  @Test
  fun `a URL caption with an attachment is returned without fetching it`() {
    // The `.invalid` top-level domain never resolves, so a fetch would fail the whole parse.
    val intent = sendIntent("image/png", text = "https://does-not-exist.invalid/page", stream = photoUri)

    val resolved = resolve(intent)

    assertEquals(
      listOf(ShareType.Url to "https://does-not-exist.invalid/page", ShareType.Image to photoUri.toString()),
      resolved.map { it.shareType to it.value }
    )
    assertNull(resolved[0].contentUri)
  }
}
