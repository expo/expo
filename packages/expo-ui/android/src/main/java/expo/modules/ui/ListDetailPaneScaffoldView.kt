@file:OptIn(ExperimentalMaterial3AdaptiveApi::class)

package expo.modules.ui

import androidx.compose.material3.adaptive.ExperimentalMaterial3AdaptiveApi
import androidx.compose.material3.adaptive.layout.AnimatedPane
import androidx.compose.material3.adaptive.layout.ListDetailPaneScaffold
import androidx.compose.material3.adaptive.layout.ListDetailPaneScaffoldRole
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldDestinationItem
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldRole
import androidx.compose.material3.adaptive.navigation.rememberListDetailPaneScaffoldNavigator
import androidx.compose.runtime.Composable
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.views.AsyncFunctionHandle
import expo.modules.kotlin.views.AsyncFunctionHandle2
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.FunctionalComposableScope
import expo.modules.kotlin.views.OptimizedComposeProps

enum class ListDetailPaneScaffoldRoleValue(val value: String) : ThreePaneScaffoldRoleValue {
  LIST("list"),
  DETAIL("detail");

  override fun toComposeRole(): ThreePaneScaffoldRole = when (this) {
    LIST -> ListDetailPaneScaffoldRole.List
    DETAIL -> ListDetailPaneScaffoldRole.Detail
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

  ThreePaneScaffoldNavigatorBridge(
    navigator = navigator,
    navigateTo = navigateTo,
    navigateBack = navigateBack,
    toScaffoldValueEvent = { value ->
      ListDetailPaneScaffoldValueChangeEvent(
        list = value[ListDetailPaneScaffoldRole.List].toJs(),
        detail = value[ListDetailPaneScaffoldRole.Detail].toJs()
      )
    },
    onScaffoldValueChange = onScaffoldValueChange,
    onCurrentDestinationChange = {
      val pane = if (it.pane == ListDetailPaneScaffoldRole.Detail) ListDetailPaneScaffoldRoleValue.DETAIL else ListDetailPaneScaffoldRoleValue.LIST
      onCurrentDestinationChange(ListDetailPaneScaffoldDestinationItem(pane, it.contentKey))
    }
  )

  val listPaneSlot = findChildSlotView(view, "listPane")
  val detailPaneSlot = findChildSlotView(view, "detailPane")
  ListDetailPaneScaffold(
    directive = navigator.scaffoldDirective,
    scaffoldState = navigator.scaffoldState,
    listPane = { AnimatedPane { listPaneSlot?.renderSlot() } },
    detailPane = { AnimatedPane { detailPaneSlot?.renderSlot() } },
    modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
  )
}
