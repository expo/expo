package expo.modules.image.events

import com.bumptech.glide.load.HttpException
import com.bumptech.glide.load.engine.GlideException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.FileNotFoundException
import java.io.IOException
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import javax.net.ssl.SSLHandshakeException

/**
 * These expectations are shared with `ios/ExpoImageTests/ImageLoadFailureTests.swift`, so a code
 * added here belongs there too.
 */
class ImageLoadFailureTest {
  private fun failure(vararg causes: Throwable) =
    ImageLoadFailure.from(GlideException("Failed to load resource", causes.toList()))

  @Test
  fun `does not report a cancelled load`() {
    assertNull(failure(IOException("Canceled")))
  }

  @Test
  fun `does not report a cancellation wrapped as a cause`() {
    assertNull(failure(IOException("Fetch failed", IOException("Canceled"))))
  }

  @Test
  fun `does not report a cancellation listed after a mapped cause`() {
    assertNull(failure(SocketException("Socket closed"), IOException("Canceled")))
  }

  @Test
  fun `maps an HTTP status to a client or server error`() {
    assertEquals(ImageLoadFailure("HttpClientError", httpStatus = 404), failure(HttpException("Not Found", 404)))
    assertEquals(ImageLoadFailure("HttpServerError", httpStatus = 503), failure(HttpException("Unavailable", 503)))
  }

  @Test
  fun `maps network errors`() {
    assertEquals("NetworkUnreachable", failure(UnknownHostException("example.com"))?.code)
    assertEquals("NetworkTimeout", failure(SocketTimeoutException())?.code)
    assertEquals("SecureConnectionFailed", failure(SSLHandshakeException("bad certificate"))?.code)
  }

  @Test
  fun `maps the cause of an HTTP exception without a status`() {
    val exception = HttpException("Failed to connect", -1, UnknownHostException("example.com"))
    assertEquals("NetworkUnreachable", failure(exception)?.code)
  }

  @Test
  fun `maps a cause nested in another Glide exception`() {
    val nested = GlideException("Fetching data failed", FileNotFoundException("/missing.png"))
    assertEquals("FileNotFound", failure(nested)?.code)
  }

  @Test
  fun `names the root cause of an unknown failure`() {
    assertEquals(
      ImageLoadFailure("Unknown", detail = "java.lang.IllegalStateException"),
      failure(IllegalStateException("bad state"))
    )
    assertEquals(ImageLoadFailure("Unknown"), ImageLoadFailure.from(null))
  }
}
