@file:OptIn(ExperimentalMaterial3AdaptiveApi::class)

package expo.modules.ui

import androidx.compose.material3.adaptive.ExperimentalMaterial3AdaptiveApi
import androidx.compose.material3.adaptive.layout.AnimatedPane
import androidx.compose.material3.adaptive.layout.ListDetailPaneScaffold
import androidx.compose.material3.adaptive.layout.ListDetailPaneScaffoldRole
import androidx.compose.material3.adaptive.layout.PaneAdaptedValue
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldDestinationItem
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldPaneScope
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldRole
import androidx.compose.material3.adaptive.navigation.BackNavigationBehavior
import androidx.compose.material3.adaptive.navigation.NavigableListDetailPaneScaffold
import androidx.compose.material3.adaptive.navigation.rememberListDetailPaneScaffoldNavigator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.snapshotFlow
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.Enumerable
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.views.AsyncFunctionHandle
import expo.modules.kotlin.views.AsyncFunctionHandle2
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.FunctionalComposableScope
import expo.modules.kotlin.views.OptimizedComposeProps
import kotlinx.coroutines.withContext
import kotlin.coroutines.cancellation.CancellationException

enum class ListDetailPaneScaffoldRoleValue(val value: String) : Enumerable {
  LIST("list"),
  DETAIL("detail");

  fun toComposeRole(): ThreePaneScaffoldRole = when (this) {
    LIST -> ListDetailPaneScaffoldRole.List
    DETAIL -> ListDetailPaneScaffoldRole.Detail
  }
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

@OptimizedRecord
data class ListDetailPaneScaffoldDestinationItem(
  @Field val pane: ListDetailPaneScaffoldRoleValue = ListDetailPaneScaffoldRoleValue.LIST,
  @Field val contentKey: String? = null
) : Record

@OptimizedRecord
data class ListDetailPaneScaffoldValueChangeEvent(
  @Field val list: String = "expanded",
  @Field val detail: String = "hidden"
) : Record

@OptimizedComposeProps
data class ListDetailPaneScaffoldProps(
  val navigable: Boolean = false,
  val defaultBackBehavior: BackNavigationBehaviorValue = BackNavigationBehaviorValue.POP_UNTIL_SCAFFOLD_VALUE_CHANGE,
  val initialDestinationHistory: List<ListDetailPaneScaffoldDestinationItem> = emptyList(),
  val modifiers: ModifierList = emptyList()
) : ComposeProps

// The default adapt strategies only hide panes, so a pane is either expanded or hidden.
private fun PaneAdaptedValue.toJs(): String = if (this == PaneAdaptedValue.Expanded) "expanded" else "hidden"

@Composable
fun FunctionalComposableScope.ListDetailPaneScaffoldContent(
  props: ListDetailPaneScaffoldProps,
  navigateTo: AsyncFunctionHandle2<ListDetailPaneScaffoldRoleValue, String?>,
  navigateBack: AsyncFunctionHandle<BackNavigationBehaviorValue?>,
  onScaffoldValueChange: (ListDetailPaneScaffoldValueChangeEvent) -> Unit,
  onCurrentDestinationChange: (ListDetailPaneScaffoldDestinationItem) -> Unit
) {
  val navigator = rememberListDetailPaneScaffoldNavigator(
    initialDestinationHistory = props.initialDestinationHistory
      .ifEmpty { listOf(ListDetailPaneScaffoldDestinationItem()) }
      .map { ThreePaneScaffoldDestinationItem(it.pane.toComposeRole(), it.contentKey) }
  )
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
    snapshotFlow {
      val value = navigator.scaffoldValue
      ListDetailPaneScaffoldValueChangeEvent(
        list = value[ListDetailPaneScaffoldRole.List].toJs(),
        detail = value[ListDetailPaneScaffoldRole.Detail].toJs()
      )
    }.collect { onScaffoldValueChange(it) }
  }
  LaunchedEffect(navigator) {
    snapshotFlow {
      navigator.currentDestination?.let {
        val pane = if (it.pane == ListDetailPaneScaffoldRole.Detail) ListDetailPaneScaffoldRoleValue.DETAIL else ListDetailPaneScaffoldRoleValue.LIST
        ListDetailPaneScaffoldDestinationItem(pane, it.contentKey)
      }
    }.collect { destination -> destination?.let(onCurrentDestinationChange) }
  }

  val listPaneSlot = findChildSlotView(view, "listPane")
  val detailPaneSlot = findChildSlotView(view, "detailPane")
  val listPane: @Composable ThreePaneScaffoldPaneScope.() -> Unit = {
    AnimatedPane { listPaneSlot?.renderSlot() }
  }
  val detailPane: @Composable ThreePaneScaffoldPaneScope.() -> Unit = {
    AnimatedPane { detailPaneSlot?.renderSlot() }
  }
  val modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)

  if (props.navigable) {
    NavigableListDetailPaneScaffold(
      navigator = navigator,
      listPane = listPane,
      detailPane = detailPane,
      modifier = modifier,
      defaultBackBehavior = props.defaultBackBehavior.toComposeBehavior()
    )
  } else {
    ListDetailPaneScaffold(
      directive = navigator.scaffoldDirective,
      scaffoldState = navigator.scaffoldState,
      listPane = listPane,
      detailPane = detailPane,
      modifier = modifier
    )
  }
}
