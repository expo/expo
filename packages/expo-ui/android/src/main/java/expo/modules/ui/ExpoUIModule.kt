@file:OptIn(ExperimentalMaterial3ExpressiveApi::class)

package expo.modules.ui

import android.os.Handler
import android.os.Looper
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.NavigationDrawerItemDefaults
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.ToggleButtonDefaults
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.LayoutDirection
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.ui.colors.MaterialColorsOptions
import expo.modules.ui.colors.isDynamicColorSupported
import expo.modules.ui.colors.isSystemInDarkTheme
import expo.modules.ui.colors.seedColorScheme
import expo.modules.ui.colors.toTokenMap
import expo.modules.ui.button.ButtonContent
import expo.modules.ui.button.ButtonPressedEvent
import expo.modules.ui.button.ButtonProps
import expo.modules.ui.button.ElevatedButtonContent
import expo.modules.ui.button.FilledTonalButtonContent
import expo.modules.ui.button.OutlinedButtonContent
import expo.modules.ui.button.TextButtonContent
import expo.modules.ui.button.FloatingActionButtonContent
import expo.modules.ui.button.FloatingActionButtonProps
import expo.modules.ui.button.IconButtonContent
import expo.modules.ui.button.FilledIconButtonContent
import expo.modules.ui.button.FilledTonalIconButtonContent
import expo.modules.ui.button.OutlinedIconButtonContent
import expo.modules.ui.graphics.ImageLoader
import expo.modules.ui.icon.IconView
import expo.modules.ui.image.ImageView
import expo.modules.ui.menu.DropdownMenuContent
import expo.modules.ui.menu.DropdownMenuGroupContent
import expo.modules.ui.menu.DropdownMenuGroupProps
import expo.modules.ui.menu.DropdownMenuPopupContent
import expo.modules.ui.menu.DropdownMenuPopupProps
import expo.modules.ui.menu.DropdownMenuProps
import expo.modules.ui.menu.DropdownMenuItemContent
import expo.modules.ui.menu.DropdownMenuItemProps
import expo.modules.kotlin.jni.fabric.NativeStatePropsGetter
import expo.modules.kotlin.jni.worklets.Worklet
import expo.modules.ui.state.ObservableState
import expo.modules.ui.state.WorkletCallback
import expo.modules.ui.textfield.BasicTextFieldContent
import expo.modules.ui.textfield.BasicTextFieldProps
import expo.modules.ui.textfield.InnerTextFieldView
import expo.modules.ui.textfield.KeyboardActionEvent
import expo.modules.ui.textfield.PlaceholderView
import expo.modules.ui.textfield.TextFieldContent
import expo.modules.ui.textfield.TextFieldProps
import expo.modules.ui.textfield.TextFieldSelectionPayload
import expo.modules.ui.textfield.TextFieldValuePayload
import expo.modules.ui.menu.ExposedDropdownMenuBoxContent
import expo.modules.ui.menu.ExposedDropdownMenuBoxProps
import expo.modules.ui.menu.ExposedDropdownMenuContent
import expo.modules.ui.menu.ExposedDropdownMenuProps
import expo.modules.ui.menu.SelectableDropdownMenuItemContent
import expo.modules.ui.menu.SelectableDropdownMenuItemProps
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient

class ExpoUIModule : Module() {
  var okHttpClient: OkHttpClient? = null
    private set
  var imageLoader: ImageLoader? = null
    private set

