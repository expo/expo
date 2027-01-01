package expo.modules.storereview

import android.content.Context
import android.content.pm.PackageManager
import com.google.android.gms.common.GooglePlayServicesUtil
import com.google.android.play.core.review.ReviewManager
import com.google.android.play.core.review.ReviewManagerFactory
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.LazyModuleDefinition
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class StoreReviewModule : Module(), LazyModuleDefinition {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("ExpoStoreReview")

    AsyncFunction<Boolean>("isAvailableAsync") {
      return@AsyncFunction isPlayStoreInstalled()
    }

    AsyncFunction("requestReview") { promise: Promise ->
      requestReview(promise)
    }
  }

  private fun requestReview(promise: Promise) {
    val manager: ReviewManager = ReviewManagerFactory.create(context)
    val request = manager.requestReviewFlow()

    request.addOnCompleteListener { task ->
      if (task.isSuccessful) {
        val reviewInfo = task.result
        reviewInfo?.let {
          val activity = appContext.currentActivity
          if (activity == null) {
            promise.reject(Exceptions.MissingActivity())
            return@addOnCompleteListener
          }
          val flow = manager.launchReviewFlow(activity, it)
          flow.addOnCompleteListener { result ->
            if (result.isSuccessful) {
              promise.resolve(null)
            } else {
              promise.reject(RMTaskException())
            }
          }
        } ?: promise.reject(RMTaskException())
      } else {
        promise.reject(RMUnsuccessfulTaskException())
      }
    }
  }

  private fun isPlayStoreInstalled(): Boolean = try {
    context.packageManager
      .getPackageInfo(GooglePlayServicesUtil.GOOGLE_PLAY_STORE_PACKAGE, 0)
    true
  } catch (e: PackageManager.NameNotFoundException) {
    false
  }
}
