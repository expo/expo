import Foundation

/// Moves one minute per call, so every save gets a distinct, ordered date.
final class SteppingClock {
  private var current = Date(timeIntervalSinceReferenceDate: 0)

  func next() -> Date {
    current += 60
    return current
  }
}
