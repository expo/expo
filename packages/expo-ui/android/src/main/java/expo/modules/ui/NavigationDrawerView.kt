package expo.modules.ui

import android.graphics.Color
import android.view.View
import androidx.activity.OnBackPressedCallback
import androidx.activity.findViewTreeOnBackPressedDispatcherOwner
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.DismissibleDrawerSheet
import androidx.compose.material3.DismissibleNavigationDrawer
import androidx.compose.material3.DrawerDefaults
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.NavigationDrawerItem
import androidx.compose.material3.NavigationDrawerItemColors
import androidx.compose.material3.NavigationDrawerItemDefaults
import androidx.compose.material3.PermanentDrawerSheet
import androidx.compose.material3.PermanentNavigationDrawer
import androidx.compose.material3.contentColorFor
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.graphics.Color as ComposeColor
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.dp
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.Enumerable
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.views.AsyncFunctionHandle
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.FunctionalComposableScope
import expo.modules.kotlin.views.OptimizedComposeProps
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.coroutines.cancellation.CancellationException

enum class NavigationDrawerType(val value: String) : Enumerable {
  MODAL("modal"),
  DISMISSIBLE("dismissible"),
  PERMANENT("permanent")
}

enum class DrawerValueValue(val value: String) : Enumerable {
  CLOSED("closed"),
  OPEN("open");

  fun toComposeValue(): DrawerValue = if (this == OPEN) DrawerValue.Open else DrawerValue.Closed
}

private fun DrawerValue.toDrawerValueValue() = if (this == DrawerValue.Open) DrawerValueValue.OPEN else DrawerValueValue.CLOSED

@OptimizedRecord
data class DrawerValueChangeEvent(
  @Field val value: DrawerValueValue = DrawerValueValue.CLOSED
) : Record

@OptimizedComposeProps
data class NavigationDrawerProps(
  val type: NavigationDrawerType = NavigationDrawerType.MODAL,
  val initialValue: DrawerValueValue = DrawerValueValue.CLOSED,
  val gesturesEnabled: Boolean = true,
  val scrimColor: Color? = null,
  val modifiers: ModifierList = emptyList()
) : ComposeProps

@OptimizedComposeProps
data class DrawerSheetProps(
  val type: NavigationDrawerType = NavigationDrawerType.MODAL,
  val drawerShape: ShapeRecord? = null,
  val drawerContainerColor: Color? = null,
  val drawerContentColor: Color? = null,
  val drawerTonalElevation: Float? = null,
  val windowInsets: PaddingValuesRecord? = null,
  val modifiers: ModifierList = emptyList()
) : ComposeProps

@OptimizedRecord
data class NavigationDrawerItemColorsRecord(
  @Field val selectedContainerColor: Color? = null,
  @Field val unselectedContainerColor: Color? = null,
  @Field val selectedIconColor: Color? = null,
  @Field val unselectedIconColor: Color? = null,
  @Field val selectedTextColor: Color? = null,
  @Field val unselectedTextColor: Color? = null,
  @Field val selectedBadgeColor: Color? = null,
  @Field val unselectedBadgeColor: Color? = null
) : Record

@OptimizedComposeProps
data class NavigationDrawerItemProps(
  val selected: Boolean = false,
  val shape: ShapeRecord? = null,
  val colors: NavigationDrawerItemColorsRecord = NavigationDrawerItemColorsRecord(),
  val modifiers: ModifierList = emptyList()
) : ComposeProps

