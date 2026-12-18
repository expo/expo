import EventKit
import ExpoModulesCore
import Foundation

public class CalendarAccessGuard {
  private weak var appContext: AppContext?

  init(appContext: AppContext?) {
    self.appContext = appContext
  }

  public func ensureCalendarFullAccess() throws {
    try self.ensurePermissions(
      entity: .event,
      requester: CalendarNextPermissionsRequester.self,
      permissionName: "CALENDAR"
    )
  }

  public func ensureCalendarWriteOnlyOrFullAccess() throws {
    try self.ensurePermissions(
      entity: .event,
      requester: CalendarWriteOnlyNextPermissionsRequester.self,
      permissionName: "CALENDARWRITEONLY"
    )
  }

  public func ensureRemindersAccess() throws {
    try self.ensurePermissions(
      entity: .reminder,
      requester: RemindersNextPermissionRequester.self,
      permissionName: "REMINDERS"
    )
  }

  private func ensurePermissions(
    entity: EKEntityType,
    requester: EXPermissionsRequester.Type,
    permissionName: String
  ) throws {
    guard let permissionsManager = appContext?.permissions else {
      throw PermissionsManagerNotFoundException()
    }

    if !permissionsManager.hasGrantedPermission(usingRequesterClass: requester) {
      throw MissingPermissionsException(permissionName)
    }

    SharedEventStore.shared.resetIfAccessWasGranted(to: entity)
  }
}
