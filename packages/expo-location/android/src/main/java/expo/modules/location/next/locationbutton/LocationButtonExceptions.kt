package expo.modules.location.next.locationbutton

import expo.modules.kotlin.exception.CodedException

internal class LocationButtonSessionFailed(cause: Throwable) :
  CodedException(
    "The location button failed; the system location button session reported an error ($cause). " +
      "The button does not react until it is mounted again. " +
      "Check that the merged app manifest has the android.permission.USE_LOCATION_BUTTON permission, then mount the button again.",
    cause
  )

internal class LocationButtonPermissionReadFailed(cause: Throwable) :
  CodedException(
    "The location button failed; the read of the location permission after the tap threw an error ($cause). " +
      "Tap the button again. Report the error detail if it persists.",
    cause
  )
