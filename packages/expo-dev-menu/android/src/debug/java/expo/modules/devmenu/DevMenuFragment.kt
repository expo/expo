package expo.modules.devmenu

import android.app.Activity
import android.app.Application
import android.content.Context
import android.hardware.SensorManager
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import androidx.compose.ui.platform.ComposeView
import androidx.fragment.app.Fragment
import androidx.fragment.app.FragmentActivity
import androidx.fragment.app.commit
import androidx.fragment.app.viewModels
import androidx.lifecycle.lifecycleScope
import com.facebook.react.ReactHost
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.UiThreadUtil
import expo.modules.devmenu.compose.DevMenuAction
import expo.modules.devmenu.compose.DevMenuState
import expo.modules.devmenu.compose.DevMenuViewModel
import expo.modules.devmenu.compose.newtheme.AppTheme
import expo.modules.devmenu.compose.ui.DevMenuBottomSheet
import expo.modules.devmenu.detectors.InterceptingWindowCallback
import expo.modules.devmenu.detectors.ShakeDetector
import expo.modules.devmenu.detectors.ThreeFingerLongPressDetector
import expo.modules.devmenu.fab.MovableFloatingActionButton
import expo.modules.devmenu.helpers.isAcceptingText
import expo.modules.devmenu.launch.DevMenuLaunchOverrides
import expo.modules.kotlin.weak
import java.lang.ref.WeakReference

typealias GoHomeAction = () -> Unit
typealias AppInfoProvider = (application: Application, reactHost: ReactHost) -> DevMenuState.AppInfo?
typealias SwitchToComponentAction = suspend (moduleName: String) -> Boolean

internal enum class DevMenuKeyAction {
  ToggleMenu,
  Reload,
  TogglePerformanceMonitor,
  ToggleElementInspector
}

class DevMenuFragment() : Fragment() {
  private var reactHostHolder: WeakReference<ReactHost> = WeakReference(null)
  private var preferences: DevMenuPreferences? = null
  private var goToHomeAction: GoHomeAction? = null
  private var reloadAction: (() -> Unit)? = null
  private var appInfoProvider: AppInfoProvider? = null
  private var switchToComponentAction: SwitchToComponentAction? = null
  private var isConfigured = false

  constructor(
    reactHostHolder: WeakReference<ReactHost>,
    preferences: DevMenuPreferences,
    goToHomeAction: GoHomeAction?,
    reloadAction: (() -> Unit)?,
    appInfoProvider: AppInfoProvider,
    switchToComponentAction: SwitchToComponentAction? = null
  ) : this() {
    configure(
      reactHostHolder,
      preferences,
      goToHomeAction,
      reloadAction,
      appInfoProvider,
      switchToComponentAction
    )
  }

  private fun configure(
    reactHostHolder: WeakReference<ReactHost>,
    preferences: DevMenuPreferences,
    goToHomeAction: GoHomeAction?,
    reloadAction: (() -> Unit)?,
    appInfoProvider: AppInfoProvider,
    switchToComponentAction: SwitchToComponentAction?
  ) {
    this.reactHostHolder = reactHostHolder
    this.preferences = preferences
    this.goToHomeAction = goToHomeAction
    this.reloadAction = reloadAction
    this.appInfoProvider = appInfoProvider
    this.switchToComponentAction = switchToComponentAction
    this.isConfigured = true
  }

  val viewModel by viewModels<DevMenuViewModel> {
    DevMenuViewModel.Factory(
      reactHostHolder,
      requireNotNull(preferences),
      goToHomeAction,
      reloadAction,
      switchToComponentAction
    )
  }
  private val shakeDetector = ShakeDetector(this::onShakeDetected)
  private var activeWindowCallback: InterceptingWindowCallback? = null
  private var pendingReactContextListener: ReactInstanceEventListener? = null
  private val motionPreferenceListener = { updateShakeDetectorState() }

  private val reactHost: ReactHost?
    get() = reactHostHolder.get()

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    if (!isConfigured) {
      // Recreated by FragmentManager after process death without a live ReactHost; host will attach a fresh one.
      parentFragmentManager.commit(true) {
        remove(this@DevMenuFragment)
      }
      return
    }

