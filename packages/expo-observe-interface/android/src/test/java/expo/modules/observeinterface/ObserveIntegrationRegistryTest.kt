package expo.modules.observeinterface

import java.util.Collections
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private class TestIntegration(override val name: String) : ObserveIntegration {
  override fun setup(config: Map<String, Any?>, observe: ObserveClient): (() -> Unit)? = null
}

private class TestHost : ObserveIntegrationHost {
  val names: MutableList<String> = Collections.synchronizedList(mutableListOf())

  override fun register(integration: ObserveIntegration) {
    names.add(integration.name)
  }
}

class ObserveIntegrationRegistryTest {
  private val registry = ObserveIntegrationRegistry()
  private val host = TestHost()

  @Test
  fun `passes the integrations registered before the host is set`() {
    registry.register(TestIntegration("a"))
    registry.register(TestIntegration("b"))
    assertTrue(host.names.isEmpty())

    registry.setHost(host)

    assertEquals(listOf("a", "b"), host.names)
  }

  @Test
  fun `passes the integrations registered after the host is set`() {
    registry.setHost(host)
    registry.register(TestIntegration("a"))

    assertEquals(listOf("a"), host.names)
  }

  @Test
  fun `passes each integration once when they register from several threads`() {
    val executor = Executors.newFixedThreadPool(8)
    val start = CountDownLatch(1)
    val tasks = (0 until 100).map { index ->
      executor.submit {
        start.await()
        registry.register(TestIntegration("$index"))
      }
    } + executor.submit {
      start.await()
      registry.setHost(host)
    }
    start.countDown()
    tasks.forEach { it.get(10, TimeUnit.SECONDS) }
    executor.shutdown()

    assertEquals((0 until 100).map { "$it" }.sorted(), host.names.sorted())
  }
}
