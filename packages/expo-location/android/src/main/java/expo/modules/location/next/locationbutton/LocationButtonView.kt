package expo.modules.location.next.locationbutton

import android.content.Context
import android.graphics.Color
import android.util.TypedValue
import androidx.core.locationbutton.LocationButton
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.types.ColorCompat
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import expo.modules.location.next.LocationPermissionResponse
import expo.modules.location.next.NoPermissionsModuleException
import expo.modules.location.next.getLocationPermissions
import expo.modules.location.next.requestForegroundPermissions
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

private const val FALLBACK_BACKGROUND_COLOR = 0xFF023C69.toInt()
private const val DEFAULT_TINT_COLOR = 0xFFA4A4A4.toInt()
private const val DEFAULT_CORNER_RADIUS = 8.0
private const val SYSTEM_MIN_PADDING = 4

class LocationButtonView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true

  private val onPermissionResult by EventDispatcher<LocationPermissionResponse>()
  private val onError by EventDispatcher<Map<String, Any>>()

  var textType = LocationButton.TEXT_TYPE_NONE
  var buttonBackgroundColor: Color? = null
  var tintColor: Color? = null
  var cornerRadius: Double? = null
  var stretchesWidth = false

  private var reportedWidth: Int? = 0
  private var permissionRequest: Job? = null
  private var reportedHeight = 0
  private val button = LocationButton(context)
  private val defaultBackgroundColor = themePrimaryColor()

  init {
    val horizontalPadding = (SYSTEM_MIN_PADDING * resources.displayMetrics.density).toInt()
    button.setPadding(horizontalPadding, 0, horizontalPadding, 0)
    button.parentActivity = appContext.currentActivity
    button.setOnPermissionResultListener {
      reportPermissions(shouldRequest = false)
    }
    button.setOnRequestPermissionsListener {
      reportPermissions(shouldRequest = true)
    }
    button.setOnErrorListener { throwable ->
      reportError(LocationButtonSessionFailed(throwable))
    }
    addView(button, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  fun applyProps() {
    val tint = tintColor?.let { ColorCompat.toArgb(it) } ?: DEFAULT_TINT_COLOR
    button.setTextType(textType)
    button.setBackgroundColor(buttonBackgroundColor?.let { ColorCompat.toArgb(it) } ?: defaultBackgroundColor)
    button.setTextColor(tint)
    button.setIconTint(tint)
    button.setCornerRadius(((cornerRadius ?: DEFAULT_CORNER_RADIUS) * resources.displayMetrics.density).toFloat())
    requestLayout()
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val unspecified = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
    button.measure(unspecified, unspecified)
    val ownHeight = button.measuredHeight
    val givenHeight = MeasureSpec.getSize(heightMeasureSpec)
    if (givenHeight > 0) {
      button.measure(unspecified, MeasureSpec.makeMeasureSpec(givenHeight, MeasureSpec.EXACTLY))
    }
    val ownWidth = if (stretchesWidth) {
      null
    } else {
      button.measuredWidth
    }
    if (ownWidth != reportedWidth || ownHeight != reportedHeight) {
      reportedWidth = ownWidth
      reportedHeight = ownHeight
      val density = resources.displayMetrics.density.toDouble()
      shadowNodeProxy.setViewSize(ownWidth?.div(density) ?: Double.NaN, ownHeight / density)
    }
    super.onMeasure(widthMeasureSpec, heightMeasureSpec)
  }

  private fun themePrimaryColor(): Int {
    val value = TypedValue()
    val isResolved = context.theme.resolveAttribute(android.R.attr.colorPrimary, value, true)
    if (isResolved && value.type in TypedValue.TYPE_FIRST_COLOR_INT..TypedValue.TYPE_LAST_COLOR_INT) {
      return value.data
    }
    return FALLBACK_BACKGROUND_COLOR
  }

  private fun reportPermissions(shouldRequest: Boolean) {
    if (shouldRequest && permissionRequest?.isActive == true) {
      return
    }
    permissionRequest = appContext.mainQueue.launch {
      try {
        val permissions = appContext.permissions ?: throw NoPermissionsModuleException()
        if (shouldRequest) {
          permissions.requestForegroundPermissions(null)
        }
        onPermissionResult(permissions.getLocationPermissions(false))
      } catch (e: CancellationException) {
        throw e
      } catch (e: Exception) {
        reportError(LocationButtonPermissionRequestFailed(e))
      }
    }
  }

  private fun reportError(error: CodedException) {
    onError(mapOf("code" to error.code, "message" to (error.message ?: error.toString())))
  }
}
