package expo.modules.kotlin

import com.google.common.truth.Truth
import expo.modules.kotlin.modules.Module
import io.mockk.mockk
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.lang.ref.WeakReference

private val emptyModulesProvider = object : ModulesProvider {
  override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap()
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class AppContextTest {
  private fun liveAsyncFunctionQueueThreads(): Set<Thread> =
    Thread.getAllStackTraces().keys
      .filter { it.name == "expo.modules.AsyncFunctionQueue" && it.isAlive }
      .toSet()

  @Test
  fun `onDestroy should stop the async function queue thread`() {
    val threadsBefore = liveAsyncFunctionQueueThreads()
    val appContext = AppContext(
      emptyModulesProvider,
      mockk(relaxed = true),
      WeakReference(mockk(relaxed = true))
    )
    val queueThread = (liveAsyncFunctionQueueThreads() - threadsBefore).single()

    appContext.onDestroy()
    queueThread.join(5_000)

    Truth.assertThat(queueThread.isAlive).isFalse()
  }
}
