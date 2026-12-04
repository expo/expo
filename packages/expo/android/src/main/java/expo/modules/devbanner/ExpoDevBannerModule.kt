// Copyright 2015-present 650 Industries. All rights reserved.

package expo.modules.devbanner

import android.graphics.Color
import com.facebook.react.bridge.UiThreadUtil
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

@Suppress("unused")
class ExpoDevBannerModule : Module() {
  private val banner = DevBanner()

  override fun definition() = ModuleDefinition {
    Name("ExpoDevBanner")

    AsyncFunction("show") { message: String, color: Color, backgroundColor: Color ->
      val activity = appContext.currentActivity ?: return@AsyncFunction
      banner.show(activity, message, color.toArgb(), backgroundColor.toArgb())
    }.runOnQueue(Queues.MAIN)

    AsyncFunction<Unit>("hide") {
      banner.hide()
    }.runOnQueue(Queues.MAIN)

    OnDestroy {
      UiThreadUtil.runOnUiThread { banner.dismissImmediately() }
    }
  }
}
