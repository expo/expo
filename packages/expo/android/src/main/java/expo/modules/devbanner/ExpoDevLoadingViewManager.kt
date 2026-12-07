// Copyright 2015-present 650 Industries. All rights reserved.

package expo.modules.devbanner

import android.app.Activity
import android.graphics.Color
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.devsupport.interfaces.DevLoadingViewManager
import java.util.Locale

private val DEFAULT_BACKGROUND_COLOR = Color.rgb(64, 64, 64)

/**
 * Shows React Native's dev loading messages in the capsule that React Native 0.90 gives them. Its
 * behavior follows `DefaultDevLoadingViewImplementation` in React Native 0.90.
 */
internal class ExpoDevLoadingViewManager(
  private val getActivity: () -> Activity?
) : DevLoadingViewManager {
  private val banner = DevBanner()

  override fun showMessage(message: String) {
    showMessage(message, color = null, backgroundColor = null, dismissButton = false)
  }

  override fun showMessage(message: String, color: Double?, backgroundColor: Double?, dismissButton: Boolean?) {
    UiThreadUtil.runOnUiThread {
      val activity = getActivity() ?: return@runOnUiThread
      banner.show(
        activity,
        message,
        color?.toInt() ?: Color.WHITE,
        backgroundColor?.toInt() ?: DEFAULT_BACKGROUND_COLOR,
        dismissButton ?: false
      )
    }
  }

  override fun updateProgress(status: String?, done: Int?, total: Int?, percent: Int?) {
    UiThreadUtil.runOnUiThread {
      val percentage = when {
        percent != null -> String.format(Locale.getDefault(), " %d%%", percent)
        done != null && total != null && total > 0 ->
          String.format(Locale.getDefault(), " %.1f%%", done.toFloat() / total * 100)
        else -> ""
      }
      banner.updateMessage("${status ?: "Loading"}$percentage\u2026")
    }
  }

  override fun hide() {
    UiThreadUtil.runOnUiThread { banner.hide() }
  }
}
