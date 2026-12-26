package expo.modules.ui

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.OptimizedComposeProps

@OptimizedComposeProps
internal data class BackHandlerProps(
  val enabled: Boolean = true
) : ComposeProps

@Composable
internal fun BackHandlerContent(props: BackHandlerProps, onBack: () -> Unit) {
  BackHandler(enabled = props.enabled, onBack = onBack)
}