@Composable
fun FunctionalComposableScope.NavigationDrawerContent(
  props: NavigationDrawerProps,
  open: AsyncFunctionHandle<Unit>,
  close: AsyncFunctionHandle<Unit>,
  onCurrentValueChange: (DrawerValueChangeEvent) -> Unit
) {
  val drawerState = rememberDrawerState(props.initialValue.toComposeValue())
  val scope = rememberCoroutineScope()

  open.handle {
    try {
      withContext(scope.coroutineContext) { drawerState.open() }
    } catch (_: CancellationException) {
      // A swipe, a newer call, or an unmount can cancel the animation.
    }
    // A canceled animation sends no change event, so JS gets the value here.
    drawerState.currentValue.toDrawerValueValue().value
  }

  close.handle {
    try {
      withContext(scope.coroutineContext) { drawerState.close() }
    } catch (_: CancellationException) {
      // A swipe, a newer call, or an unmount can cancel the animation.
    }
    drawerState.currentValue.toDrawerValueValue().value
  }

  // The drawer sheets that take a `DrawerState` handle Back themselves, but in Material 3
  // 1.5.0-beta01 with activity-compose 1.11 their handler cancels its own `close()`, and the drawer
  // stays open. This callback closes the drawer on a scope that Back does not cancel.
  val backCallback = remember {
    object : OnBackPressedCallback(false) {
      override fun handleOnBackPressed() {
        scope.launch { drawerState.close() }
      }
    }
  }
  val backEnabled = props.type != NavigationDrawerType.PERMANENT && drawerState.isOpen
  val currentBackEnabled by rememberUpdatedState(backEnabled)
  SideEffect { backCallback.isEnabled = backEnabled && view.isAttachedToWindow }
  // The composition outlives a screen that react-native-screens detaches, for example under a pushed
  // screen. A detached drawer must not take Back from the visible screen.
  DisposableEffect(view) {
    val listener = object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(v: View) {
        backCallback.isEnabled = currentBackEnabled
      }

      override fun onViewDetachedFromWindow(v: View) {
        backCallback.isEnabled = false
      }
    }
    view.addOnAttachStateChangeListener(listener)
    onDispose { view.removeOnAttachStateChangeListener(listener) }
  }
  val backDispatcherOwner = view.findViewTreeOnBackPressedDispatcherOwner()
  DisposableEffect(backDispatcherOwner) {
    // This dispatcher gets Back first only when predictive back is on. Otherwise `ReactActivity` sends
    // Back to JS first. `ReactActivity` re-adds its own callback each time the activity starts.
    // Following the activity lifecycle, not the lifecycle of the screen, re-adds this callback after
    // it, so it stays on top.
    // The dispatcher owner is the activity.
    backDispatcherOwner?.let { it.onBackPressedDispatcher.addCallback(it, backCallback) }
    onDispose { backCallback.remove() }
  }

  // Also fires on mount, so JS knows the first value.
  LaunchedEffect(drawerState) {
    snapshotFlow { drawerState.currentValue }.collect {
      onCurrentValueChange(DrawerValueChangeEvent(it.toDrawerValueValue()))
    }
  }

  val drawerContentSlot = findChildSlotView(view, "drawerContent")
  val contentSlot = findChildSlotView(view, "content")
  val drawerContent: @Composable () -> Unit = { drawerContentSlot?.renderSlot() }
  val content: @Composable () -> Unit = { contentSlot?.renderSlot() }
  val modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)

  when (props.type) {
    NavigationDrawerType.MODAL -> ModalNavigationDrawer(
      drawerContent = drawerContent,
      modifier = modifier,
      drawerState = drawerState,
      gesturesEnabled = props.gesturesEnabled,
      scrimColor = props.scrimColor.composeOrNull ?: DrawerDefaults.scrimColor,
      content = content
    )
    NavigationDrawerType.DISMISSIBLE -> DismissibleNavigationDrawer(
      drawerContent = drawerContent,
      modifier = modifier,
      drawerState = drawerState,
      gesturesEnabled = props.gesturesEnabled,
      content = content
    )
    NavigationDrawerType.PERMANENT -> PermanentNavigationDrawer(
      drawerContent = drawerContent,
      modifier = modifier,
      content = content
    )
  }
}

