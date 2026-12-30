// Copyright 2026-present 650 Industries. All rights reserved.
package versioned.host.exp.exponent.modules.api.webview

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import com.reactnativecommunity.webview.RNCWebViewModule
import host.exp.exponent.kernel.ExperienceKey
import java.io.File
import java.io.UnsupportedEncodingException

@ReactModule(name = RNCWebViewModule.NAME)
class ScopedRNCWebViewModule(
  reactContext: ReactApplicationContext,
  private val experienceKey: ExperienceKey
) : RNCWebViewModule(reactContext) {
  override fun getCaptureStorageDir(): File? {
    return scopedExternalCaptureDir(reactApplicationContext.getExternalFilesDir(null), experienceKey)
  }

  internal fun createCapturedImageFileForTesting(): File = getCapturedFile(MimeType.IMAGE)

  internal fun createCapturedVideoFileForTesting(): File = getCapturedFile(MimeType.VIDEO)

  companion object {
    @Throws(UnsupportedEncodingException::class)
    fun scopedExternalCaptureDir(baseExternalFilesDir: File?, experienceKey: ExperienceKey): File? {
      return baseExternalFilesDir?.let { baseDir ->
        File(baseDir, "ExperienceData/${experienceKey.getUrlEncodedScopeKey()}").apply {
          mkdirs()
        }
      }
    }
  }
}