  override fun definition() = ModuleDefinition {
    Name("ExpoUI")

    OnCreate {
      val context = requireNotNull(appContext.reactContext) {
        "ExpoUIModule requires an active React context"
      }
      okHttpClient = appContext.createOkHttpClientBuilder().build()
      imageLoader = ImageLoader(context, requireNotNull(okHttpClient))
    }

    OnDestroy {
      // `RNHostView` publishes its content origin into a process-global registry keyed by view tag.
      // Tags restart in the next app context, so an entry whose view was never torn down would be
      // read by an unrelated view after a reload.
      NativeStatePropsGetter().clearAllContentOrigins()
      // React Native destroys modules on a background thread, but `ZeroContentOrigins` is UI-thread only.
      Handler(Looper.getMainLooper()).post { ZeroContentOrigins.clear() }

      imageLoader?.close()
      imageLoader = null
      okHttpClient?.dispatcher?.executorService?.shutdown()
      okHttpClient?.connectionPool?.evictAll()
      okHttpClient?.cache?.close()
      okHttpClient = null
    }

    // MARK: - Observable State

    Class(WorkletCallback::class) {
      Constructor { worklet: Worklet ->
        val callback = WorkletCallback()
        callback.worklet = worklet
        callback
      }

      Function("setWorklet") { callback: WorkletCallback, worklet: Worklet ->
        // Dispatch on main thread as callback is read on the main thread
        appContext.mainQueue.launch {
          callback.worklet = worklet
        }
      }

      Property("__expo_ui_shared_object__") { _: WorkletCallback ->
        true
      }
    }

    Class(ObservableState::class) {
      Constructor { initial: Map<String, Any?> ->
        ObservableState(initial["value"])
      }

      Property("__expo_ui_shared_object__") { _: ObservableState ->
        true
      }

      Function("getValue") { state: ObservableState ->
        state.value
      }

      Function("setValue") { state: ObservableState, wrapper: Map<String, Any?> ->
        val newValue = wrapper["value"]
        val mainLooper = Looper.getMainLooper()
        // Update state on the UI thread
        if (mainLooper.isCurrentThread) {
          state.value = newValue
        } else {
          appContext.mainQueue.launch {
            state.value = newValue
          }
        }
      }

      Function("setOnChange") { state: ObservableState, callback: WorkletCallback? ->
        state.onChange = callback
      }
    }

    //region Views use expo-modules-core DSL for uncommon features

    View(HostView::class) {
      Events("onLayoutContent")

      OnViewDidUpdateProps { view ->
        view.onViewDidUpdateProps()
      }
    }

    Constant("SwitchDefaultIconSize") {
      return@Constant SwitchDefaults.IconSize.value
    }
    Constant("ToggleButtonIconSpacing") {
      return@Constant ToggleButtonDefaults.IconSpacing.value
    }
    Constant("ToggleButtonIconSize") {
      return@Constant ToggleButtonDefaults.IconSize.value
    }
    Constant("NavigationDrawerItemPadding") {
      val padding = NavigationDrawerItemDefaults.ItemPadding
      return@Constant mapOf(
        "start" to padding.calculateStartPadding(LayoutDirection.Ltr).value,
        "top" to padding.calculateTopPadding().value,
        "end" to padding.calculateEndPadding(LayoutDirection.Ltr).value,
        "bottom" to padding.calculateBottomPadding().value
      )
    }

    Constant("isDynamicColorAvailable") {
      return@Constant isDynamicColorSupported
    }

    Function("getMaterialColors") { options: MaterialColorsOptions? ->
      val context = appContext.currentActivity
        ?: appContext.reactContext
        ?: throw Exceptions.ReactContextLost()
      val resolvedScheme = options?.scheme
        ?: if (context.isSystemInDarkTheme()) {
          ExpoColorScheme.DARK
        } else {
          ExpoColorScheme.LIGHT
        }
      val isDark = resolvedScheme == ExpoColorScheme.DARK
      val seedArgb = options?.seedColor?.composeOrNull?.toArgb()
      val colorScheme = if (seedArgb != null) {
        seedColorScheme(seedArgb, isDark, options?.contrastLevel)
      } else {
        resolvedScheme.toColorScheme(context)
      }
      colorScheme.toTokenMap()
    }

    View(RNHostView::class) {
      // `RNHostView` moves its React child into a wrapper. Report that child, or Fabric does not
      // find it and skips `removeViewAt`.
      GroupView<RNHostView> {
        GetChildCount { view ->
          if (view.hostedChild != null) {
            1
          } else {
            0
          }
        }
        GetChildViewAt { view, _ -> view.hostedChild }
      }

      // Also consumed by `ExpoViewShadowNode` in C++, which marks the shadow node with the
      // `RootNodeKind` trait so `measure()` reports positions relative to this view. Kotlin reads
      // the same prop to decide whether this view dispatches its subtree's touches, so the
      // position in `measure()` and the dispatcher can never disagree.
      Prop("layoutRoot") { view: RNHostView, layoutRoot: Boolean ->
        view.setLayoutRoot(layoutRoot)
      }

      OnViewDestroys { view: RNHostView ->
        view.clearPublishedContentOrigin()
      }
    }

    View(SlotView::class) {
      Events("onSlotEvent")
    }
    View(InnerTextFieldView::class)
    View(PlaceholderView::class)
    View(IconView::class)
    View(ImageView::class) {
      Events("onLoad", "onError")
    }
    View(LazyColumnView::class)
    View(LazyRowView::class)
    View(LazyItemsView::class) {
      Events("onWindowChange")

      OnViewDestroys { view: LazyItemsView ->
        view.cancelPendingWindowChange()
      }
    }
    View(LazyItemsPoolView::class)
    View(LazyItemsSlotView::class)

    // Class-based views so TooltipBoxView can detect them by type via findChildOfType
    View(PlainTooltipView::class)
    View(RichTooltipView::class)
    // Class-based view so SnackbarHostView can read its styling via findChildOfType
    View(SnackbarView::class)

    //endregion Views use expo-modules-core DSL for uncommon features

    //region Expo UI views

    ExpoUIView<BackHandlerProps>("BackHandlerView") {
      val onBack by Event<Unit>()

      Content { props ->
        BackHandlerContent(props) { onBack(Unit) }
      }
    }

    ExpoUIView<ModalBottomSheetViewProps>("ModalBottomSheetView") {
      val hide by AsyncFunction()
      val expand by AsyncFunction()
      val partialExpand by AsyncFunction()
      val onDismissRequest by Event<Unit>()

      Content { props ->
        ModalBottomSheetContent(props, hide, expand, partialExpand) { onDismissRequest(Unit) }
      }
    }

    ExpoUIView<SingleChoiceSegmentedButtonRowProps>("SingleChoiceSegmentedButtonRowView") {
      Content { props ->
        SingleChoiceSegmentedButtonRowContent(props)
      }
    }

    ExpoUIView<MultiChoiceSegmentedButtonRowProps>("MultiChoiceSegmentedButtonRowView") {
      Content { props ->
        MultiChoiceSegmentedButtonRowContent(props)
      }
    }

    ExpoUIView<SegmentedButtonProps>("SegmentedButtonView") {
      val onButtonPressed by Event<Unit>()
      val onCheckedChange by Event<GenericEventPayload1<Boolean>>()

      Content { props ->
        SegmentedButtonContent(props, { onButtonPressed(Unit) }, { onCheckedChange(it) })
      }
    }

    ExpoUIView<SwitchProps>("SwitchView") {
      val onCheckedChange by Event<CheckedChangeEvent>()

      Content { props ->
        SwitchContent(props) { value -> onCheckedChange(CheckedChangeEvent(value)) }
      }
    }

    ExpoUIView<CheckboxProps>("CheckboxView") {
      val onCheckedChange by Event<CheckedChangeEvent>()

      Content { props ->
        CheckboxContent(props) { value -> onCheckedChange(CheckedChangeEvent(value)) }
      }
    }

    ExpoUIView<TriStateCheckboxProps>("TriStateCheckboxView") {
      val onNativeClick by Event<Unit>()

      Content { props ->
        TriStateCheckboxContent(props) { onNativeClick(Unit) }
      }
    }

    ExpoUIView<ButtonProps>("Button") {
      val onButtonPressed by Event<ButtonPressedEvent>()

      Content { props ->
        ButtonContent(props) { onButtonPressed(it) }
      }
    }

    ExpoUIView<ButtonProps>("FilledTonalButton") {
      val onButtonPressed by Event<ButtonPressedEvent>()

      Content { props ->
        FilledTonalButtonContent(props) { onButtonPressed(it) }
      }
    }

    ExpoUIView<ButtonProps>("OutlinedButton") {
      val onButtonPressed by Event<ButtonPressedEvent>()

      Content { props ->
        OutlinedButtonContent(props) { onButtonPressed(it) }
      }
    }

    ExpoUIView<ButtonProps>("ElevatedButton") {
      val onButtonPressed by Event<ButtonPressedEvent>()

      Content { props ->
        ElevatedButtonContent(props) { onButtonPressed(it) }
      }
    }

    ExpoUIView<ButtonProps>("TextButton") {
      val onButtonPressed by Event<ButtonPressedEvent>()

      Content { props ->
        TextButtonContent(props) { onButtonPressed(it) }
      }
    }

    ExpoUIView<ButtonProps>("IconButton") {
      val onButtonPressed by Event<ButtonPressedEvent>()

      Content { props ->
        IconButtonContent(props) { onButtonPressed(it) }
      }
    }

    ExpoUIView<ButtonProps>("FilledIconButton") {
      val onButtonPressed by Event<ButtonPressedEvent>()

      Content { props ->
        FilledIconButtonContent(props) { onButtonPressed(it) }
      }
    }

    ExpoUIView<ButtonProps>("FilledTonalIconButton") {
      val onButtonPressed by Event<ButtonPressedEvent>()

      Content { props ->
        FilledTonalIconButtonContent(props) { onButtonPressed(it) }
      }
    }

    ExpoUIView<ButtonProps>("OutlinedIconButton") {
      val onButtonPressed by Event<ButtonPressedEvent>()

      Content { props ->
        OutlinedIconButtonContent(props) { onButtonPressed(it) }
      }
    }

    ExpoUIView<SliderProps>("SliderView") {
      val onValueChange by Event<SliderValueChangedEvent>()
      val onValueChangeFinished by Event<Unit>()

      Content { props ->
        SliderContent(props, { onValueChange(it) }, { onValueChangeFinished(it) })
      }
    }

    ExpoUIView<RangeSliderProps>("RangeSliderView") {
      val onValueChange by Event<RangeSliderRange>()
      val onValueChangeFinished by Event<Unit>()

      Content { props ->
        RangeSliderContent(props, { onValueChange(it) }, { onValueChangeFinished(it) })
      }
    }

    ExpoUIView<VerticalSliderProps>("VerticalSliderView") {
      val onValueChange by Event<SliderValueChangedEvent>()
      val onValueChangeFinished by Event<Unit>()

      Content { props ->
        VerticalSliderContent(props, { onValueChange(it) }, { onValueChangeFinished(it) })
      }
    }

    ExpoUIView<ShapeProps>("ShapeView") {
      Content { props ->
        ShapeContent(props)
      }
    }

    ExpoUIView<DividerProps>("HorizontalDividerView") {
      Content { props ->
        HorizontalDividerContent(props)
      }
    }

    ExpoUIView<DividerProps>("VerticalDividerView") {
      Content { props ->
        VerticalDividerContent(props)
      }
    }

    ExpoUIView<DateTimePickerProps>("DateTimePickerView") {
      val onDateSelected by Event<DatePickerResult>()

      Content { props ->
        DateTimePickerContent(props) { onDateSelected(it) }
      }
    }

    ExpoUIView<DateRangePickerProps>("DateRangePickerView") {
      val onDateRangeSelected by Event<DateRangePickerResult>()

      Content { props ->
        DateRangePickerContent(props) { onDateRangeSelected(it) }
      }
    }

    ExpoUIView<DatePickerDialogProps>("DatePickerDialogView") {
      val onDateSelected by Event<DatePickerResult>()
      val onDismissRequest by Event<Unit>()

      Content { props ->
        ExpoDatePickerDialogContent(props, { onDateSelected(it) }, { onDismissRequest(Unit) })
      }
    }

    ExpoUIView<DateRangePickerDialogProps>("DateRangePickerDialogView") {
      val onDateRangeSelected by Event<DateRangePickerResult>()
      val onDismissRequest by Event<Unit>()

      Content { props ->
        ExpoDateRangePickerDialogContent(props, { onDateRangeSelected(it) }, { onDismissRequest(Unit) })
      }
    }

    ExpoUIView<TimePickerDialogProps>("TimePickerDialogView") {
      val onDateSelected by Event<DatePickerResult>()
      val onDismissRequest by Event<Unit>()

      Content { props ->
        ExpoTimePickerDialogContent(props, { onDateSelected(it) }, { onDismissRequest(Unit) })
      }
    }

    ExpoUIView<DropdownMenuProps>("DropdownMenuView") {
      val onDismissRequest by Event<Unit>()

      Content { props ->
        DropdownMenuContent(props) { onDismissRequest(Unit) }
      }
    }

    ExpoUIView<DropdownMenuPopupProps>("DropdownMenuPopupView") {
      val onDismissRequest by Event<Unit>()

      Content { props ->
        DropdownMenuPopupContent(props) { onDismissRequest(Unit) }
      }
    }

    ExpoUIView<DropdownMenuGroupProps>("DropdownMenuGroupView") {
      Content { props ->
        DropdownMenuGroupContent(props)
      }
    }

    ExpoUIView<DropdownMenuItemProps>("DropdownMenuItemView") {
      val onItemPressed by Event<Unit>()

      Content { props ->
        DropdownMenuItemContent(props) { onItemPressed(Unit) }
      }
    }

    ExpoUIView<SelectableDropdownMenuItemProps>("SelectableDropdownMenuItemView") {
      val onItemPressed by Event<Unit>()

      Content { props ->
        SelectableDropdownMenuItemContent(props) { onItemPressed(Unit) }
      }
    }

    ExpoUIView<LoadingIndicatorProps>("LoadingIndicatorView") {
      Content { props ->
        LoadingIndicatorContent(props)
      }
    }

    ExpoUIView<ContainedLoadingIndicatorProps>("ContainedLoadingIndicatorView") {
      Content { props ->
        ContainedLoadingIndicatorContent(props)
      }
    }

    ExpoUIView<LinearProgressIndicatorProps>("LinearProgressIndicatorView") {
      Content { props ->
        LinearProgressIndicatorContent(props)
      }
    }

    ExpoUIView<CircularProgressIndicatorProps>("CircularProgressIndicatorView") {
      Content { props ->
        CircularProgressIndicatorContent(props)
      }
    }

    ExpoUIView<LinearWavyProgressIndicatorProps>("LinearWavyProgressIndicatorView") {
      Content { props ->
        LinearWavyProgressIndicatorContent(props)
      }
    }

    ExpoUIView<CircularWavyProgressIndicatorProps>("CircularWavyProgressIndicatorView") {
      Content { props ->
        CircularWavyProgressIndicatorContent(props)
      }
    }

    ExpoUIView<CompositionLocalProviderProps>("CompositionLocalProviderView") {
      Content { props ->
        CompositionLocalProviderContent(props)
      }
    }

    ExpoUIView<LayoutProps>("BoxView") {
      Content { props ->
        BoxContent(props)
      }
    }

    ExpoUIView<LayoutProps>("RowView") {
      Content { props ->
        RowContent(props)
      }
    }

    ExpoUIView<LayoutProps>("FlowRowView") {
      Content { props ->
        FlowRowContent(props)
      }
    }

    ExpoUIView<LayoutProps>("ColumnView") {
      Content { props ->
        ColumnContent(props)
      }
    }

    ExpoUIView<TextProps>("TextView") {
      Content { props ->
        TextContent(props)
      }
    }

    ExpoUIView<SearchBarProps>("SearchBarView") {
      val onSearch by Event<GenericEventPayload1<String>>()

      Content { props ->
        SearchBarContent(props) { onSearch(it) }
      }
    }

    ExpoUIView<DockedSearchBarProps>("DockedSearchBarView") {
      val onQueryChange by Event<GenericEventPayload1<String>>()

      Content { props ->
        DockedSearchBarContent(props) { onQueryChange(it) }
      }
    }

    ExpoUIView<SplitButtonLayoutProps>("SplitButtonLayoutView") {
      Content { props ->
        SplitButtonLayoutContent(props)
      }
    }

    ExpoUIView<SplitButtonLeadingButtonProps>("SplitButtonLeadingButtonView") {
      val onButtonPressed by Event<Unit>()

      Content { props ->
        SplitButtonLeadingButtonContent(props) { onButtonPressed(Unit) }
      }
    }

    ExpoUIView<SplitButtonTrailingButtonProps>("SplitButtonTrailingButtonView") {
      val onCheckedChange by Event<SplitButtonCheckedChangeEvent>()

      Content { props ->
        SplitButtonTrailingButtonContent(props) { onCheckedChange(it) }
      }
    }

    ExpoUIView<TopAppBarProps>("TopAppBarView") {
      Content { props ->
        TopAppBarContent(props)
      }
    }

    ExpoUIView<HorizontalFloatingToolbarProps>("HorizontalFloatingToolbarView") {
      Content { props ->
        HorizontalFloatingToolbarContent(props)
      }
    }

    ExpoUIView<PullToRefreshBoxProps>("PullToRefreshBoxView") {
      val onRefresh by Event<Unit>()

      Content { props ->
        PullToRefreshBoxContent(props) { onRefresh(Unit) }
      }
    }

    ExpoUIView<HorizontalPagerProps>("HorizontalPagerView") {
      val animateScrollToPage by AsyncFunction<Int>()
      val scrollToPage by AsyncFunction<Int>()
      val onCurrentPageChange by Event<HorizontalPagerCurrentPageChangeEvent>()
      val onSettledPageChange by Event<HorizontalPagerSettledPageChangeEvent>()
      val onPageScroll by Event<HorizontalPagerPageScrollEvent>()
      val onScrollInProgressChange by Event<HorizontalPagerScrollInProgressChangeEvent>()
      val onDragInteraction by Event<HorizontalPagerDragInteractionEvent>()

      Content { props ->
        HorizontalPagerContent(
          props = props,
          animateScrollToPage = animateScrollToPage,
          scrollToPage = scrollToPage,
          onCurrentPageChange = { onCurrentPageChange(it) },
          onSettledPageChange = { onSettledPageChange(it) },
          onPageScroll = { onPageScroll(it) },
          onScrollInProgressChange = { onScrollInProgressChange(it) },
          onDragInteraction = { onDragInteraction(it) }
        )
      }
    }

    ExpoUIView<ListDetailPaneScaffoldProps>("ListDetailPaneScaffoldView") {
      val navigateTo by AsyncFunction<ListDetailPaneScaffoldRoleValue, String?>()
      val navigateBack by AsyncFunction<BackNavigationBehaviorValue?>()
      val onScaffoldValueChange by Event<ListDetailPaneScaffoldValueChangeEvent>()
      val onCurrentDestinationChange by Event<ListDetailPaneScaffoldDestinationItem>()

      Content { props ->
        ListDetailPaneScaffoldContent(
          props = props,
          navigateTo = navigateTo,
          navigateBack = navigateBack,
          onScaffoldValueChange = { onScaffoldValueChange(it) },
          onCurrentDestinationChange = { onCurrentDestinationChange(it) }
        )
      }
    }

    ExpoUIView<NavigationDrawerProps>("NavigationDrawerView") {
      val open by AsyncFunction()
      val close by AsyncFunction()
      val onCurrentValueChange by Event<DrawerValueChangeEvent>()

      Content { props ->
        NavigationDrawerContent(props, open, close) { onCurrentValueChange(it) }
      }
    }

    ExpoUIView<DrawerSheetProps>("DrawerSheetView") {
      Content { props ->
        DrawerSheetContent(props)
      }
    }

    ExpoUIView<NavigationDrawerItemProps>("NavigationDrawerItemView") {
      val onButtonPressed by Event<Unit>()

      Content { props ->
        NavigationDrawerItemContent(props) { onButtonPressed(Unit) }
      }
    }

    ExpoUIView<HorizontalCenteredHeroCarouselProps>("HorizontalCenteredHeroCarouselView") {
      Content { props ->
        HorizontalCenteredHeroCarouselContent(props)
      }
    }

    ExpoUIView<HorizontalMultiBrowseCarouselProps>("HorizontalMultiBrowseCarouselView") {
      Content { props ->
        HorizontalMultiBrowseCarouselContent(props)
      }
    }

    ExpoUIView<HorizontalUncontainedCarouselProps>("HorizontalUncontainedCarouselView") {
      Content { props ->
        HorizontalUncontainedCarouselContent(props)
      }
    }

    ExpoUIView<AlertDialogProps>("AlertDialogView") {
      val onDismissRequest by Event<Unit>()

      Content { props ->
        AlertDialogContent(props) { onDismissRequest(Unit) }
      }
    }

    ExpoUIView<AssistChipProps>("AssistChipView") {
      val onNativeClick by Event<ChipPressedEvent>()

      Content { props ->
        AssistChipContent(props) { onNativeClick(it) }
      }
    }

    ExpoUIView<InputChipProps>("InputChipView") {
      val onNativeClick by Event<ChipPressedEvent>()

      Content { props ->
        InputChipContent(props) { onNativeClick(it) }
      }
    }

    ExpoUIView<SuggestionChipProps>("SuggestionChipView") {
      val onNativeClick by Event<ChipPressedEvent>()

      Content { props ->
        SuggestionChipContent(props) { onNativeClick(it) }
      }
    }

    ExpoUIView<FilterChipProps>("FilterChipView") {
      val onNativeClick by Event<ChipPressedEvent>()

      Content { props ->
        FilterChipContent(props) { onNativeClick(it) }
      }
    }

    ExpoUIView<ToggleButtonProps>("ToggleButton") {
      val onCheckedChange by Event<ToggleButtonValueChangeEvent>()

      Content { props ->
        ToggleButtonContent(props) { onCheckedChange(it) }
      }
    }

    ExpoUIView<ToggleButtonProps>("IconToggleButton") {
      val onCheckedChange by Event<ToggleButtonValueChangeEvent>()

      Content { props ->
        IconToggleButtonContent(props) { onCheckedChange(it) }
      }
    }

    ExpoUIView<ToggleButtonProps>("FilledIconToggleButton") {
      val onCheckedChange by Event<ToggleButtonValueChangeEvent>()

      Content { props ->
        FilledIconToggleButtonContent(props) { onCheckedChange(it) }
      }
    }

    ExpoUIView<ToggleButtonProps>("OutlinedIconToggleButton") {
      val onCheckedChange by Event<ToggleButtonValueChangeEvent>()

      Content { props ->
        OutlinedIconToggleButtonContent(props) { onCheckedChange(it) }
      }
    }

    ExpoUIView<CardProps>("CardView") {
      Content { props ->
        CardContent(props)
      }
    }

    ExpoUIView<ElevatedCardProps>("ElevatedCardView") {
      Content { props ->
        ElevatedCardContent(props)
      }
    }

    ExpoUIView<OutlinedCardProps>("OutlinedCardView") {
      Content { props ->
        OutlinedCardContent(props)
      }
    }

    ExpoUIView<ListItemProps>("ListItemView") {
      Content { props ->
        ListItemContent(props)
      }
    }

    ExpoUIView<BadgeProps>("BadgeView") {
      Content { props ->
        BadgeContent(props)
      }
    }

    ExpoUIView<BadgedBoxProps>("BadgedBoxView") {
      Content { props ->
        BadgedBoxContent(props)
      }
    }

    ExpoUIView<NavigationBarProps>("NavigationBarView") {
      Content { props ->
        NavigationBarContent(props)
      }
    }

    ExpoUIView<NavigationBarItemProps>("NavigationBarItemView") {
      val onButtonPressed by Event<Unit>()

      Content { props ->
        NavigationBarItemContent(props) { onButtonPressed(Unit) }
      }
    }

    ExpoUIView<SpacerProps>("SpacerView") {
      Content { props ->
        SpacerContent(props)
      }
    }

    ExpoUIView<BasicAlertDialogProps>("BasicAlertDialogView") {
      val onDismissRequest by Event<Unit>()

      Content { props ->
        BasicAlertDialogContent(props) { onDismissRequest(Unit) }
      }
    }

    ExpoUIView<SurfaceProps>("SurfaceView") {
      val onSurfaceClick by Event<Unit>()
      val onCheckedChange by Event<GenericEventPayload1<Boolean>>()

      Content { props ->
        SurfaceContent(props, onClick = { onSurfaceClick(Unit) }, onCheckedChange = { onCheckedChange(GenericEventPayload1(it)) })
      }
    }

    ExpoUIView<AnimatedVisibilityProps>("AnimatedVisibilityView") {
      Content { props ->
        AnimatedVisibilityContent(props)
      }
    }

    ExpoUIView<SnackbarHostProps>("SnackbarHostView") {
      val showSnackbar by AsyncFunction<SnackbarShowOptions>()

      Content { props ->
        SnackbarHostContent(props, showSnackbar)
      }
    }

    ExpoUIView<TooltipBoxViewProps>("TooltipBoxView") {
      val show by AsyncFunction()
      val dismiss by AsyncFunction()

      Content { props ->
        TooltipBoxContent(props, show, dismiss)
      }
    }

    ExpoUIView<TextFieldProps>("TextFieldView") {
      val setText by AsyncFunction<String>()
      val setSelection by AsyncFunction<Int, Int>()
      val clear by AsyncFunction()
      val focus by AsyncFunction()
      val blur by AsyncFunction()
      val onValueChange by Event<TextFieldValuePayload>()
      val onFocusChanged by Event<GenericEventPayload1<Boolean>>()
      val onKeyboardAction by Event<KeyboardActionEvent>()
      val onSelectionChange by Event<TextFieldSelectionPayload>()

      Content { props ->
        TextFieldContent(
          props,
          setText,
          setSelection,
          clear,
          focus,
          blur,
          onValueChanged = { onValueChange(it) },
          onFocusChange = { onFocusChanged(it) },
          onKeyboardActionTriggered = { onKeyboardAction(it) },
          onSelectionChanged = { onSelectionChange(it) }
        )
      }
    }

    ExpoUIView<BasicTextFieldProps>("BasicTextFieldView") {
      val setText by AsyncFunction<String>()
      val setSelection by AsyncFunction<Int, Int>()
      val clear by AsyncFunction()
      val focus by AsyncFunction()
      val blur by AsyncFunction()
      val onValueChange by Event<TextFieldValuePayload>()
      val onFocusChanged by Event<GenericEventPayload1<Boolean>>()
      val onKeyboardAction by Event<KeyboardActionEvent>()
      val onSelectionChange by Event<TextFieldSelectionPayload>()

      Content { props ->
        BasicTextFieldContent(
          props,
          setText,
          setSelection,
          clear,
          focus,
          blur,
          onValueChanged = { onValueChange(it) },
          onFocusChange = { onFocusChanged(it) },
          onKeyboardActionTriggered = { onKeyboardAction(it) },
          onSelectionChanged = { onSelectionChange(it) }
        )
      }
    }

    ExpoUIView<RadioButtonProps>("RadioButtonView") {
      val onButtonPressed by Event<Unit>()

      Content { props ->
        val clickHandler = if (props.clickable) {
          { onButtonPressed(Unit) }
        } else {
          null
        }
        RadioButtonContent(props, clickHandler)
      }
    }

    ExpoUIView<FloatingActionButtonProps>("FloatingActionButtonView") {
      val onButtonPressed by Event<Unit>()

      Content { props ->
        FloatingActionButtonContent(props) { onButtonPressed(Unit) }
      }
    }

    // Experimental Compose state support to trigger synchronous state updates from UI worklet.
    ExpoUIView<SyncSwitchProps>("SyncSwitchView") {
      Content { props ->
        SyncSwitchContent(props)
      }
    }

    ExpoUIView<ExposedDropdownMenuBoxProps>("ExposedDropdownMenuBoxView") {
      val onExpandedChange by Event<GenericEventPayload1<Boolean>>()

      Content { props ->
        ExposedDropdownMenuBoxContent(props) { onExpandedChange(GenericEventPayload1(it)) }
      }
    }

    ExpoUIView<ExposedDropdownMenuProps>("ExposedDropdownMenuView") {
      val onDismissRequest by Event<Unit>()

      Content { props ->
        ExposedDropdownMenuContent(props) { onDismissRequest(Unit) }
      }
    }

    ExpoUIView<MaskViewProps>("MaskView") {
      Content { props ->
        MaskViewContent(props)
      }
    }

    //endregion Expo UI views
  }
}
