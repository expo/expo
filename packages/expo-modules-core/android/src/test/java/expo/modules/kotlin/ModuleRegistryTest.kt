package expo.modules.kotlin

import android.view.View
import com.google.common.truth.Truth
import expo.modules.kotlin.events.EventName
import expo.modules.kotlin.modules.LazyModuleDefinition
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import io.mockk.mockk
import org.junit.Assert
import org.junit.Test
import java.lang.ref.WeakReference
import java.util.concurrent.atomic.AtomicInteger

class M1 : Module() {
  override fun definition() = ModuleDefinition {
    Name("m1")
  }
}

class M2 : Module() {
  override fun definition() = ModuleDefinition {
    Name("m2")
  }
}

class LazyM3 : Module(), LazyModuleDefinition {
  override fun definition() = ModuleDefinition {
    builds.incrementAndGet()
    Name("m3")
  }

  companion object {
    val builds = AtomicInteger()
  }
}

class EagerM4 : Module() {
  override fun definition() = ModuleDefinition {
    Name("m4")
    OnCreate { onCreateCalls.incrementAndGet() }
  }

  companion object {
    val onCreateCalls = AtomicInteger()
  }
}

class ModuleRegistryTest {

  @Test
  fun `should register all classes from provider`() {
    val provider = object : ModulesProvider {
      override fun getModulesMap(): Map<Class<out Module>, String?> {
        return mapOf(
          M1::class.java to null,
          M2::class.java to null
        )
      }
    }
    val moduleRegistry = ModuleRegistry(WeakReference(mockk()))

    moduleRegistry.register(provider)

    Truth.assertThat(moduleRegistry.toList()).hasSize(2)

    Truth.assertThat(moduleRegistry.hasModule("m1")).isTrue()
    Truth.assertThat(moduleRegistry.hasModule("m2")).isTrue()

    Truth.assertThat(moduleRegistry.getModule("m1")).isInstanceOf(M1::class.java)
    Truth.assertThat(moduleRegistry.getModule("m2")).isInstanceOf(M2::class.java)
  }

  @Test
  fun `should throw on incorrect definition`() {
    class IncorrectModule : Module() {
      override fun definition() = ModuleDefinition { }
    }

    val provider = object : ModulesProvider {
      override fun getModulesMap(): Map<Class<out Module>, String?> {
        return mapOf(IncorrectModule::class.java to null)
      }
    }
    val moduleRegistry = ModuleRegistry(mockk())

    try {
      moduleRegistry.register(provider)
      Assert.fail("Module registry should throw.")
    } catch (_: Exception) {
    }
  }

  @Test
  fun `should return holder for module`() {
    val provider = object : ModulesProvider {
      override fun getModulesMap(): Map<Class<out Module>, String?> {
        return mapOf(M1::class.java to null)
      }
    }

    val moduleRegistry = ModuleRegistry(WeakReference(mockk()))
    moduleRegistry.register(provider)
    val m1 = moduleRegistry.getModule("m1")!!
    val holder = moduleRegistry.getModuleHolder(m1)

    Truth.assertThat(holder).isNotNull()
    Truth.assertThat(holder).isSameInstanceAs(moduleRegistry.getModuleHolder("m1"))
  }

  @Test
  fun `should not build lazy definitions to register modules, post events or look up views`() {
    LazyM3.builds.set(0)
    EagerM4.onCreateCalls.set(0)
    val provider = object : ModulesProvider {
      override fun getModulesMap(): Map<Class<out Module>, String?> {
        return mapOf(
          LazyM3::class.java to "m3",
          EagerM4::class.java to null
        )
      }
    }
    val moduleRegistry = ModuleRegistry(WeakReference(mockk()))

    moduleRegistry.register(provider)
    moduleRegistry.post(EventName.ACTIVITY_ENTERS_FOREGROUND)
    moduleRegistry.postOnCreate()
    moduleRegistry.post(EventName.ACTIVITY_ENTERS_BACKGROUND)
    moduleRegistry.post(EventName.ON_NEW_INTENT, Unit)
    moduleRegistry.post(EventName.ON_ACTIVITY_RESULT, Unit, Unit)
    moduleRegistry.registerActivityContracts()

    Truth.assertThat(moduleRegistry.hasModule("m3")).isTrue()
    Truth.assertThat(moduleRegistry.getModule("m3")).isInstanceOf(LazyM3::class.java)
    Truth.assertThat(moduleRegistry.getModule<LazyM3>()).isNotNull()
    Truth.assertThat(moduleRegistry.getModuleHolder(View::class.java)).isNull()
    Truth.assertThat(moduleRegistry.getViewDefinition(moduleRegistry.getModuleHolder("m3")!!, "m3")).isNull()
    Truth.assertThat(EagerM4.onCreateCalls.get()).isEqualTo(1)

    moduleRegistry.post(EventName.MODULE_DESTROY)
    moduleRegistry.cleanUp()

    Truth.assertThat(LazyM3.builds.get()).isEqualTo(0)
  }
}
