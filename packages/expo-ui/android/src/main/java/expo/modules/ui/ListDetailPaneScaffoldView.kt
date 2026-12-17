@file:OptIn(ExperimentalMaterial3AdaptiveApi::class)

package expo.modules.ui

import androidx.compose.material3.adaptive.ExperimentalMaterial3AdaptiveApi
import androidx.compose.material3.adaptive.layout.AnimatedPane
import androidx.compose.material3.adaptive.layout.ListDetailPaneScaffold
import androidx.compose.material3.adaptive.layout.ListDetailPaneScaffoldRole
import androidx.compose.material3.adaptive.layout.PaneAdaptedValue
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldDestinationItem
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldRole
import androidx.compose.material3.adaptive.navigation.BackNavigationBehavior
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
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch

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

// The default adapt strategies only hide panes, so a pane is either expanded or hidden.
private fun PaneAdaptedValue.toJs(): String = if (this == PaneAdaptedValue.Expanded) {
  "expanded"
} else {
  "hidden"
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
  val initialDestinationHistory: List<ListDetailPaneScaffoldDestinationItem> = emptyList(),
  val modifiers: ModifierList = emptyList()
) : ComposeProps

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
      .map { ThreePaneScaffoldDestinationItem<String>(it.pane.toComposeRole(), it.contentKey) }
  )

  val scope = rememberCoroutineScope()

  navigateTo.handle { pane, contentKey ->
    scope.launch { navigator.navigateTo(pane.toComposeRole(), contentKey) }.join()
  }

  // TODO(DVT-318): Handle system Back. Like the react-native-screens stack, the scaffold leaves Back to JS for now,
  // and the app or the router calls `navigateBack()`.
  navigateBack.handle { behavior ->
    val composeBehavior = behavior?.toComposeBehavior() ?: BackNavigationBehavior.PopUntilScaffoldValueChange
    var popped = false
    scope.launch {
      // `navigateBack` clears the whole history when there is nowhere to go back to.
      popped = navigator.canNavigateBack(composeBehavior)
      if (popped) {
        navigator.navigateBack(composeBehavior)
      }
    }.join()
    popped
  }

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
    snapshotFlow { navigator.currentDestination }
      .drop(1)
      .collect { destination ->
        if (destination != null) {
          val pane = if (destination.pane == ListDetailPaneScaffoldRole.Detail) {
            ListDetailPaneScaffoldRoleValue.DETAIL
          } else {
            ListDetailPaneScaffoldRoleValue.LIST
          }
          onCurrentDestinationChange(ListDetailPaneScaffoldDestinationItem(pane, destination.contentKey))
        }
      }
  }

  val listPaneSlot = findChildSlotView(view, "listPane")
  val detailPaneSlot = findChildSlotView(view, "detailPane")
  ListDetailPaneScaffold(
    directive = navigator.scaffoldDirective,
    value = navigator.scaffoldValue,
    listPane = { AnimatedPane { listPaneSlot?.renderSlot() } },
    detailPane = { AnimatedPane { detailPaneSlot?.renderSlot() } },
    modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
  )
}
