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
import kotlinx.coroutines.withContext
import kotlin.coroutines.cancellation.CancellationException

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
    try {
      withContext(scope.coroutineContext) {
        navigator.navigateTo(pane.toComposeRole(), contentKey)
      }
    } catch (_: CancellationException) {
      // A newer navigation call can cancel this animation. The destination is already added.
    }
  }

  navigateBack.handle { behavior ->
    val composeBehavior = behavior?.toComposeBehavior() ?: BackNavigationBehavior.PopUntilScaffoldValueChange
    try {
      withContext(scope.coroutineContext) {
        // `navigateBack` clears the whole history when there is nowhere to go back to.
        navigator.canNavigateBack(composeBehavior) && navigator.navigateBack(composeBehavior)
      }
    } catch (_: CancellationException) {
      // A newer navigation call can cancel the animation, which starts after the history is popped.
      true
    }
  }

  // The navigator animates its state only when it navigates. React Native apps handle window size
  // changes without recreating the activity, so a fold or resize must also move the panes.
  // `seekBack` with fraction 0 animates the state to the current scaffold value.
  LaunchedEffect(navigator.scaffoldDirective) {
    if (navigator.scaffoldState.targetState != navigator.scaffoldValue) {
      navigator.seekBack(fraction = 0f)
    }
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
