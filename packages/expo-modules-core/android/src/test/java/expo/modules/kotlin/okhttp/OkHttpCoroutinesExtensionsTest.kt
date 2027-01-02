package expo.modules.kotlin.okhttp

import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.mockkStatic
import io.mockk.runs
import io.mockk.slot
import io.mockk.unmockkStatic
import io.mockk.verify
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Response
import okhttp3.internal.closeQuietly
import org.junit.After
import org.junit.Before
import org.junit.Test
import java.io.Closeable

class OkHttpCoroutinesExtensionsTest {
  // The tests run with OkHttp 4, but an app can resolve OkHttp 5, which removed `okhttp3.internal.Util`.
  @Before
  fun setUp() {
    mockkStatic(Closeable::closeQuietly)
    every { any<Closeable>().closeQuietly() } throws NoClassDefFoundError("okhttp3/internal/Util")
  }

  @After
  fun tearDown() {
    unmockkStatic(Closeable::closeQuietly)
  }

  @Test
  fun `await closes a response that arrives after cancellation`() = runTest {
    val callback = slot<Callback>()
    val call = mockk<Call>(relaxed = true) {
      every { enqueue(capture(callback)) } just runs
    }
    val response = mockk<Response>(relaxed = true)

    val job = launch(start = CoroutineStart.UNDISPATCHED) { call.await() }
    job.cancel()
    callback.captured.onResponse(call, response)

    verify(exactly = 1) { response.close() }
  }
}
