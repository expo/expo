package expo.modules.location.next.locationbutton

import androidx.core.locationbutton.LocationButton
import expo.modules.kotlin.types.Enumerable

enum class LocationButtonText(val value: String) : Enumerable {
  NONE("none"),
  PRECISE_LOCATION("Precise location"),
  USE_PRECISE_LOCATION("Use precise location"),
  SHARE_PRECISE_LOCATION("Share precise location"),
  NEAR_MY_PRECISE_LOCATION("Near my precise location"),
  NEAR_YOUR_PRECISE_LOCATION("Near your precise location")
}

internal fun LocationButtonText?.toTextType(): Int = when (this) {
  LocationButtonText.PRECISE_LOCATION -> LocationButton.TEXT_TYPE_PRECISE_LOCATION
  LocationButtonText.USE_PRECISE_LOCATION -> LocationButton.TEXT_TYPE_USE_PRECISE_LOCATION
  LocationButtonText.SHARE_PRECISE_LOCATION -> LocationButton.TEXT_TYPE_SHARE_PRECISE_LOCATION
  LocationButtonText.NEAR_MY_PRECISE_LOCATION -> LocationButton.TEXT_TYPE_NEAR_MY_PRECISE_LOCATION
  LocationButtonText.NEAR_YOUR_PRECISE_LOCATION -> LocationButton.TEXT_TYPE_NEAR_YOUR_PRECISE_LOCATION
  LocationButtonText.NONE, null -> LocationButton.TEXT_TYPE_NONE
}
