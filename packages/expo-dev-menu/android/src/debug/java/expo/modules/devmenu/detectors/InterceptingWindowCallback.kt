package expo.modules.devmenu.detectors

import android.os.Build
import android.view.KeyEvent
import android.view.KeyboardShortcutGroup
import android.view.Menu
import android.view.MotionEvent
import android.view.Window
import androidx.annotation.RequiresApi

internal class InterceptingWindowCallback(
  internal val wrapped: Window.Callback,
  private var threeFingerLongPressDetector: ThreeFingerLongPressDetector?,
  private var keyEventDispatcher: ((KeyEvent) -> Boolean)?,
  private var shouldConsumeBackKey: (() -> Boolean)? = null,
  private var onBackKeyPress: (() -> Unit)? = null
) : Window.Callback by wrapped {
  fun updateDetector(newDetector: ThreeFingerLongPressDetector?) {
    threeFingerLongPressDetector?.cancelDetection()
    threeFingerLongPressDetector = newDetector
  }

  fun updateKeyEventDispatcher(newDispatcher: ((KeyEvent) -> Boolean)?) {
    keyEventDispatcher = newDispatcher
  }

  fun clearBackHandler() {
    shouldConsumeBackKey = null
    onBackKeyPress = null
  }

  override fun dispatchTouchEvent(event: MotionEvent?): Boolean {
    threeFingerLongPressDetector?.onTouchEvent(event)
    return wrapped.dispatchTouchEvent(event)
  }

  override fun dispatchKeyEvent(event: KeyEvent?): Boolean {
    event?.let { keyEvent ->
      if (keyEvent.keyCode == KeyEvent.KEYCODE_BACK && shouldConsumeBackKey?.invoke() == true) {
        if (keyEvent.action == KeyEvent.ACTION_UP) {
          onBackKeyPress?.invoke()
        }
        return true
      }
      if (keyEvent.keyCode == KeyEvent.KEYCODE_MENU &&
        keyEvent.action == KeyEvent.ACTION_UP &&
        keyEventDispatcher?.invoke(keyEvent) == true
      ) {
        return true
      }
    }
    return wrapped.dispatchKeyEvent(event)
  }

  @RequiresApi(Build.VERSION_CODES.O)
  override fun onPointerCaptureChanged(hasCapture: Boolean) {
    wrapped.onPointerCaptureChanged(hasCapture)
  }

  override fun onProvideKeyboardShortcuts(
    data: List<KeyboardShortcutGroup?>?,
    menu: Menu?,
    deviceId: Int
  ) {
    wrapped.onProvideKeyboardShortcuts(data, menu, deviceId)
  }
}
