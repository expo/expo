import AppIntents
internal import ExpoAppIntents

/// An intent that JavaScript answers without opening the app: `perform()` runs a TaskManager task and
/// waits for the message it returns. The task is defined in `AppIntentBackgroundTasks.ts`.
struct IncreaseCounterInBackgroundIntent: AppIntent {
  static let title: LocalizedStringResource = "Increase Counter in Background"
  static let description = IntentDescription("Adds one to the counter in the app without opening it.")
  static let openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    let result = try await AppIntentDispatcher.shared.runBackgroundTask(
      name: "app-intents-increase-counter-in-background"
    )
    guard case .string(let message) = result else {
      return .result(dialog: "Counter increased.")
    }
    return .result(dialog: "\(message)")
  }
}

#if canImport(AppIntents, _version: 301.2) // iOS 27.3 SDK
/// Lets Siri call the intent as a tool, because it runs without opening the app.
@available(iOS 27.3, macOS 27.3, *)
extension IncreaseCounterInBackgroundIntent: ToolIntent {}
#endif
