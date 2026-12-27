package expo.modules.location.next

import expo.modules.kotlin.exception.CodedException
import expo.modules.location.next.locationProviders.WatchPositionParameters
import kotlin.time.Duration

class PositionWatchHandle(override val session: PausableWatchSession<WatchPositionParameters, Position>) : WatchHandle(POSITION_CHANGED) {
  fun withProfile(profile: LocationProfile): PositionWatchHandle {
    session.stage { profile.watchParameters() }
    return this
  }

  fun withInterval(interval: Duration): PositionWatchHandle {
    if (interval < Duration.ZERO || interval == Duration.INFINITE) {
      throw InvalidWatchIntervalException(interval)
    }
    session.stage { it.copy(interval = interval) }
    return this
  }
}

class PositionWatchSubscriptionException : CodedException("Could not subscribe to location updates")
class InvalidWatchIntervalException(interval: Duration) :
  CodedException("Location update interval must be finite and non-negative, but received $interval. Pass a number of seconds greater than or equal to 0.")
