package expo.modules.kotlin

import com.google.common.truth.Truth
import expo.modules.PromiseMock
import expo.modules.PromiseState
import expo.modules.assertThrows
import expo.modules.kotlin.events.EventName
import expo.modules.kotlin.exception.FunctionCallException
import expo.modules.kotlin.modules.LazyModuleDefinition
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

class EmptyModule : Module() {
  override fun definition() = ModuleDefinition {}
}

private class LazyCountingModule(private val builds: AtomicInteger) : Module(), LazyModuleDefinition {
  override fun definition() = ModuleDefinition {
    builds.incrementAndGet()
    Name("lazy")
    Function("add") { a: Int, b: Int -> a + b }
  }
}

private class EagerCountingModule(private val builds: AtomicInteger) : Module() {
  override fun definition() = ModuleDefinition {
    builds.incrementAndGet()
    Name("eager")
  }
}

private class LazyModuleWithListener : Module(), LazyModuleDefinition {
  override fun definition() = ModuleDefinition {
    Name("lazy-with-listener")
    OnCreate { }
  }
}

class ModuleHolderTest {
  @Test
  fun `should cache module instance`() {
    val holder = ModuleHolder(EmptyModule(), "empty-module")
    val firstInstance = holder.module
    val secondInstance = holder.module

    Truth.assertThat(firstInstance).isSameInstanceAs(secondInstance)
  }

  @Test
  fun `should throw if method doesn't exist`() {
    val holder = ModuleHolder(EmptyModule(), "empty-module")
    val promise = PromiseMock()

    assertThrows<FunctionCallException>(
      """
      Call to function 'empty-module.not_existing_method' has been rejected.
      → Caused by: Method does not exist.
      """.trimIndent()
    ) {
      holder.call("not_existing_method", emptyArray(), promise)
    }

    Truth.assertThat(promise.state).isEqualTo(PromiseState.NONE)
  }

  @Test
  fun `should not build a lazy definition to post events or register contracts`() {
    val builds = AtomicInteger()
    val holder = ModuleHolder(LazyCountingModule(builds), "lazy")

    Truth.assertThat(holder.name).isEqualTo("lazy")
    holder.post(EventName.MODULE_CREATE)
    holder.post(EventName.ACTIVITY_ENTERS_FOREGROUND, Unit)
    holder.post(EventName.ON_ACTIVITY_RESULT, Unit, Unit)
    holder.post(EventName.MODULE_DESTROY)
    holder.registerContracts()

    Truth.assertThat(builds.get()).isEqualTo(0)
  }

  @Test
  fun `should build a lazy definition once on first use`() {
    val builds = AtomicInteger()
    val holder = ModuleHolder(LazyCountingModule(builds), "lazy")

    Truth.assertThat(holder.definition.syncFunctions.keys).containsExactly("add")
    Truth.assertThat(holder.definition.name).isEqualTo("lazy")
    Truth.assertThat(builds.get()).isEqualTo(1)
  }

  @Test
  fun `should build a lazy definition once when first used from many threads`() {
    val builds = AtomicInteger()
    val holder = ModuleHolder(LazyCountingModule(builds), "lazy")
    val threads = 8
    val executor = Executors.newFixedThreadPool(threads)
    val start = CountDownLatch(1)

    try {
      val definitions = (1..threads).map {
        executor.submit<Any> {
          start.await()
          holder.definition
        }
      }
      start.countDown()

      Truth.assertThat(definitions.map { it.get(10, TimeUnit.SECONDS) }.toSet()).hasSize(1)
      Truth.assertThat(builds.get()).isEqualTo(1)
    } finally {
      executor.shutdownNow()
    }
  }

  @Test
  fun `should build the definition eagerly without a name`() {
    val builds = AtomicInteger()
    val holder = ModuleHolder(LazyCountingModule(builds), null)

    Truth.assertThat(builds.get()).isEqualTo(1)
    Truth.assertThat(holder.name).isEqualTo("lazy")
  }

  @Test
  fun `should build the definition eagerly for modules without LazyModuleDefinition`() {
    val builds = AtomicInteger()
    ModuleHolder(EagerCountingModule(builds), "eager")

    Truth.assertThat(builds.get()).isEqualTo(1)
  }

  @Test
  fun `should throw when a lazy definition has lifecycle listeners`() {
    val holder = ModuleHolder(LazyModuleWithListener(), "lazy-with-listener")

    assertThrows<IllegalStateException>("implements LazyModuleDefinition") {
      holder.definition
    }
  }
}
