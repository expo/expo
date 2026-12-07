@file:OptIn(ExperimentalMaterial3AdaptiveApi::class)

package expo.modules.ui

import androidx.compose.material3.adaptive.ExperimentalMaterial3AdaptiveApi
import androidx.compose.material3.adaptive.layout.AnimatedPane
import androidx.compose.material3.adaptive.layout.SupportingPaneScaffold
import androidx.compose.material3.adaptive.layout.SupportingPaneScaffoldRole
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldDestinationItem
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldPaneScope
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldRole
import androidx.compose.material3.adaptive.navigation.NavigableSupportingPaneScaffold
import androidx.compose.material3.adaptive.navigation.rememberSupportingPaneScaffoldNavigator
import androidx.compose.runtime.Composable
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.views.AsyncFunctionHandle
import expo.modules.kotlin.views.AsyncFunctionHandle2
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.FunctionalComposableScope
import expo.modules.kotlin.views.OptimizedComposeProps

enum class SupportingPaneScaffoldRoleValue(val value: String) : ThreePaneScaffoldRoleValue {
  MAIN("main"),
  SUPPORTING("supporting");

  override fun toComposeRole(): ThreePaneScaffoldRole = when (this) {
    MAIN -> SupportingPaneScaffoldRole.Main
    SUPPORTING -> SupportingPaneScaffoldRole.Supporting
  }
}

@OptimizedRecord
data class SupportingPaneScaffoldDestinationItem(
  @Field val pane: SupportingPaneScaffoldRoleValue = SupportingPaneScaffoldRoleValue.MAIN,
  @Field val contentKey: String? = null
) : Record

@OptimizedRecord
data class SupportingPaneScaffoldValueChangeEvent(
  @Field val main: String = "expanded",
  @Field val supporting: String = "hidden"
) : Record

@OptimizedComposeProps
data class SupportingPaneScaffoldProps(
  val navigable: Boolean = false,
  val defaultBackBehavior: BackNavigationBehaviorValue = BackNavigationBehaviorValue.POP_UNTIL_SCAFFOLD_VALUE_CHANGE,
  val initialDestinationHistory: List<SupportingPaneScaffoldDestinationItem> = emptyList(),
  val modifiers: ModifierList = emptyList()
) : ComposeProps

@Composable
fun FunctionalComposableScope.SupportingPaneScaffoldContent(
  props: SupportingPaneScaffoldProps,
  navigateTo: AsyncFunctionHandle2<SupportingPaneScaffoldRoleValue, String?>,
  navigateBack: AsyncFunctionHandle<BackNavigationBehaviorValue?>,
  onScaffoldValueChange: (SupportingPaneScaffoldValueChangeEvent) -> Unit,
  onCurrentDestinationChange: (SupportingPaneScaffoldDestinationItem) -> Unit
) {
  val navigator = rememberSupportingPaneScaffoldNavigator(
    initialDestinationHistory = props.initialDestinationHistory
      .ifEmpty { listOf(SupportingPaneScaffoldDestinationItem()) }
      .map { ThreePaneScaffoldDestinationItem<String>(it.pane.toComposeRole(), it.contentKey) }
  )

  ThreePaneScaffoldNavigatorBridge(
    navigator = navigator,
    navigateTo = navigateTo,
    navigateBack = navigateBack,
    toScaffoldValueEvent = { value ->
      SupportingPaneScaffoldValueChangeEvent(
        main = value[SupportingPaneScaffoldRole.Main].toJs(),
        supporting = value[SupportingPaneScaffoldRole.Supporting].toJs()
      )
    },
    onScaffoldValueChange = onScaffoldValueChange,
    onCurrentDestinationChange = {
      val pane = if (it.pane == SupportingPaneScaffoldRole.Supporting) SupportingPaneScaffoldRoleValue.SUPPORTING else SupportingPaneScaffoldRoleValue.MAIN
      onCurrentDestinationChange(SupportingPaneScaffoldDestinationItem(pane, it.contentKey))
    }
  )

  val mainPaneSlot = findChildSlotView(view, "mainPane")
  val supportingPaneSlot = findChildSlotView(view, "supportingPane")
  val mainPane: @Composable ThreePaneScaffoldPaneScope.() -> Unit = {
    AnimatedPane { mainPaneSlot?.renderSlot() }
  }
  val supportingPane: @Composable ThreePaneScaffoldPaneScope.() -> Unit = {
    AnimatedPane { supportingPaneSlot?.renderSlot() }
  }
  val modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)

  if (props.navigable) {
    NavigableSupportingPaneScaffold(
      navigator = navigator,
      mainPane = mainPane,
      supportingPane = supportingPane,
      modifier = modifier,
      defaultBackBehavior = props.defaultBackBehavior.toComposeBehavior()
    )
  } else {
    SupportingPaneScaffold(
      directive = navigator.scaffoldDirective,
      scaffoldState = navigator.scaffoldState,
      mainPane = mainPane,
      supportingPane = supportingPane,
      modifier = modifier
    )
  }
}
