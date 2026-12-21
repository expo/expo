package expo.modules.location.next.locationbutton

import expo.modules.kotlin.exception.CodedException

internal class LocationButtonSessionFailed(cause: Throwable) :
  CodedException("The location button failed; the system location button session reported an error ($cause).", cause)

internal class LocationButtonPermissionRequestFailed(cause: Throwable) :
  CodedException(
    "The location button failed; the location permission request after the tap threw an error ($cause). " +
      "Tap the button again.",
    cause
  )
