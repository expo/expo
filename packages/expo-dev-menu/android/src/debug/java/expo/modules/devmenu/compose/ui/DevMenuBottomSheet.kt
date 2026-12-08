package expo.modules.devmenu.compose.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import com.composables.core.SheetDetent.Companion.Hidden
import expo.modules.devmenu.compose.DevMenuAction
import expo.modules.devmenu.compose.DevMenuActionHandler
import expo.modules.devmenu.compose.DevMenuState

@Composable
fun DevMenuBottomSheet(
  state: DevMenuState,
  onAction: DevMenuActionHandler = {},
  isKeyCommandsEnabled: () -> Boolean = { true }
) {
  val appInfo = state.appInfo ?: return
  val isOpen = state.isOpen
  val shouldShowOnboarding = !state.isOnboardingFinished
  val bottomSheetState = rememberBottomSheetState()

  LaunchedEffect(isOpen) {
    if (isOpen) {
      bottomSheetState.targetDetent = Peek
    } else {
      if (bottomSheetState.currentDetent != Hidden) {
        bottomSheetState.animateTo(Hidden)
      }
    }
  }

  val wrappedOnAction: DevMenuActionHandler = remember {
    ActionHandler@{ action: DevMenuAction ->
      val shouldClose = action.shouldCloseMenu

      if (action == DevMenuAction.Close) {
        bottomSheetState.targetDetent = Hidden
        return@ActionHandler
      }

      onAction(action)
      if (shouldClose) {
        bottomSheetState.targetDetent = Hidden
      }
    }
  }

  BottomSheetScaffold(
    state = bottomSheetState,
    onMenuKeyPress = {
      if (isKeyCommandsEnabled()) {
        onAction(DevMenuAction.Toggle)
        true
      } else {
        false
      }
    },
    handleBackPress = state.openSubScreen != null,
    onBackPress = {
      onAction(DevMenuAction.CloseSubScreen)
    },
    onDismiss = {
      if (isOpen) {
        onAction(DevMenuAction.Close)
      }
    },
    header = {
      AppInfo(
        appName = appInfo.appName,
        runtimeVersion = appInfo.runtimeVersion,
        sdkVersion = appInfo.sdkVersion,
        onAction = wrappedOnAction
      )
    }
  ) {
    DevMenuScreen(
      appInfo = appInfo,
      devToolsSettings = state.devToolsSettings,
      customItems = state.customItems,
      availableAppKeys = state.availableAppKeys,
      currentAppKey = state.currentAppKey,
      openSubScreen = state.openSubScreen,
      shouldShowOnboarding = shouldShowOnboarding,
      showFab = state.showFab,
      hasGoHomeAction = state.hasGoHomeAction,
      onAction = wrappedOnAction
    )
  }
}
