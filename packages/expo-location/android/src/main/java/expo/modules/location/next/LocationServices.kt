package expo.modules.location.next

import android.location.LocationManager
import androidx.core.location.LocationManagerCompat

fun LocationManager.hasLocationServicesEnabled(): Boolean {
  return LocationManagerCompat.isLocationEnabled(this)
}
