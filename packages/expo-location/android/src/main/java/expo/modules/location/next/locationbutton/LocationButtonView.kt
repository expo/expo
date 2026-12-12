package expo.modules.location.next.locationbutton

import android.Manifest
import android.content.Context
import android.graphics.Color
import androidx.core.locationbutton.LocationButton
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.types.ColorCompat
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import expo.modules.location.next.NoPermissionsModuleException
import expo.modules.location.next.requestForegroundPermissions
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

private const val DEFAULT_BACKGROUND_COLOR = 0xFF023C69.toInt()
private const val DEFAULT_TINT_COLOR = 0xFFA4A4A4.toInt()
private const val DEFAULT_CORNER_RADIUS = 8.0

private fun detailOf(throwable: Throwable): String = throwable.message ?: throwable.javaClass.name

private fun sessionErrorMessage(throwable: Throwable): String =
  "The location button failed; the system location button session reported an error (${detailOf(throwable)}). " +
    "The button does not react until it is mounted again. " +
    "Check that the merged app manifest has the android.permission.USE_LOCATION_BUTTON permission, then mount the button again."

private fun permissionRequestErrorMessage(throwable: Throwable): String =
  "The location button failed; the precise location request after the tap threw an error (${detailOf(throwable)}). " +
    "Tap the button again. Report the error detail if it persists."

class LocationButtonView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true

  private val onPermissionResult by EventDispatcher<Map<String, Any>>()
  private val onError by EventDispatcher<Map<String, Any>>()

  var textType = LocationButton.TEXT_TYPE_NONE
  var buttonBackgroundColor: Color? = null
  var tintColor: Color? = null
  var cornerRadius: Double? = null

  private var permissionRequest: Job? = null
  private var usesIntrinsicWidth = false
  private var usesIntrinsicHeight = false
  private val button = LocationButton(context)

  init {
    button.parentActivity = appContext.currentActivity
    button.setOnPermissionResultListener { isGranted ->
      onPermissionResult(mapOf("granted" to isGranted))
    }
    button.setOnErrorListener { throwable ->
      onError(mapOf("message" to sessionErrorMessage(throwable)))
    }
    button.setOnRequestPermissionsListener {
      requestPreciseLocation()
    }
    addView(button, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  fun applyProps() {
    val tint = tintColor?.let { ColorCompat.toArgb(it) } ?: DEFAULT_TINT_COLOR
    button.setTextType(textType)
    button.setBackgroundColor(buttonBackgroundColor?.let { ColorCompat.toArgb(it) } ?: DEFAULT_BACKGROUND_COLOR)
    button.setTextColor(tint)
    button.setIconTint(tint)
    button.setCornerRadius(((cornerRadius ?: DEFAULT_CORNER_RADIUS) * resources.displayMetrics.density).toFloat())
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    if (MeasureSpec.getSize(widthMeasureSpec) == 0) {
      usesIntrinsicWidth = true
    }
    if (MeasureSpec.getSize(heightMeasureSpec) == 0) {
      usesIntrinsicHeight = true
    }
    if (usesIntrinsicWidth || usesIntrinsicHeight) {
      val unspecified = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
      button.measure(unspecified, unspecified)
      val density = resources.displayMetrics.density.toDouble()
      val width = if (usesIntrinsicWidth) {
        button.measuredWidth / density
      } else {
        Double.NaN
      }
      val height = if (usesIntrinsicHeight) {
        button.measuredHeight / density
      } else {
        Double.NaN
      }
      shadowNodeProxy.setViewSize(width, height)
    }
    super.onMeasure(widthMeasureSpec, heightMeasureSpec)
  }

  private fun requestPreciseLocation() {
    if (permissionRequest?.isActive == true) {
      return
    }
    permissionRequest = appContext.mainQueue.launch {
      try {
        val permissions = appContext.permissions ?: throw NoPermissionsModuleException()
        permissions.requestForegroundPermissions(null)
        onPermissionResult(mapOf("granted" to permissions.hasGrantedPermissions(Manifest.permission.ACCESS_FINE_LOCATION)))
      } catch (e: CancellationException) {
        throw e
      } catch (e: Exception) {
        onError(mapOf("message" to permissionRequestErrorMessage(e)))
      }
    }
  }
}
