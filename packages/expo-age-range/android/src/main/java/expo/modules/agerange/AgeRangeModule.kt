package expo.modules.agerange

import android.app.Activity
import android.content.pm.ApplicationInfo
import com.google.android.play.agesignals.AgeSignalsAccessRequest
import com.google.android.play.agesignals.AgeSignalsException
import com.google.android.play.agesignals.AgeSignalsManager
import com.google.android.play.agesignals.AgeSignalsManagerFactory
import com.google.android.play.agesignals.AgeSignalsRequest
import com.google.android.play.agesignals.model.AgeSignalsErrorCode
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.exception.toCodedException
import io.github.expo.modules.v2.ExpoModule
import io.github.expo.modules.v2.JS
import io.github.expo.modules.v2.Module
import io.github.expo.modules.v2.async.Promise
import io.github.expo.modules.v2.react.androidContext
import io.github.expo.modules.v2.react.currentActivity
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

@ExpoModule("ExpoAgeRange")
class AgeRangeModule : Module() {
  private val ageSignalsManager by lazy { AgeSignalsManagerFactory.create(androidContext.applicationContext) }

  private var fakeAgeSignals: FakeAgeSignals? = null

  /**
   * Whether the app is debuggable, which its `android:debuggable` manifest flag decides.
   */
  private val isDebuggable: Boolean
    get() = androidContext.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0

  /**
   * A [FakeAgeSignalsManager][com.google.android.play.agesignals.testing.FakeAgeSignalsManager] once
   * the app has set fake signals, and the real manager otherwise.
   */
  private val currentAgeSignalsManager: AgeSignalsManager
    get() = fakeAgeSignals?.manager ?: ageSignalsManager

  @JS
  suspend fun requestAgeRangeAsync(options: Map<String, Any?>): AgeRangeResult =
    suspendCancellableCoroutine { continuation ->
      requestAgeRange(currentAgeSignalsManager, continuation::resume, continuation::resumeWithException)
    }

  @JS
  fun isEligibleForAgeFeaturesAsync(): Promise<Boolean?> = Promise.resolve(null)

  @JS
  suspend fun requestAgeSignalsAccessAsync(): String? {
    val activity = currentActivity ?: throw Exceptions.MissingActivity()
    return suspendCancellableCoroutine { continuation ->
      requestAgeSignalsAccess(currentAgeSignalsManager, activity, continuation::resume, continuation::resumeWithException)
    }
  }

  @JS
  private fun setFakeAgeSignals(options: FakeAgeSignalsOptions?) {
    // Going back to the real signals stays allowed everywhere, so cleanup code can call this
    // without checking the build first.
    if (options != null && !isDebuggable) {
      throw FakeAgeSignalsNotDebuggableException()
    }
    fakeAgeSignals = options?.let(::FakeAgeSignals)
  }
}

internal fun processAgeSignalsError(exception: Exception): CodedException {
  if (exception is AgeSignalsException) {
    val errorCode = exception.status.statusCode
    return CodedException(errorCode.toString(), ageSignalsErrorMessage(errorCode), exception)
  } else {
    return exception.toCodedException()
  }
}

// Age Signals only gives "Age Signals Error: <code>" as the status message, so the causes and next
// steps here come from https://developer.android.com/google/play/age-signals/handle-errors.
private fun ageSignalsErrorMessage(errorCode: Int): String {
  val reason = when (errorCode) {
    AgeSignalsErrorCode.API_NOT_AVAILABLE ->
      "the Play Age Signals API is not available, likely because the Play Store app is out of date. Update the Play Store app, then retry."
    AgeSignalsErrorCode.PLAY_STORE_NOT_FOUND ->
      "the device has no Play Store app. Install or enable the Play Store app, then retry."
    AgeSignalsErrorCode.NETWORK_ERROR ->
      "no network is available. Check your connection, then retry."
    AgeSignalsErrorCode.PLAY_SERVICES_NOT_FOUND ->
      "Google Play services is not available or is too old. Install, update, or enable Google Play services, then retry."
    AgeSignalsErrorCode.CANNOT_BIND_TO_SERVICE ->
      "the app could not bind to the Play Store service, likely because the Play Store app is out of date or the device is low on memory. Update the Play Store app, then retry with exponential backoff."
    AgeSignalsErrorCode.PLAY_STORE_VERSION_OUTDATED ->
      "the Play Store app is out of date. Update the Play Store app, then retry."
    AgeSignalsErrorCode.PLAY_SERVICES_VERSION_OUTDATED ->
      "Google Play services is out of date. Update Google Play services, then retry."
    AgeSignalsErrorCode.CLIENT_TRANSIENT_ERROR ->
      "of a transient error on the device. Retry a limited number of times, then try again later."
    AgeSignalsErrorCode.APP_NOT_OWNED ->
      "Google Play did not install this app. Install the app from Google Play. To test without a Play install, call `setFakeAgeSignals` in a debuggable build."
    AgeSignalsErrorCode.SDK_VERSION_OUTDATED ->
      "Google Play no longer supports the Play Age Signals SDK version in this app. Release an app update with a newer version of expo-age-range, then install the update."
    AgeSignalsErrorCode.INTERNAL_ERROR ->
      "of an internal error in Google Play. Retry a limited number of times, then try again later. If it keeps failing, contact Google Play Developer support."
    else ->
      "of an error that expo-age-range does not recognize. See https://developer.android.com/google/play/age-signals/handle-errors for what this code means and what to do next."
  }
  return "Age Signals request failed (code $errorCode) because $reason"
}

internal fun requestAgeRange(
  ageSignalsManager: AgeSignalsManager,
  onSuccess: (AgeRangeResult) -> Unit,
  onError: (CodedException) -> Unit
) {
  ageSignalsManager
    .checkAgeSignals(AgeSignalsRequest.builder().build())
    .addOnCanceledListener { onError(AgeRangeTaskCancelledException()) }
    .addOnFailureListener { exception -> onError(processAgeSignalsError(exception)) }
    .addOnSuccessListener { ageSignalsResult -> onSuccess(AgeRangeResult(ageSignalsResult)) }
}

internal fun requestAgeSignalsAccess(
  ageSignalsManager: AgeSignalsManager,
  activity: Activity,
  onSuccess: (String?) -> Unit,
  onError: (CodedException) -> Unit
) {
  ageSignalsManager
    .requestAgeSignalsAccess(AgeSignalsAccessRequest.builder().setActivity(activity).build())
    .addOnCanceledListener { onError(AgeRangeTaskCancelledException()) }
    .addOnFailureListener { exception -> onError(processAgeSignalsError(exception)) }
    .addOnSuccessListener { accessResult ->
      onSuccess(AgeSignalsStatusValue.fromPlayValue(accessResult.ageSignalsStatus())?.value)
    }
}
