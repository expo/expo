import EventKit
import ExpoModulesCore

/// The event store that `CalendarModule` and `CalendarNextModule` share. It is created on first use, not when the
/// modules are created, because creating it and reading the access status take a few milliseconds at app launch.
internal final class SharedEventStore {
  static let shared = SharedEventStore()

  let eventStore: EKEventStore

  /// The entities that the store had full access to when it was created or last reset. A store that was created before
  /// the user granted access to an entity doesn't see the data of that entity until it is reset.
  private let entitiesWithAccess: Mutex<EKEntityMask>

  private init() {
    // Read the access before the store is created. If the user grants access between these two calls, the store gets
    // an extra reset instead of a missing one.
    entitiesWithAccess = Mutex(Self.entitiesWithFullAccess())
    eventStore = EKEventStore()
  }

  /// Resets the store if the user granted access to the entity after the store was created, so that the store sees
  /// the data of the entity. A reset makes the objects that were fetched from the store invalid, so it happens at most
  /// once for each entity.
  func resetIfAccessWasGranted(to entity: EKEntityType) {
    let mask: EKEntityMask = entity == .reminder ? .reminder : .event
    entitiesWithAccess.withLock { entities in
      if entities.contains(mask) {
        return
      }
      eventStore.reset()
      entities.insert(mask)
    }
  }

  private static func entitiesWithFullAccess() -> EKEntityMask {
    var entities: EKEntityMask = []
    if hasFullAccess(to: .event) {
      entities.insert(.event)
    }
    if hasFullAccess(to: .reminder) {
      entities.insert(.reminder)
    }
    return entities
  }

  private static func hasFullAccess(to entity: EKEntityType) -> Bool {
    if #available(iOS 17.0, *) {
      return EKEventStore.authorizationStatus(for: entity) == .fullAccess
    }
    return EKEventStore.authorizationStatus(for: entity) == .authorized
  }
}
