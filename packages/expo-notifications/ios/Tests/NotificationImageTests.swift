import ExpoModulesCore
import Testing
import UIKit

@testable import ExpoNotifications

struct NotificationImageTests {
  @Test
  func `invalid trigger leaves no temporary image copy`() throws {
    let manager = FileManager.default
    let source = manager.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).png")
    let png = UIGraphicsImageRenderer(size: CGSize(width: 2, height: 2)).pngData { _ in }
    try png.write(to: source)
    defer { try? manager.removeItem(at: source) }

    let directory = manager.temporaryDirectory.appendingPathComponent("expo-notifications")
    let before = try? manager.contentsOfDirectory(atPath: directory.path)
    let context = AppContext()
    let scheduler = SchedulerModule(appContext: context)
    let content = NotificationContentRecord()
    content.image = source.absoluteString
    #expect(throws: (any Error).self) {
      try scheduler.buildNotificationRequest(
        identifier: "invalid-trigger",
        content: content,
        triggerInput: ["type": "timeInterval", "seconds": 1.0, "repeats": true]
      )
    }
    let after = try? manager.contentsOfDirectory(atPath: directory.path)
    #expect(Set(after ?? []) == Set(before ?? []))
  }
}
