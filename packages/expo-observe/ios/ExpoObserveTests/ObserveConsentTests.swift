import Foundation
import Testing
import os

@testable import ExpoObserve

@Suite("ObserveConsent")
struct ObserveConsentTests {
  @Test
  func `absent ExpoObserve dictionary grants consent`() {
    #expect(ObserveConsent.isGranted(settings: nil))
  }

  @Test
  func `ExpoObserve dictionary without consent grants consent`() {
    #expect(ObserveConsent.isGranted(settings: [String: Any]()))
    #expect(ObserveConsent.isGranted(settings: ["other": "value"]))
  }

  @Test
  func `consent granted grants consent`() {
    #expect(ObserveConsent.isGranted(settings: ["consent": "granted"]))
  }

  @Test
  func `consent not-granted denies consent`() {
    #expect(!ObserveConsent.isGranted(settings: ["consent": "not-granted"]))
  }

  @Test
  func `unknown consent value denies consent`() {
    #expect(!ObserveConsent.isGranted(settings: ["consent": "pending"]))
    #expect(!ObserveConsent.isGranted(settings: ["consent": false]))
  }

  @Test
  func `ExpoObserve value that is not a dictionary denies consent`() {
    #expect(!ObserveConsent.isGranted(settings: "granted"))
    #expect(!ObserveConsent.isGranted(settings: ["granted"]))
  }
}

@Suite("ConsentGatedDefaults", .serialized)
struct ConsentGatedDefaultsTests {
  private let suiteName = "dev.expo.app-metrics.tests.consent-gated"

  init() {
    UserDefaults.standard.removePersistentDomain(forName: suiteName)
  }

  private struct Value: Codable, Equatable {
    var name: String
  }

