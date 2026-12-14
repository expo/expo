package expo.modules.ui

import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.node.RootForTest
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.semantics.SemanticsProperties
import com.facebook.react.bridge.BridgeReactContext
import com.facebook.react.bridge.DynamicFromObject
import com.google.common.truth.Truth.assertThat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.services.Service
import expo.modules.kotlin.views.ComposableScope
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.lang.ref.WeakReference
import java.time.Duration

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [29])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SemanticsModifierTest {
  @Test
  fun `hideFromAccessibility hides only the decoration and keeps its text`() {
    val context = BridgeReactContext(RuntimeEnvironment.getApplication())
    val appContext = AppContext(
      object : ModulesProvider {
        override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap()
        override fun getServices(): List<Class<out Service>> = emptyList()
      },
      expo.modules.core.ModuleRegistry(emptyList(), emptyList()),
      WeakReference(context)
    )
    val scope = object : ComposableScope {}
    val hidden = mutableStateOf(true)
    Robolectric.buildActivity(ComponentActivity::class.java).setup().use { controller ->
      val view = ComposeView(controller.get())
      view.setContent {
        val decoration = mapOf(
          "\$type" to DynamicFromObject("semantics"),
          "hideFromAccessibility" to DynamicFromObject(hidden.value)
        )
        val distance = mapOf(
          "\$type" to DynamicFromObject("semantics"),
          "contentDescription" to DynamicFromObject("Two kilometers")
        )
        Column {
          BasicText("Forest trail")
          BasicText("◆ ◆ ◆", ModifierRegistry.applyModifiers(listOf(decoration), appContext, scope) { _, _ -> })
          BasicText("2 km", ModifierRegistry.applyModifiers(listOf(distance), appContext, scope) { _, _ -> })
        }
      }
      controller.get().setContentView(view)
      val looper = shadowOf(Looper.getMainLooper())
      looper.idle()

      val host = view.getChildAt(0)
      val root = (host as RootForTest).semanticsOwner.unmergedRootSemanticsNode
      val provider = requireNotNull(host.accessibilityNodeProvider)
      val nodes = root.children
      assertThat(nodes.map { provider.createAccessibilityNodeInfo(it.id)?.isVisibleToUser })
        .containsExactly(true, false, true).inOrder()
      assertThat(nodes[1].config[SemanticsProperties.Text].single().text).isEqualTo("◆ ◆ ◆")
      assertThat(nodes[2].config[SemanticsProperties.ContentDescription]).containsExactly("Two kilometers")

      hidden.value = false
      looper.idleFor(Duration.ofMillis(100))
      assertThat(root.children.map { provider.createAccessibilityNodeInfo(it.id)?.isVisibleToUser })
        .containsExactly(true, true, true).inOrder()
    }
  }
}
