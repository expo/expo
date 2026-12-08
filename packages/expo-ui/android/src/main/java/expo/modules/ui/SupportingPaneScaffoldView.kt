@file:OptIn(ExperimentalMaterial3AdaptiveApi::class)

package expo.modules.ui

import androidx.compose.material3.adaptive.ExperimentalMaterial3AdaptiveApi
import androidx.compose.material3.adaptive.layout.AdaptStrategy
import androidx.compose.material3.adaptive.layout.AnimatedPane
import androidx.compose.material3.adaptive.layout.SupportingPaneScaffold
import androidx.compose.material3.adaptive.layout.SupportingPaneScaffoldDefaults
import androidx.compose.material3.adaptive.layout.SupportingPaneScaffoldRole
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldDestinationItem
import androidx.compose.material3.adaptive.layout.ThreePaneScaffoldRole
import androidx.compose.material3.adaptive.navigation.rememberSupportingPaneScaffoldNavigator
import androidx.compose.runtime.Composable
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.Enumerable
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

enum class SupportingPaneAdaptStrategyValue(val value: String) : Enumerable {
  REFLOW("reflow"),
  HIDE("hide");

  fun toComposeStrategy(): AdaptStrategy = when (this) {
    REFLOW -> AdaptStrategy.Reflow(SupportingPaneScaffoldRole.Main)
    HIDE -> AdaptStrategy.Hide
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
  val initialDestinationHistory: List<SupportingPaneScaffoldDestinationItem> = emptyList(),
  val supportingPaneAdaptStrategy: SupportingPaneAdaptStrategyValue = SupportingPaneAdaptStrategyValue.REFLOW,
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
    adaptStrategies = SupportingPaneScaffoldDefaults.adaptStrategies(
      supportingPaneAdaptStrategy = props.supportingPaneAdaptStrategy.toComposeStrategy()
    ),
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
  SupportingPaneScaffold(
    directive = navigator.scaffoldDirective,
    scaffoldState = navigator.scaffoldState,
    mainPane = { AnimatedPane { mainPaneSlot?.renderSlot() } },
    supportingPane = { AnimatedPane { supportingPaneSlot?.renderSlot() } },
    modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
  )
}
