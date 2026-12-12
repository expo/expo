package expo.modules.location.next.locationbutton

import androidx.core.locationbutton.LocationButton

private val LOCATION_BUTTON_TEXT_TYPES = mapOf(
  "Precise location" to LocationButton.TEXT_TYPE_PRECISE_LOCATION,
  "Use precise location" to LocationButton.TEXT_TYPE_USE_PRECISE_LOCATION,
  "Share precise location" to LocationButton.TEXT_TYPE_SHARE_PRECISE_LOCATION,
  "Near my precise location" to LocationButton.TEXT_TYPE_NEAR_MY_PRECISE_LOCATION,
  "Near your precise location" to LocationButton.TEXT_TYPE_NEAR_YOUR_PRECISE_LOCATION
)

internal fun locationButtonTextTypeOf(text: String?): Int {
  return text?.let { LOCATION_BUTTON_TEXT_TYPES[it] } ?: LocationButton.TEXT_TYPE_NONE
}
