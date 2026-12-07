@file:OptIn(ExperimentalMaterial3AdaptiveApi::class)

package expo.modules.ui

import androidx.compose.material3.adaptive.ExperimentalMaterial3AdaptiveApi
import androidx.compose.material3.adaptive.layout.PaneAdaptedValue
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldDestinationItem
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldRole
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldValue
import androidx.compose.material3.adaptive.navigation.BackNavigationBehavior
import androidx.compose.material3.adaptive.navigation.ThreePaneScaffoldNavigator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.snapshotFlow
import expo.modules.kotlin.types.Enumerable
import expo.modules.kotlin.views.AsyncFunctionHandle
import expo.modules.kotlin.views.AsyncFunctionHandle2
import expo.modules.kotlin.views.FunctionalComposableScope
import kotlinx.coroutines.launch

interface ThreePaneScaffoldRoleValue : Enumerable {
  fun toComposeRole(): ThreePaneScaffoldRole
}

enum class BackNavigationBehaviorValue(val value: String) : Enumerable {
  POP_LATEST("popLatest"),
  POP_UNTIL_SCAFFOLD_VALUE_CHANGE("popUntilScaffoldValueChange"),
  POP_UNTIL_CURRENT_DESTINATION_CHANGE("popUntilCurrentDestinationChange"),
  POP_UNTIL_CONTENT_CHANGE("popUntilContentChange");

  fun toComposeBehavior(): BackNavigationBehavior = when (this) {
    POP_LATEST -> BackNavigationBehavior.PopLatest
    POP_UNTIL_SCAFFOLD_VALUE_CHANGE -> BackNavigationBehavior.PopUntilScaffoldValueChange
    POP_UNTIL_CURRENT_DESTINATION_CHANGE -> BackNavigationBehavior.PopUntilCurrentDestinationChange
    POP_UNTIL_CONTENT_CHANGE -> BackNavigationBehavior.PopUntilContentChange
  }
}

// The default adapt strategies do not levitate panes.
internal fun PaneAdaptedValue.toJs(): String = when (this) {
  PaneAdaptedValue.Expanded -> "expanded"
  is PaneAdaptedValue.Reflowed -> "reflowed"
  else -> "hidden"
}

/**
 * Connects a three-pane scaffold navigator to the view's imperative functions and events.
 */
// TODO(DVT-318): Handle system Back. Like the react-native-screens stack, the scaffold leaves Back to JS for now,
// and the app or the router calls `navigateBack()`.
@Composable
inline fun <reified R : ThreePaneScaffoldRoleValue, V> FunctionalComposableScope.ThreePaneScaffoldNavigatorBridge(
  navigator: ThreePaneScaffoldNavigator<String>,
  navigateTo: AsyncFunctionHandle2<R, String?>,
  navigateBack: AsyncFunctionHandle<BackNavigationBehaviorValue?>,
  // Maps the value to the JS event inside the flow, so a change of a pane that JS does not see is not sent.
  noinline toScaffoldValueEvent: (ThreePaneScaffoldValue) -> V,
  noinline onScaffoldValueChange: (V) -> Unit,
  noinline onCurrentDestinationChange: (ThreePaneScaffoldDestinationItem<String>) -> Unit
) {
  val scope = rememberCoroutineScope()

  navigateTo.handle { pane, contentKey ->
    scope.launch { navigator.navigateTo(pane.toComposeRole(), contentKey) }.join()
  }

  navigateBack.handle { behavior ->
    val composeBehavior = behavior?.toComposeBehavior() ?: BackNavigationBehavior.PopUntilScaffoldValueChange
    var popped = false
    scope.launch {
      // `navigateBack` clears the whole history when there is nowhere to go back to.
      popped = navigator.canNavigateBack(composeBehavior)
      if (popped) navigator.navigateBack(composeBehavior)
    }.join()
    popped
  }

  // Both events also fire on mount, so JS knows the first layout.
  LaunchedEffect(navigator) {
    snapshotFlow { toScaffoldValueEvent(navigator.scaffoldValue) }.collect { onScaffoldValueChange(it) }
  }
  LaunchedEffect(navigator) {
    snapshotFlow { navigator.currentDestination }.collect { destination ->
      destination?.let(onCurrentDestinationChange)
    }
  }
}
