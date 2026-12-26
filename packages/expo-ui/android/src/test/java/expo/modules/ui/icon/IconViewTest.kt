package expo.modules.ui.icon

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.unit.dp
import com.google.common.truth.Truth.assertThat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ComposableScope
import io.mockk.mockk
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], qualifiers = "mdpi")
class IconViewTest {
  @Test
  fun `an icon with a size takes its space before its source loads`() {
    assertThat(positionAfterUnloadedIcon(size = 48)).isEqualTo(48f)
  }

  private fun positionAfterUnloadedIcon(size: Int): Float? {
    val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
    val icon = IconView(activity, mockk<AppContext>(relaxed = true))
    icon.props.size.value = size
    var position: Float? = null
    activity.setContent {
      Row {
        with(ComposableScope()) { with(icon) { Content() } }
        Box(Modifier.size(10.dp).onGloballyPositioned { position = it.positionInParent().x })
      }
    }
    ShadowLooper.idleMainLooper()
    return position
  }
}
