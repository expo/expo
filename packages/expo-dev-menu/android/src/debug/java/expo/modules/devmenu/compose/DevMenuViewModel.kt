package expo.modules.devmenu.compose

import androidx.compose.runtime.mutableStateOf
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.facebook.react.ReactHost
import com.facebook.react.bridge.ReactContext
import com.facebook.react.modules.core.DeviceEventManagerModule
import expo.modules.devmenu.DevMenuDevSettings
import expo.modules.devmenu.DevMenuPreferences
import expo.modules.devmenu.DevToolsSettings
import expo.modules.devmenu.SwitchToComponentAction
import expo.modules.devmenu.devtools.DevMenuDevToolsDelegate
import kotlinx.coroutines.launch
import java.lang.ref.WeakReference

class DevMenuViewModel(
  val reactHostHolder: WeakReference<ReactHost>,
  val menuPreferences: DevMenuPreferences,
  val goHomeAction: (() -> Unit)? = null,
  val reloadAction: (() -> Unit)? = null,
  private val switchToComponentAction: SwitchToComponentAction? = null
) : ViewModel() {
  private val reactHost
    get() = reactHostHolder.get()

  private val devToolsDelegate = DevMenuDevToolsDelegate { reactHost?.devSupportManager }
  private var activeReactContextHolder: WeakReference<ReactContext> = WeakReference(null)

  private val _state = mutableStateOf(
    DevMenuState(
      devToolsSettings = devSettings,
      showFab = menuPreferences.showFab,
      hasGoHomeAction = goHomeAction != null
    )
  )

  val state
    get() = _state.value

  private val listener = {
    _state.value = state.copy(
      showFab = menuPreferences.showFab
    )
  }

  val devSettings: DevToolsSettings
    get() {
      reactHost?.let {
        return DevMenuDevSettings.getDevSettings(it)
      }

      return DevToolsSettings()
    }

  init {
    menuPreferences.addOnChangeListener(listener)
  }

  override fun onCleared() {
    super.onCleared()
    menuPreferences.removeOnChangeListener(listener)
  }

  fun updateAppInfo(appInfo: DevMenuState.AppInfo) {
    val currentAppKey = _state.value.currentAppKey ?: appInfo.currentComponentName
    _state.value = _state.value.copy(
      appInfo = appInfo,
      isOnboardingFinished = menuPreferences.isOnboardingFinished,
      currentAppKey = currentAppKey
    )
  }

  fun updateCustomItems(items: List<DevMenuState.CustomItem>) {
    _state.value = _state.value.copy(customItems = items)
  }

  fun updateAvailableAppKeys(keys: List<String>) {
    _state.value = _state.value.copy(availableAppKeys = keys)
  }

  fun onReactContextCreated(context: ReactContext?) {
    val previousContext = activeReactContextHolder.get()
    activeReactContextHolder = WeakReference(context)
    if (previousContext != null && context != null && previousContext !== context) {
      _state.value = _state.value.copy(
        customItems = emptyList(),
        availableAppKeys = emptyList()
      )
    }
  }

  fun clearForReactContext(context: ReactContext?) {
    val activeContext = activeReactContextHolder.get() ?: reactHost?.currentReactContext
    if (activeContext != null && activeContext !== context) {
      return
    }
    activeReactContextHolder = WeakReference(null)
    _state.value = _state.value.copy(
      customItems = emptyList(),
      availableAppKeys = emptyList()
    )
  }

  fun setInPictureInPictureMode(isInPictureInPictureMode: Boolean) {
    if (state.isInPictureInPictureMode == isInPictureInPictureMode) {
      return
    }
    _state.value = _state.value.copy(isInPictureInPictureMode = isInPictureInPictureMode)
  }

  private fun closeMenu() {
    _state.value = _state.value.copy(isOpen = false, openSubScreen = null)
  }

  private fun openMenu() {
    _state.value = _state.value.copy(
      isOpen = true,
      devToolsSettings = devSettings,
      currentAppKey = _state.value.currentAppKey ?: _state.value.appInfo?.currentComponentName
    )
  }

  private fun toggleMenu() {
    if (state.isOpen) {
      closeMenu()
    } else {
      openMenu()
    }
  }

  private fun toggleFastRefresh() {
    devToolsDelegate.toggleFastRefresh()
    _state.value = _state.value.copy(devToolsSettings = devSettings)
  }

  private fun finishOnboarding() {
    menuPreferences.isOnboardingFinished = true
    _state.value = _state.value.copy(isOnboardingFinished = true)
  }

  private fun toggleFab() {
    menuPreferences.showFab = !menuPreferences.showFab
  }

  fun onAction(action: DevMenuAction) {
    when (action) {
      DevMenuAction.Open -> openMenu()
      DevMenuAction.Close -> closeMenu()
      DevMenuAction.Toggle -> toggleMenu()
      DevMenuAction.Reload -> devToolsDelegate.reload()
      DevMenuAction.GoHome -> goHomeAction?.invoke()
      DevMenuAction.TogglePerformanceMonitor -> devToolsDelegate.togglePerformanceMonitor()
      DevMenuAction.OpenJSDebugger -> devToolsDelegate.openJSInspector()
      DevMenuAction.OpenReactNativeDevMenu -> reactHost?.devSupportManager?.showDevOptionsDialog()
      DevMenuAction.ToggleElementInspector -> devToolsDelegate.toggleElementInspector()
      is DevMenuAction.ToggleFastRefresh -> toggleFastRefresh()
      is DevMenuAction.ToggleFab -> toggleFab()
      DevMenuAction.FinishOnboarding -> finishOnboarding()
      is DevMenuAction.TriggerCustomCallback -> action.item.fn.invoke()
      is DevMenuAction.SwitchComponent -> {
        val switch = switchToComponentAction
        if (switch != null) {
          viewModelScope.launch {
            if (switch(action.name)) {
              _state.value = _state.value.copy(currentAppKey = action.name)
              reactHost?.currentReactContext
                ?.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                ?.emit("componentSwitched", action.name)
            }
          }
        }
      }
      is DevMenuAction.OpenSubScreen -> _state.value = _state.value.copy(openSubScreen = action.screen)
      is DevMenuAction.CloseSubScreen -> _state.value = _state.value.copy(openSubScreen = null)
    }
  }

  class Factory(
    private val reactHostHolder: WeakReference<ReactHost>,
    private val menuPreferences: DevMenuPreferences,
    private val goHomeAction: (() -> Unit)?,
    private val reloadAction: (() -> Unit)?,
    private val switchToComponentAction: SwitchToComponentAction? = null
  ) : ViewModelProvider.Factory {
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
      @Suppress("UNCHECKED_CAST")
      return DevMenuViewModel(
        reactHostHolder,
        menuPreferences,
        goHomeAction,
        reloadAction,
        switchToComponentAction
      ) as T
    }
  }
}