  @Test
  func `saves nothing while consent is not granted and keeps the values in memory`() throws {
    let defaults = ConsentGatedDefaults(try #require(UserDefaults(suiteName: suiteName)), isGranted: { false })

    defaults.set("staging", forKey: "string")
    defaults.set(Int64(5), forKey: "integer")
    defaults.set(codable: Value(name: "value"), forKey: "codable")
    defaults.set("removed", forKey: "removed")
    defaults.set(nil, forKey: "removed")

    #expect(defaults.object(forKey: "string") as? String == "staging")
    #expect(defaults.object(forKey: "integer") as? Int64 == 5)
    #expect(defaults.codable(forKey: "codable", as: Value.self) == Value(name: "value"))
    #expect(defaults.object(forKey: "removed") == nil)
    #expect(UserDefaults.standard.persistentDomain(forName: suiteName)?.isEmpty ?? true)
  }

  @Test
  func `saves to the suite while consent is granted`() throws {
    let defaults = ConsentGatedDefaults(try #require(UserDefaults(suiteName: suiteName)), isGranted: { true })

    defaults.set("production", forKey: "string")

    #expect(defaults.object(forKey: "string") as? String == "production")
    #expect(UserDefaults.standard.persistentDomain(forName: suiteName)?["string"] as? String == "production")
  }

  @Test
  func `the first grant saves the values kept in memory`() throws {
    let granted = OSAllocatedUnfairLock(initialState: false)
    let defaults = ConsentGatedDefaults(
      try #require(UserDefaults(suiteName: suiteName)),
      isGranted: { granted.withLock { $0 } }
    )
    defaults.set("staging", forKey: "string")

    ConsentGatedDefaults.saveUnsavedValues()
    granted.withLock { $0 = true }

    #expect(UserDefaults.standard.persistentDomain(forName: suiteName)?["string"] as? String == "staging")
    granted.withLock { $0 = false }
    #expect(defaults.object(forKey: "string") == nil)
  }

  // Pauses the setter after its first gate read and runs `transition` on another thread in that
  // gap. Resumes the setter once the transition finished, or after 0.2 s when it waits for the lock.
  // Both run on new threads: while the parallel tests keep every Swift concurrency thread busy, a
  // `DispatchQueue.global()` block can start seconds late and miss the gap.
  private func runInSetterGap(
    granted: OSAllocatedUnfairLock<Bool>,
    set: @escaping @Sendable (ConsentGatedDefaults) -> Void,
    transition: @escaping @Sendable () -> Void
  ) throws {
    let pauseNextRead = OSAllocatedUnfairLock(initialState: true)
    let checked = DispatchSemaphore(value: 0)
    let resume = DispatchSemaphore(value: 0)
    let setterDone = DispatchSemaphore(value: 0)
    let transitionDone = DispatchSemaphore(value: 0)
    let defaults = ConsentGatedDefaults(try #require(UserDefaults(suiteName: suiteName))) {
      let isGranted = granted.withLock { $0 }
      if pauseNextRead.withLock({ pause in
        defer { pause = false }
        return pause
      }) {
        checked.signal()
        _ = resume.wait(timeout: .now() + 5)
      }
      return isGranted
    }
    Thread {
      set(defaults)
      setterDone.signal()
    }.start()
    #expect(checked.wait(timeout: .now() + 5) == .success)
    Thread {
      transition()
      transitionDone.signal()
    }.start()
    let transitionFinished = transitionDone.wait(timeout: .now() + 0.2) == .success
    resume.signal()
    #expect(setterDone.wait(timeout: .now() + 5) == .success)
    if !transitionFinished {
      #expect(transitionDone.wait(timeout: .now() + 5) == .success)
    }
  }

  @Test
  func `a setter that reads the gate before the first grant still saves its value`() throws {
    let granted = OSAllocatedUnfairLock(initialState: false)

    try runInSetterGap(
      granted: granted,
      set: { $0.set("set-during-grant", forKey: "racing") },
      transition: {
        ConsentGatedDefaults.transitionLock.withLock {
          ConsentGatedDefaults.saveUnsavedValues()
          granted.withLock { $0 = true }
        }
      }
    )

    #expect(UserDefaults.standard.persistentDomain(forName: suiteName)?["racing"] as? String == "set-during-grant")
  }

  @Test
  func `a setter that reads the gate before a revoke saves nothing`() throws {
    let granted = OSAllocatedUnfairLock(initialState: true)
    let suiteName = suiteName

    // The steps of a revoke: close the gate under the lock, then delete the settings.
    try runInSetterGap(
      granted: granted,
      set: { $0.set("set-during-revoke", forKey: "racing") },
      transition: {
        ConsentGatedDefaults.transitionLock.withLock {
          granted.withLock { $0 = false }
        }
        UserDefaults.standard.removePersistentDomain(forName: suiteName)
      }
    )

    #expect(UserDefaults.standard.persistentDomain(forName: suiteName)?["racing"] == nil)
  }
}

@Suite("ObserveConsent value in UserDefaults", .serialized)
struct ObserveConsentUserDefaultsTests {
  private let suiteName = "dev.expo.app-metrics.tests.observe-consent"

  init() {
    UserDefaults.standard.removePersistentDomain(forName: suiteName)
  }

  @Test
  func `no saved value falls back to the app config`() throws {
    let defaults = try #require(UserDefaults(suiteName: suiteName))

    let denied = ObserveConsent.Store(defaults: defaults, settings: ["consent": "not-granted"]) {}
    let implicitGrant = ObserveConsent.Store(defaults: defaults, settings: nil) {}
    #expect(denied.state == .notGranted)
    #expect(implicitGrant.state == .granted)
  }

  @Test
  func `the saved value overrides the app config`() throws {
    let defaults = try #require(UserDefaults(suiteName: suiteName))

    defaults.set("not-granted", forKey: ObserveConsent.savedValueKey)
    let denied = ObserveConsent.Store(defaults: defaults, settings: ["consent": "granted"]) {}
    #expect(denied.state == .notGranted)

    defaults.set("granted", forKey: ObserveConsent.savedValueKey)
    let granted = ObserveConsent.Store(defaults: defaults, settings: ["consent": "not-granted"]) {}
    #expect(granted.state == .granted)
  }

  @Test
  func `a saved revoke survives the deletion of the settings`() {
    let defaults = UserDefaults.standard
    let previous = defaults.object(forKey: ObserveConsent.savedValueKey)
    defer { defaults.set(previous, forKey: ObserveConsent.savedValueKey) }

    // Other tests use the process gate while this test changes the saved choice.
    _ = ObserveConsent.state
    defaults.set("not-granted", forKey: ObserveConsent.savedValueKey)

    AppMetricsUserDefaults.deleteStoredSettings()

    #expect(defaults.string(forKey: ObserveConsent.savedValueKey) == "not-granted")
  }
}

@AppMetricsActor
@Suite("ObserveConsent updates")
struct ObserveConsentUpdateTests {
  private let suiteName = "dev.expo.app-metrics.tests.consent-update.\(UUID().uuidString)"

  @Test
  func `the first grant saves the choice and buffered settings only once`() throws {
    let defaults = try #require(UserDefaults(suiteName: suiteName))
    defer { defaults.removePersistentDomain(forName: suiteName) }
    let saves = OSAllocatedUnfairLock(initialState: 0)
    let consent = ObserveConsent.Store(defaults: defaults, settings: ["consent": "not-granted"]) {
      saves.withLock { $0 += 1 }
    }

    #expect(consent.update(granted: true))
    #expect(consent.state == .granted)
    #expect(defaults.string(forKey: ObserveConsent.savedValueKey) == "granted")
    #expect(!consent.update(granted: true))
    #expect(saves.withLock { $0 } == 1)
  }

  @Test
  func `a revoke closes the gate and a later grant only saves the choice`() throws {
    let defaults = try #require(UserDefaults(suiteName: suiteName))
    defer { defaults.removePersistentDomain(forName: suiteName) }
    let consent = ObserveConsent.Store(defaults: defaults, settings: nil) {
      Issue.record("A deferred grant must keep the buffered settings in memory.")
    }

    #expect(consent.update(granted: false))
    #expect(consent.state == .notGranted)
    #expect(defaults.string(forKey: ObserveConsent.savedValueKey) == "not-granted")
    #expect(!consent.update(granted: false))
    #expect(!consent.update(granted: true))
    #expect(consent.state == .notGranted)
    #expect(defaults.string(forKey: ObserveConsent.savedValueKey) == "granted")
  }

  @Test
  func `the first grant sets the crash cutoff and repeated grants keep it across launches`() throws {
    let defaults = try #require(UserDefaults(suiteName: suiteName))
    defer { defaults.removePersistentDomain(forName: suiteName) }
    let settings = ["consent": "not-granted"]
    let consent = ObserveConsent.Store(defaults: defaults, settings: settings) {}
    let firstGrant = Date(timeIntervalSince1970: 100)
    #expect(consent.consentStart == nil)

    #expect(consent.update(granted: true, at: firstGrant))
    #expect(consent.consentStart == firstGrant)
    #expect(!consent.update(granted: true, at: firstGrant.addingTimeInterval(5)))
    let relaunched = ObserveConsent.Store(defaults: defaults, settings: settings) {}
    #expect(relaunched.consentStart == firstGrant)

    #expect(relaunched.update(granted: false))
    #expect(relaunched.consentStart == nil)
    #expect(defaults.object(forKey: ObserveConsent.startTimeKey) == nil)
  }

  @Test
  func `a deferred grant starts the crash cutoff on the next launch`() throws {
    let defaults = try #require(UserDefaults(suiteName: suiteName))
    defer { defaults.removePersistentDomain(forName: suiteName) }
    let consent = ObserveConsent.Store(defaults: defaults, settings: nil) {}
    #expect(consent.update(granted: false))
    #expect(!consent.update(granted: true, at: Date(timeIntervalSince1970: 100)))
    #expect(!consent.update(granted: true, at: Date(timeIntervalSince1970: 110)))
    #expect(consent.consentStart == nil)

    let launch = Date(timeIntervalSince1970: 200)
    let relaunched = ObserveConsent.Store(defaults: defaults, settings: nil, launchTime: launch) {}
    #expect(relaunched.state == .granted)
    #expect(relaunched.consentStart == launch)
    let later = ObserveConsent.Store(defaults: defaults, settings: nil, launchTime: launch.addingTimeInterval(5)) {}
    #expect(later.consentStart == launch)
  }

  @Test
  func `grants from app config and saved grants without a start time allow past crashes`() throws {
    let defaults = try #require(UserDefaults(suiteName: suiteName))
    defer { defaults.removePersistentDomain(forName: suiteName) }
    let consent = ObserveConsent.Store(defaults: defaults, settings: ["consent": "granted"]) {}
    #expect(consent.state == .granted)
    #expect(consent.consentStart == nil)

    defaults.set("granted", forKey: ObserveConsent.savedValueKey)
    let legacy = ObserveConsent.Store(defaults: defaults, settings: ["consent": "not-granted"]) {}
    #expect(legacy.state == .granted)
    #expect(!legacy.update(granted: true))
    #expect(legacy.consentStart == nil)
  }
}

@Suite("AppMetrics.deleteStoredData", .serialized)
struct DeleteStoredDataTests {
  @Test
  func `deletes the database, the pending-error files, and the settings`() throws {
    try withTemporaryDirectory { directory in
      let databaseDirectory = directory.appendingPathComponent("ExpoAppMetrics")
      let pendingErrorsDirectory = directory.appendingPathComponent("pending-errors")
      try FileManager.default.createDirectory(at: databaseDirectory, withIntermediateDirectories: true)
      try FileManager.default.createDirectory(at: pendingErrorsDirectory, withIntermediateDirectories: true)
      let files = [
        databaseDirectory.appendingPathComponent("metrics.db"),
        databaseDirectory.appendingPathComponent("metrics.db-wal"),
        pendingErrorsDirectory.appendingPathComponent("error.json"),
      ]
      for file in files {
        try Data("x".utf8).write(to: file)
      }
      let settings = try #require(UserDefaults(suiteName: "dev.expo.app-metrics"))
      settings.set("value", forKey: "deleteStoredDataTest")

      AppMetrics.deleteStoredData(databaseDirectory: databaseDirectory, pendingErrorsDirectory: pendingErrorsDirectory)

      for file in files {
        #expect(!FileManager.default.fileExists(atPath: file.path))
      }
      #expect(settings.object(forKey: "deleteStoredDataTest") == nil)
    }
  }
}

private func withTemporaryDirectory(_ body: (URL) throws -> Void) throws {
  let directory = FileManager.default.temporaryDirectory
    .appendingPathComponent("ObserveConsentTests-\(UUID().uuidString)")
  try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
  defer {
    try? FileManager.default.removeItem(at: directory)
  }
  try body(directory)
}
