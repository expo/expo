import EventKit
import ExpoModulesCore

/// The event store that `CalendarModule` and `CalendarNextModule` share. It is created on first use, not when the
/// modules are created, because creating it and reading the access status take a few milliseconds at app launch.
internal final class SharedEventStore {
  static let shared = SharedEventStore()

  let eventStore: EKEventStore

  /// The access to events and reminders when the store was created or last reset. A store doesn't see the data that
  /// the user gave access to after that until it is reset.
  private let accessAtLastReset: Mutex<Access>

  private init() {
    // Read the access before the store is created. If the user grants access between these two calls, the store gets
    // an extra reset instead of a missing one.
    accessAtLastReset = Mutex(Access.current())
    eventStore = EKEventStore()
  }

  /// Resets the store if the access to the entity changed after the store was created or last reset, for example when
  /// the user granted access or changed write-only access to full access. A reset makes the objects that were fetched
  /// from the store invalid, so it happens only when the access changed.
  func resetIfAccessChanged(for entity: EKEntityType) {
    accessAtLastReset.withLock { access in
      // Full access is the most access there is, so the current status doesn't need to be read.
      if Self.isFullAccess(access[entity]) {
        return
      }
      // Read the access before the reset, for the same reason as in `init()`.
      let currentAccess = Access.current()
      if currentAccess[entity] == access[entity] {
        return
      }
      eventStore.reset()
      // The reset applies the access to both entities, so a later call for the other entity doesn't reset the store
      // again.
      access = currentAccess
    }
  }

  private static func isFullAccess(_ status: EKAuthorizationStatus) -> Bool {
    if #available(iOS 17.0, *) {
      return status == .fullAccess
    }
    return status == .authorized
  }

  /// The authorization status for events and for reminders.
  private struct Access {
    var event: EKAuthorizationStatus
    var reminder: EKAuthorizationStatus

    subscript(entity: EKEntityType) -> EKAuthorizationStatus {
      return entity == .reminder ? reminder : event
    }

    static func current() -> Access {
      return Access(
        event: EKEventStore.authorizationStatus(for: .event),
        reminder: EKEventStore.authorizationStatus(for: .reminder)
      )
    }
  }
}