    val prefs = preferences ?: return
    val shouldShowAtLaunch = DevMenuLaunchOverrides.canLaunchDevMenuOnStart &&
      (prefs.showsAtLaunch || !prefs.isOnboardingFinished)
    if (shouldShowAtLaunch) {
      showMenuAtLaunch()
    }
  }

  override fun onDestroy() {
    pendingReactContextListener?.let { listener ->
      reactHost?.removeReactInstanceEventListener(listener)
      pendingReactContextListener = null
    }
    super.onDestroy()
  }

  private fun showMenuAtLaunch() {
    val reactHost = reactHostHolder.get() ?: return
    val prefs = preferences ?: return
    prefs.showsAtLaunch = false

    if (reactHost.currentReactContext != null) {
      viewModel.onAction(DevMenuAction.Open)
      return
    }

    val onReactContext = object : ReactInstanceEventListener {
      override fun onReactContextInitialized(context: ReactContext) {
        reactHost.removeReactInstanceEventListener(this)
        if (pendingReactContextListener === this) {
          pendingReactContextListener = null
        }
        val boundedContext = reactHost.currentReactContext
        if (DevMenuLaunchOverrides.canLaunchDevMenuOnStart && boundedContext != null && boundedContext == context) {
          UiThreadUtil.runOnUiThread {
            if (isAdded) {
              viewModel.onAction(DevMenuAction.Open)
            }
          }
        }
      }
    }

    pendingReactContextListener = onReactContext
    reactHost.addReactInstanceEventListener(onReactContext)
  }

  private fun updateShakeDetectorState() {
    if (!isConfigured || !isAdded) {
      return
    }
    val prefs = preferences ?: return
    if (prefs.motionGestureEnabled) {
      val sensorManager = context?.getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: return
      shakeDetector.start(sensorManager)
    } else {
      shakeDetector.stop()
    }
  }

  override fun onStart() {
    super.onStart()
    if (!isConfigured) {
      return
    }

    reactHost?.let { reactHost ->
      val appInfo = appInfoProvider?.invoke(
        requireContext().applicationContext as Application,
        reactHost
      ) ?: AppInfo.getAppInfo(
        requireContext().applicationContext as Application,
        reactHost
      )

      viewModel.updateAppInfo(appInfo)
    }

    preferences?.addOnChangeListener(motionPreferenceListener)
    updateShakeDetectorState()

    activity?.window?.let { window ->
      val fingerLongPressDetector = ThreeFingerLongPressDetector(
        scope = lifecycleScope,
        density = resources.displayMetrics.density,
        longPressListener = ::onThreeFingerLongPressDetected
      )
      val weakSelf = this.weak()
      val keyEventDispatcher = { event: KeyEvent ->
        weakSelf.get()?.onKeyUp(event.keyCode, event) ?: false
      }

      val currentCallback = window.callback
      if (currentCallback !is InterceptingWindowCallback) {
        val intercepting = InterceptingWindowCallback(
          currentCallback,
          fingerLongPressDetector,
          keyEventDispatcher
        )
        activeWindowCallback = intercepting
        window.callback = intercepting
      } else {
        activeWindowCallback = currentCallback
        currentCallback.updateDetector(fingerLongPressDetector)
        currentCallback.updateKeyEventDispatcher(keyEventDispatcher)
      }
    }
  }

  override fun onStop() {
    super.onStop()
    if (!isConfigured) {
      return
    }

    preferences?.removeOnChangeListener(motionPreferenceListener)
    shakeDetector.stop()

    activeWindowCallback?.let { callback ->
      callback.updateDetector(null)
      callback.updateKeyEventDispatcher(null)
      val window = activity?.window
      if (window != null && window.callback === callback) {
        window.callback = callback.wrapped
      }
      activeWindowCallback = null
    }
  }

  override fun onResume() {
    super.onResume()
    if (!isConfigured) {
      return
    }
    updatePictureInPictureState()
  }

  override fun onPause() {
    super.onPause()
    if (!isConfigured) {
      return
    }
    updatePictureInPictureState()
  }

  override fun onCreateView(
    inflater: LayoutInflater,
    container: ViewGroup?,
    savedInstanceState: Bundle?
  ): View? {
    if (!isConfigured) {
      return null
    }
    val context = requireContext()
    return LinearLayout(context).apply {
      z = Float.MAX_VALUE
      addView(
        ComposeView(context).apply {
          setContent {
            AppTheme {
              DevMenuBottomSheet(
                state = viewModel.state,
                onAction = viewModel::onAction,
                isKeyCommandsEnabled = { preferences?.keyCommandsEnabled == true }
              )
              MovableFloatingActionButton(
                state = viewModel.state,
                onPress = {
                  viewModel.onAction(DevMenuAction.Open)
                }
              )
            }
          }
        }
      )
    }
  }

  fun onKeyUp(keyCode: Int, event: KeyEvent): Boolean {
    if (!isConfigured) {
      return false
    }
    val activity = activity ?: return false
    val prefs = preferences ?: return false

    val action = resolveKeyCommand(
      keyCode = keyCode,
      isCtrlOrMetaPressed = event.isCtrlPressed || event.isMetaPressed,
      isShiftPressed = event.isShiftPressed,
      isAcceptingText = activity.isAcceptingText(),
      keyCommandsEnabled = prefs.keyCommandsEnabled
    ) ?: return false

    when (action) {
      DevMenuKeyAction.ToggleMenu -> {
        viewModel.onAction(DevMenuAction.Toggle)
        return true
      }
      DevMenuKeyAction.Reload -> viewModel.onAction(DevMenuAction.Reload)
      DevMenuKeyAction.TogglePerformanceMonitor -> viewModel.onAction(DevMenuAction.TogglePerformanceMonitor)
      DevMenuKeyAction.ToggleElementInspector -> viewModel.onAction(DevMenuAction.ToggleElementInspector)
    }

    viewModel.onAction(DevMenuAction.Close)
    return true
  }

  private fun onShakeDetected() {
    if (preferences?.motionGestureEnabled == true) {
      toggleDevMenu()
    }
  }

  private fun onThreeFingerLongPressDetected() {
    if (preferences?.touchGestureEnabled == true) {
      toggleDevMenu()
    }
  }

  private fun toggleDevMenu() {
    viewModel.onAction(DevMenuAction.Toggle)
  }

  private fun updatePictureInPictureState() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) {
      viewModel.setInPictureInPictureMode(false)
      return
    }

    val isInPiP = activity?.isInPictureInPictureMode ?: false
    viewModel.setInPictureInPictureMode(isInPiP)
  }

  companion object {
    internal const val TAG = "ExpoDevMenuFragment"

    internal fun resolveKeyCommand(
      keyCode: Int,
      isCtrlOrMetaPressed: Boolean,
      isShiftPressed: Boolean,
      isAcceptingText: Boolean,
      keyCommandsEnabled: Boolean
    ): DevMenuKeyAction? {
      if (!keyCommandsEnabled || isShiftPressed) {
        return null
      }

      if (keyCode == KeyEvent.KEYCODE_MENU) {
        return DevMenuKeyAction.ToggleMenu
      }

      if (isAcceptingText) {
        return null
      }

      return when (keyCode) {
        KeyEvent.KEYCODE_R -> DevMenuKeyAction.Reload
        KeyEvent.KEYCODE_P -> if (isCtrlOrMetaPressed) DevMenuKeyAction.TogglePerformanceMonitor else null
        KeyEvent.KEYCODE_I -> if (isCtrlOrMetaPressed) DevMenuKeyAction.ToggleElementInspector else null
        else -> null
      }
    }

    internal fun createFragmentHost(
      activity: Activity,
      reactHostHolder: WeakReference<ReactHost>,
      preferences: DevMenuPreferences,
      goToHomeAction: GoHomeAction?,
      reloadAction: (() -> Unit)?,
      appInfoProvider: AppInfoProvider,
      switchToComponentAction: SwitchToComponentAction? = null
    ): ViewGroup {
      val layout = object : FrameLayout(activity) {
        init {
          id = generateViewId()
        }
      }

      createAndCommit(
        activity,
        layout,
        reactHostHolder,
        preferences,
        goToHomeAction,
        reloadAction,
        appInfoProvider,
        switchToComponentAction
      )

      return layout
    }

    internal fun createAndCommit(
      activity: Activity,
      container: ViewGroup,
      reactHostHolder: WeakReference<ReactHost>,
      preferences: DevMenuPreferences,
      goToHomeAction: GoHomeAction?,
      reloadAction: (() -> Unit)?,
      appInfoProvider: AppInfoProvider,
      switchToComponentAction: SwitchToComponentAction? = null
    ) {
      val fragmentManager = (activity as FragmentActivity).supportFragmentManager

      val fragment = DevMenuFragment(
        reactHostHolder,
        preferences,
        goToHomeAction,
        reloadAction,
        appInfoProvider,
        switchToComponentAction
      )

      fragmentManager.commit(true) {
        setReorderingAllowed(true)
        fragmentManager.findFragmentByTag(TAG)?.let { existing ->
          remove(existing)
        }
        add(container, fragment, TAG)
      }
    }

    internal fun findIn(activity: Activity?): DevMenuFragment? {
      val activity = activity ?: return null
      return ((activity as FragmentActivity).supportFragmentManager.findFragmentByTag(TAG) as? DevMenuFragment)
        ?.takeIf { it.isConfigured }
    }
  }
}
