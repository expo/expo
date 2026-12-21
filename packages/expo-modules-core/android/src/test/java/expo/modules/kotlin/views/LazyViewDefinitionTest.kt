package expo.modules.kotlin.views

import android.widget.FrameLayout
import android.widget.TextView
import com.google.common.truth.Truth
import expo.modules.kotlin.KotlinInteropModuleRegistry
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.types.descriptors.typeDescriptorOf
import io.mockk.mockk
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.lang.ref.WeakReference
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

private val lazyViewBuilds = AtomicInteger()

private fun buildFrameView(): ViewManagerDefinition =
  ViewDefinitionBuilder(FrameLayout::class, typeDescriptorOf<FrameLayout>()).apply {
    Name("FrameView")
    Events("onTap", "onLongPress")
    Prop("title") { _: FrameLayout, _: String -> }
    Prop("count") { _: FrameLayout, _: Int -> }
    AsyncFunction("focus") { _: FrameLayout -> }
  }.build()

private fun lazyFrameView() = ViewManagerDefinition.lazy("FrameView", FrameLayout::class.java) {
  lazyViewBuilds.incrementAndGet()
  buildFrameView()
}

internal class LazyViewsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LazyViews")
    registerViewDefinition(lazyFrameView())
    View(TextView::class) {}
  }
}

internal class EagerViewsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("EagerViews")
    registerViewDefinition(buildFrameView())
    View(TextView::class) {}
  }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class LazyViewDefinitionTest {
  private fun createRegistry(vararg modules: Class<out Module>) = KotlinInteropModuleRegistry(
    object : ModulesProvider {
      override fun getModulesMap(): Map<Class<out Module>, String?> = modules.associateWith { null }
    },
    mockk(relaxed = true),
    WeakReference(mockk(relaxed = true))
  )

  @Before
  fun resetCounter() {
    lazyViewBuilds.set(0)
  }

  @Test
  fun `registering modules and view managers doesn't build lazy views`() {
    val registry = createRegistry(LazyViewsModule::class.java)
    val moduleRegistry = registry.appContext.registry

    val delegates = registry.exportViewManagerDelegates()
    val viewManagers = delegates.map { it.toRNViewManager() }
    // What `FabricComponentsRegistry` reads.
    val componentNames = delegates.map { it.viewManagerName }
    val stateProps = delegates.map { it.stateProps }
    registry.updateModuleHoldersInViewDelegates(delegates)
    val holder = moduleRegistry.getModuleHolder(FrameLayout::class.java)
    moduleRegistry.getViewDefinition(requireNotNull(holder), FrameLayout::class.java)
    moduleRegistry.getViewDefinition(holder, "FrameView")

    Truth.assertThat(lazyViewBuilds.get()).isEqualTo(0)
    Truth.assertThat(componentNames).containsExactly(
      "ViewManagerAdapter_LazyViews",
      "ViewManagerAdapter_LazyViews_FrameView",
      "ViewManagerAdapter_LazyViews_TextView"
    )
    Truth.assertThat(viewManagers.map { it.name }).isEqualTo(componentNames)
    Truth.assertThat(viewManagers[0]).isInstanceOf(GroupViewManagerWrapper::class.java)
    Truth.assertThat(stateProps.flatten()).isEmpty()
    Truth.assertThat(delegates.none { it.hasStateProps }).isTrue()
  }

  @Test
  fun `lazy view is built once on first use`() {
    val definition = lazyFrameView()
    Truth.assertThat(definition.isBuilt).isFalse()

    val props = definition.props
    definition.callbacksDefinition
    definition.asyncFunctions
    definition.propsNames

    Truth.assertThat(definition.isBuilt).isTrue()
    Truth.assertThat(definition.props).isSameInstanceAs(props)
    Truth.assertThat(lazyViewBuilds.get()).isEqualTo(1)
  }

  @Test
  fun `concurrent first uses build the lazy view once`() {
    val definition = lazyFrameView()
    val threads = 8
    val barrier = CyclicBarrier(threads)
    val executor = Executors.newFixedThreadPool(threads)

    val results = try {
      (1..threads)
        .map {
          executor.submit<Map<String, AnyViewProp>> {
            barrier.await()
            definition.props
          }
        }
        .map { it.get(10, TimeUnit.SECONDS) }
    } finally {
      executor.shutdownNow()
    }

    Truth.assertThat(lazyViewBuilds.get()).isEqualTo(1)
    results.forEach { Truth.assertThat(it).isSameInstanceAs(results.first()) }
  }

  @Test
  fun `lazy views export the same view managers and metadata as eager views`() {
    val registry = createRegistry(LazyViewsModule::class.java, EagerViewsModule::class.java)

    val delegates = registry.exportViewManagerDelegates()
    val metadata = registry.viewManagersMetadata()
    Truth.assertThat(lazyViewBuilds.get()).isEqualTo(1)

    val lazyDelegates = delegates.filter { it.moduleHolder.name == "LazyViews" }
    val eagerDelegates = delegates.filter { it.moduleHolder.name == "EagerViews" }
    Truth.assertThat(lazyDelegates.map { it.name.removePrefix("LazyViews") })
      .isEqualTo(eagerDelegates.map { it.name.removePrefix("EagerViews") })

    lazyDelegates.zip(eagerDelegates).forEach { (lazy, eager) ->
      Truth.assertThat(lazy.definition.getViewManagerType()).isEqualTo(eager.definition.getViewManagerType())
      Truth.assertThat(lazy.definition.propsNames).isEqualTo(eager.definition.propsNames)
      Truth.assertThat(lazy.props.mapValues { it.value.type.typeDescriptor.jClass })
        .isEqualTo(eager.props.mapValues { it.value.type.typeDescriptor.jClass })
      Truth.assertThat(lazy.getExportedCustomDirectEventTypeConstants()).isEqualTo(eager.getExportedCustomDirectEventTypeConstants())
      Truth.assertThat(lazy.definition.asyncFunctions.size).isEqualTo(eager.definition.asyncFunctions.size)
      Truth.assertThat(lazy.stateProps).isEqualTo(eager.stateProps)
    }

    Truth.assertThat(metadata["LazyViews"]).isEqualTo(metadata["EagerViews"])
    Truth.assertThat(metadata["LazyViews_FrameView"]).isEqualTo(metadata["EagerViews_FrameView"])
    Truth.assertThat(metadata["LazyViews_TextView"]).isEqualTo(metadata["EagerViews_TextView"])
    Truth.assertThat(metadata["LazyViews_FrameView"]).isEqualTo(mapOf("propsNames" to listOf("title", "count")))
  }

  @Test
  fun `lazy view can't build a view with another name`() {
    val definition = ViewManagerDefinition.lazy("OtherView", FrameLayout::class.java) {
      buildFrameView()
    }

    val error = runCatching { definition.props }.exceptionOrNull()
    Truth.assertThat(error).isInstanceOf(IllegalStateException::class.java)
    Truth.assertThat(definition.isBuilt).isFalse()
  }
}
