package expo.modules.devmenu.compose

import android.view.KeyEvent
import com.facebook.react.ReactHost
import com.facebook.react.bridge.ReactContext
import com.facebook.react.devsupport.interfaces.DevSupportManager
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.modules.debug.interfaces.DeveloperSettings
import com.google.common.truth.Truth.assertThat
import expo.modules.devmenu.DevMenuDevSettings
import expo.modules.devmenu.DevMenuFragment
import expo.modules.devmenu.DevMenuKeyAction
import expo.modules.devmenu.DevMenuPreferences
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.lang.ref.WeakReference

@RunWith(RobolectricTestRunner::class)
internal class DevMenuViewModelTest {
  private fun createPreferences(): DevMenuPreferences = mockk(relaxed = true)

  @Test
  fun `DevMenuDevSettings returns defaults when devSupportManager is null`() {
    val reactHost = mockk<ReactHost>(relaxed = true) {
      every { devSupportManager } returns null
    }

    val settings = DevMenuDevSettings.getDevSettings(reactHost)

    assertThat(settings.isElementInspectorShown).isFalse()
    assertThat(settings.isHotLoadingEnabled).isTrue()
    assertThat(settings.isPerfMonitorShown).isFalse()
  }

  @Test
  fun `Toggle refreshes devToolsSettings on open and clears openSubScreen on close`() {
    var hotLoading = false
    val devSettings = mockk<DeveloperSettings>(relaxed = true) {
      every { isHotModuleReplacementEnabled } answers { hotLoading }
      every { isElementInspectorEnabled } returns false
      every { isFpsDebugEnabled } returns false
    }
    val devSupportManager = mockk<DevSupportManager>(relaxed = true) {
      every { this@mockk.devSettings } returns devSettings
    }
    val reactHost = mockk<ReactHost>(relaxed = true) {
      every { this@mockk.devSupportManager } returns devSupportManager
    }

    val viewModel = DevMenuViewModel(
      reactHostHolder = WeakReference(reactHost),
      menuPreferences = createPreferences()
    )

    assertThat(viewModel.state.devToolsSettings.isHotLoadingEnabled).isFalse()

    hotLoading = true
    viewModel.onAction(DevMenuAction.Toggle)
    assertThat(viewModel.state.isOpen).isTrue()
    assertThat(viewModel.state.devToolsSettings.isHotLoadingEnabled).isTrue()

    viewModel.onAction(DevMenuAction.OpenSubScreen(DevMenuState.SubScreen.Components))
    assertThat(viewModel.state.openSubScreen).isEqualTo(DevMenuState.SubScreen.Components)

    viewModel.onAction(DevMenuAction.Toggle)
    assertThat(viewModel.state.isOpen).isFalse()
    assertThat(viewModel.state.openSubScreen).isNull()
  }

  @Test
  fun `DevMenuFragment provides a public no-arg constructor for recreation`() {
    val constructor = DevMenuFragment::class.java.getConstructor()
    val fragment = constructor.newInstance()
    assertThat(fragment).isNotNull()
  }

  @Test
  fun `SwitchComponent emits componentSwitched event to JS`() {
    val emitter = mockk<DeviceEventManagerModule.RCTDeviceEventEmitter>(relaxed = true)
    val reactContext = mockk<ReactContext>(relaxed = true) {
      every { getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java) } returns emitter
    }
    val reactHost = mockk<ReactHost>(relaxed = true) {
      every { devSupportManager } returns null
      every { currentReactContext } returns reactContext
    }

    val viewModel = DevMenuViewModel(
      reactHostHolder = WeakReference(reactHost),
      menuPreferences = createPreferences(),
      switchToComponentAction = { true }
    )

    viewModel.onAction(DevMenuAction.SwitchComponent("Widget"))
    // Wait briefly for viewModelScope coroutine on Main/Unconfined
    org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle()

    assertThat(viewModel.state.currentAppKey).isEqualTo("Widget")
    verify { emitter.emit("componentSwitched", "Widget") }
  }

  @Test
  fun `resolveKeyCommand requires Ctrl or Meta for I and P and honors keyCommandsEnabled`() {
    // Bare I and P must not trigger
    assertThat(
      DevMenuFragment.resolveKeyCommand(
        keyCode = KeyEvent.KEYCODE_I,
        isCtrlOrMetaPressed = false,
        isShiftPressed = false,
        isAcceptingText = false,
        keyCommandsEnabled = true
      )
    ).isNull()
    assertThat(
      DevMenuFragment.resolveKeyCommand(
        keyCode = KeyEvent.KEYCODE_P,
        isCtrlOrMetaPressed = false,
        isShiftPressed = false,
        isAcceptingText = false,
        keyCommandsEnabled = true
      )
    ).isNull()

    // Ctrl/Meta + I / P trigger
    assertThat(
      DevMenuFragment.resolveKeyCommand(
        keyCode = KeyEvent.KEYCODE_I,
        isCtrlOrMetaPressed = true,
        isShiftPressed = false,
        isAcceptingText = false,
        keyCommandsEnabled = true
      )
    ).isEqualTo(DevMenuKeyAction.ToggleElementInspector)
    assertThat(
      DevMenuFragment.resolveKeyCommand(
        keyCode = KeyEvent.KEYCODE_P,
        isCtrlOrMetaPressed = true,
        isShiftPressed = false,
        isAcceptingText = false,
        keyCommandsEnabled = true
      )
    ).isEqualTo(DevMenuKeyAction.TogglePerformanceMonitor)

    // KEYCODE_MENU works even when accepting text, but honors keyCommandsEnabled = false
    assertThat(
      DevMenuFragment.resolveKeyCommand(
        keyCode = KeyEvent.KEYCODE_MENU,
        isCtrlOrMetaPressed = false,
        isShiftPressed = false,
        isAcceptingText = true,
        keyCommandsEnabled = true
      )
    ).isEqualTo(DevMenuKeyAction.ToggleMenu)
    assertThat(
      DevMenuFragment.resolveKeyCommand(
        keyCode = KeyEvent.KEYCODE_MENU,
        isCtrlOrMetaPressed = false,
        isShiftPressed = false,
        isAcceptingText = false,
        keyCommandsEnabled = false
      )
    ).isNull()
  }

  @Test
  fun `onReactContextCreated clears stale items on reload and ignores stale clearForReactContext`() {
    val oldContext = mockk<ReactContext>(relaxed = true)
    val newContext = mockk<ReactContext>(relaxed = true)
    val reactHost = mockk<ReactHost>(relaxed = true) {
      every { devSupportManager } returns null
      every { currentReactContext } returns newContext
    }

    val viewModel = DevMenuViewModel(
      reactHostHolder = WeakReference(reactHost),
      menuPreferences = createPreferences()
    )

    viewModel.onReactContextCreated(oldContext)
    viewModel.updateCustomItems(listOf(DevMenuState.CustomItem("Old", true) {}))
    viewModel.updateAvailableAppKeys(listOf("main", "Old"))

    viewModel.onReactContextCreated(newContext)
    assertThat(viewModel.state.customItems).isEmpty()
    assertThat(viewModel.state.availableAppKeys).isEmpty()

    viewModel.updateCustomItems(listOf(DevMenuState.CustomItem("New", true) {}))
    viewModel.clearForReactContext(oldContext)
    assertThat(viewModel.state.customItems.map { it.name }).containsExactly("New")
  }
}