@Composable
fun FunctionalComposableScope.DrawerSheetContent(props: DrawerSheetProps) {
  val modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
  val shape = remember(props.drawerShape) { shapeFromShapeRecord(props.drawerShape) }
  val layoutDirection = LocalLayoutDirection.current
  val windowInsets = props.windowInsets?.toPaddingValues()?.let {
    WindowInsets(
      left = it.calculateLeftPadding(layoutDirection),
      top = it.calculateTopPadding(),
      right = it.calculateRightPadding(layoutDirection),
      bottom = it.calculateBottomPadding()
    )
  } ?: DrawerDefaults.windowInsets
  val children: @Composable ColumnScope.() -> Unit = {
    Children(UIComposableScope(columnScope = this))
  }

  // Defaults match the default parameters of each Compose drawer sheet.
  when (props.type) {
    NavigationDrawerType.MODAL -> {
      val containerColor = props.drawerContainerColor.composeOrNull ?: DrawerDefaults.modalContainerColor
      val contentColor = props.drawerContentColor.composeOrNull ?: contentColorFor(containerColor)
      val tonalElevation = props.drawerTonalElevation?.dp ?: DrawerDefaults.ModalDrawerElevation
      ModalDrawerSheet(modifier, shape ?: DrawerDefaults.shape, containerColor, contentColor, tonalElevation, windowInsets, children)
    }
    NavigationDrawerType.DISMISSIBLE -> {
      val containerColor = props.drawerContainerColor.composeOrNull ?: DrawerDefaults.standardContainerColor
      val contentColor = props.drawerContentColor.composeOrNull ?: contentColorFor(containerColor)
      val tonalElevation = props.drawerTonalElevation?.dp ?: DrawerDefaults.DismissibleDrawerElevation
      DismissibleDrawerSheet(modifier, shape ?: RectangleShape, containerColor, contentColor, tonalElevation, windowInsets, children)
    }
    NavigationDrawerType.PERMANENT -> {
      val containerColor = props.drawerContainerColor.composeOrNull ?: DrawerDefaults.standardContainerColor
      val contentColor = props.drawerContentColor.composeOrNull ?: contentColorFor(containerColor)
      val tonalElevation = props.drawerTonalElevation?.dp ?: DrawerDefaults.PermanentDrawerElevation
      PermanentDrawerSheet(modifier, shape ?: RectangleShape, containerColor, contentColor, tonalElevation, windowInsets, children)
    }
  }
}

@Composable
fun FunctionalComposableScope.NavigationDrawerItemContent(
  props: NavigationDrawerItemProps,
  onClick: () -> Unit
) {
  val labelSlot = findChildSlotView(view, "label")
  val iconSlot = findChildSlotView(view, "icon")
  val badgeSlot = findChildSlotView(view, "badge")
  val modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
  val shape = remember(props.shape) { shapeFromShapeRecord(props.shape) }

  NavigationDrawerItem(
    label = { labelSlot?.renderSlot() },
    selected = props.selected,
    onClick = onClick,
    modifier = modifier,
    icon = iconSlot?.let { slot -> { slot.renderSlot() } },
    badge = badgeSlot?.let { slot -> { slot.renderSlot() } },
    // The Compose default is the `CornerFull` shape token.
    shape = shape ?: CircleShape,
    colors = props.colors.withDefaults(NavigationDrawerItemDefaults.colors())
  )
}

// `NavigationDrawerItemDefaults.colors` does not treat `Color.Unspecified` as "use the default".
private fun NavigationDrawerItemColorsRecord.withDefaults(defaults: NavigationDrawerItemColors) =
  object : NavigationDrawerItemColors {
    @Composable
    override fun iconColor(selected: Boolean): State<ComposeColor> =
      pick(selected, selectedIconColor, unselectedIconColor) ?: defaults.iconColor(selected)

    @Composable
    override fun textColor(selected: Boolean): State<ComposeColor> =
      pick(selected, selectedTextColor, unselectedTextColor) ?: defaults.textColor(selected)

    @Composable
    override fun badgeColor(selected: Boolean): State<ComposeColor> =
      pick(selected, selectedBadgeColor, unselectedBadgeColor) ?: defaults.badgeColor(selected)

    @Composable
    override fun containerColor(selected: Boolean): State<ComposeColor> =
      pick(selected, selectedContainerColor, unselectedContainerColor) ?: defaults.containerColor(selected)

    @Composable
    private fun pick(selected: Boolean, selectedColor: Color?, unselectedColor: Color?): State<ComposeColor>? =
      (if (selected) selectedColor else unselectedColor).composeOrNull?.let { rememberUpdatedState(it) }
  }
