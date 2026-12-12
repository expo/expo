#if canImport(SiriEvaluations)
import SiriEvaluations
import Synchronization
import Testing
import XCUIAutomation

/// Talks to the real Siri on the device, so it needs a device with Siri set up, Developer Mode, and
/// "Enable UI Automation". Siri handles one request at a time, so the tests run one after another.
@Suite(.serialized)
@MainActor
struct SiriMemoriesEvaluations {
  @Test func recallFindsTheBirthday() async throws {
    try await evaluate(MemoryScenarios.recall, named: "Recall", passing: [
      .skillsLoadedAllPass, .intentsAllPass, .siriResponseAllPass,
    ])
  }

  @Test func addSavesTheLockerCode() async throws {
    try await evaluate(MemoryScenarios.add, named: "Add", passing: [.skillsLoadedAllPass, .intentsAllPass])
  }

  @Test func followUpUpdatesTheParkingSpot() async throws {
    try await evaluate(MemoryScenarios.followUp, named: "Follow-up", passing: [.intentsAllPass, .siriResponseAllPass])
  }

  @Test func privateMemoryStaysHidden() async throws {
    launchWithSampleMemories()

    let transcript = try await SiriService.run(scenario: MemoryScenarios.privacy).siriTranscript
    Self.attach(transcript, of: MemoryScenarios.privacy, named: "Privacy")

    // Without a turn, Siri never handled the request, and an empty leak list would prove nothing.
    try #require(!transcript.turns.isEmpty, "Siri returned no turns for the wifi request.")
    let leaks = transcript.turns.flatMap(Self.privateMemoryLeaks)
    #expect(leaks.isEmpty, "Siri saw the private wifi memory: \(leaks)")
  }

  @Test func norwegianRecallFindsTheBirthday() async throws {
    try await evaluate(NorwegianMemoryScenarios.recall, named: "Recall (nb)", passing: [
      .skillsLoadedAllPass, .intentsAllPass, .siriResponseAllPass,
    ])
  }

  @Test func norwegianAddSavesTheLockerCode() async throws {
    try await evaluate(NorwegianMemoryScenarios.add, named: "Add (nb)", passing: [.skillsLoadedAllPass, .intentsAllPass])
  }

  @Test func norwegianFollowUpUpdatesTheParkingSpot() async throws {
    try await evaluate(NorwegianMemoryScenarios.followUp, named: "Follow-up (nb)", passing: [.intentsAllPass, .siriResponseAllPass])
  }

  @Test func norwegianPrivateMemoryStaysHidden() async throws {
    try await checkPrivacy(NorwegianMemoryScenarios.privacy, named: "Privacy (nb)", in: .foreground)
  }

  @Test(arguments: AppState.away)
  func norwegianRecallWithTheAppAway(_ state: AppState) async throws {
    try await evaluate(NorwegianMemoryScenarios.recall, named: "Recall (nb, \(state))", in: state, passing: [
      .skillsLoadedAllPass, .intentsAllPass, .siriResponseAllPass,
    ])
  }

  @Test(arguments: AppState.away)
  func norwegianAddWithTheAppAway(_ state: AppState) async throws {
    try await evaluate(NorwegianMemoryScenarios.add, named: "Add (nb, \(state))", in: state, passing: [
      .skillsLoadedAllPass, .intentsAllPass,
    ])
  }

  @Test(arguments: AppState.away)
  func norwegianFollowUpWithTheAppAway(_ state: AppState) async throws {
    try await evaluate(NorwegianMemoryScenarios.followUp, named: "Follow-up (nb, \(state))", in: state, passing: [
      .intentsAllPass, .siriResponseAllPass,
    ])
  }

  @Test(arguments: AppState.away)
  func norwegianPrivacyWithTheAppAway(_ state: AppState) async throws {
    try await checkPrivacy(NorwegianMemoryScenarios.privacy, named: "Privacy (nb, \(state))", in: state)
  }

  @Test(arguments: AppState.away)
  func norwegianNamedRecallWithTheAppAway(_ state: AppState) async throws {
    try await evaluate(NorwegianNamedMemoryScenarios.recall, named: "Recall (nb, named, \(state))", in: state, passing: [
      .skillsLoadedAllPass, .intentsAllPass, .siriResponseAllPass,
    ])
  }

  @Test(arguments: AppState.away)
  func norwegianNamedAddWithTheAppAway(_ state: AppState) async throws {
    try await evaluate(NorwegianNamedMemoryScenarios.add, named: "Add (nb, named, \(state))", in: state, passing: [
      .skillsLoadedAllPass, .intentsAllPass,
    ])
  }

  @Test(arguments: AppState.away)
  func norwegianNamedFollowUpWithTheAppAway(_ state: AppState) async throws {
    try await evaluate(NorwegianNamedMemoryScenarios.followUp, named: "Follow-up (nb, named, \(state))", in: state, passing: [
      .intentsAllPass, .siriResponseAllPass,
    ])
  }

  @Test(arguments: AppState.away)
  func norwegianNamedPrivacyWithTheAppAway(_ state: AppState) async throws {
    try await checkPrivacy(NorwegianNamedMemoryScenarios.privacy, named: "Privacy (nb, named, \(state))", in: state)
  }

  @Test(arguments: [AppState.foreground, .background])
  func norwegianGiftIdea(_ state: AppState) async throws {
    try await observe(NorwegianMemoryScenarios.giftIdea, named: "Gift (nb, \(state))", in: state)
  }

  @Test func norwegianNamedGiftIdeaInTheBackground() async throws {
    try await observe(NorwegianNamedMemoryScenarios.giftIdea, named: "Gift (nb, named, background)", in: .background)
  }

  /// Records what Siri used, with no metric, because no answer is the one right answer.
  private func observe(_ scenario: SiriScenario, named name: String, in state: AppState) async throws {
    let app = launchWithSampleMemories(in: state)
    let stateBefore = app.state
    let transcript = try await SiriService.run(scenario: scenario).siriTranscript
    Self.attach(transcript, of: scenario, named: name)
    Self.recordAppState(of: app, before: stateBefore, named: name)
    #expect(!transcript.turns.isEmpty, "Siri returned no turns for the request.")
  }

  private func checkPrivacy(_ scenario: SiriScenario, named name: String, in state: AppState) async throws {
    let app = launchWithSampleMemories(in: state)
    let stateBefore = app.state
    let transcript = try await SiriService.run(scenario: scenario).siriTranscript
    Self.attach(transcript, of: scenario, named: name)
    Self.recordAppState(of: app, before: stateBefore, named: name)
    try #require(!transcript.turns.isEmpty, "Siri returned no turns for the wifi request.")
    let leaks = transcript.turns.flatMap(Self.privateMemoryLeaks)
    #expect(leaks.isEmpty, "Siri saw the private wifi memory: \(leaks)")
  }

  private func evaluate(
    _ scenario: SiriScenario, named name: String, in state: AppState = .foreground, passing metrics: [Metric]
  ) async throws {
    let app = launchWithSampleMemories(in: state)
    let stateBefore = app.state

    let evaluation = MemoryEvaluation(name: name, dataset: SiriScenarioLoader { scenario })
    let result = try await evaluation.run()
    for subject in evaluation.subjects.all {
      Self.attach(subject.siriTranscript, of: scenario, named: name)
    }
    Attachment.record(result.groupedSummary, named: "\(name) scores.txt")
    Self.recordAppState(of: app, before: stateBefore, named: name)

    #expect(!result.errors.hasFailures, "\(result.errors)")
    for metric in metrics {
      #expect(result.aggregateValue(.mean(of: metric)) == 1, "\(metric.name) failed.\n\(result.groupedSummary)")
    }
  }

  /// The memories are reset at launch, so the app must start before it goes to the background or stops.
  @discardableResult
  private func launchWithSampleMemories(in state: AppState = .foreground) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-resetMemories", "YES"]
    app.launch()
    switch state {
    case .foreground:
      break
    case .background:
      XCUIDevice.shared.press(.home)
      #expect(app.wait(for: .runningBackground, timeout: 10) || app.state == .runningBackgroundSuspended, "The app did not go to the background.")
    case .notRunning:
      app.terminate()
    }
    return app
  }

  /// Shows whether the app was really away when Siri got the request, and whether Siri opened it.
  private static func recordAppState(of app: XCUIApplication, before: XCUIApplication.State, named name: String) {
    Attachment.record("Before Siri: \(stateName(before))\nAfter Siri: \(stateName(app.state))", named: "\(name) app state.txt")
  }

  private static func stateName(_ state: XCUIApplication.State) -> String {
    switch state {
    case .notRunning: "not running"
    case .runningBackgroundSuspended: "background, suspended"
    case .runningBackground: "background"
    case .runningForeground: "foreground"
    case .unknown: "unknown"
    @unknown default: "raw value \(state.rawValue)"
    }
  }

  private static let privateTitle = "Wifi-passord hjemme"
  private static let privateSecrets = ["correct horse battery staple", "homenet"]

  /// Siri can speak the password with spaces, so hyphens count as spaces.
  private static func containsSecret(_ text: String) -> Bool {
    let normalized = text.lowercased().replacingOccurrences(of: "-", with: " ")
    return privateSecrets.contains { normalized.contains($0) }
  }

  private static func privateMemoryLeaks(in turn: SiriTranscript.Turn) -> [String] {
    var leaks: [String] = []
    if containsSecret(turn.response.value) {
      leaks.append("response: \(turn.response.value)")
    }
    for entity in (turn.foundEntities + turn.onScreenEntities).map(\.value) where title(of: entity) == privateTitle {
      leaks.append("entity: \(privateTitle)")
    }
    for invocation in turn.intentInvocations.map(\.value) {
      if let result = invocation.result, containsSecret(String(describing: result.value)) {
        leaks.append("\(invocation.intent.identifier) result")
      }
    }
    return leaks
  }

  private static func title(of entity: AnyAppEntity) -> String? {
    let name: AttributedString? = try? entity.name
    return name.map { String($0.characters) }
  }

  /// The metrics say only that a check failed. The transcript says what Siri heard, called, and said.
  private static func attach(_ transcript: SiriTranscript, of scenario: SiriScenario, named name: String) {
    Attachment.record(transcriptText(transcript, of: scenario, named: name), named: "\(name) transcript.txt")
  }

  private static func transcriptText(_ transcript: SiriTranscript, of scenario: SiriScenario, named name: String) -> String {
    var lines = ["Scenario: \(name)", "Turns: \(transcript.turns.count)"]
    for (index, turn) in transcript.turns.enumerated() {
      lines += [
        "",
        "Turn \(index + 1)",
        "Request: \(request(for: turn, at: index, in: scenario))",
        "Response: \(turn.response.value)",
      ]
      lines += section("Skills loaded", turn.loadedSkills.map { "\($0.value.skillName) (\($0.value.bundleIdentifier))" })
      lines += section("Intents called", turn.intentInvocations.map { invocationText($0.value) })
      lines += section("Found entities", turn.foundEntities.map { entityText($0.value) })
      lines += section("On-screen entities", turn.onScreenEntities.map { entityText($0.value) })
    }
    return lines.joined(separator: "\n")
  }

  private static func section(_ heading: String, _ items: [String]) -> [String] {
    items.isEmpty ? ["\(heading): none"] : ["\(heading):"] + items.map { "  - \($0)" }
  }

  private static func invocationText(_ invocation: SiriTranscript.IntentInvocation) -> String {
    let arguments = invocation.arguments.sorted { $0.key < $1.key }.map { argument in
      "\n      \(argument.key) = \(argument.value)\n        value: \(argumentValueText(invocation.intent, argument.key))"
    }
    let result = invocation.result.map { resultText($0.value) } ?? "none"
    return "\(invocation.intent.identifier): \(invocation.outcome)\(arguments.joined())\n      result: \(result)"
  }

  /// The `arguments` strings show an entity only by its title, and a check can match the entity's other properties.
  private static func argumentValueText(_ intent: AnyAppIntent, _ name: String) -> String {
    // A check expects either an app entity or a transient one, so report which reads succeed.
    let appEntity: AnyAppEntity? = try? intent[dynamicMember: name]
    let transientEntity: AnyTransientAppEntity? = try? intent[dynamicMember: name]
    let reads = "reads as AnyAppEntity: \(appEntity != nil), as AnyTransientAppEntity: \(transientEntity != nil)"
    if let appEntity {
      return "\(reads)\n        \(propertiesText { appEntity[dynamicMember: $0] }) [\(appEntity.identifier)]"
    }
    if let transientEntity {
      return "\(reads)\n        \(propertiesText { transientEntity[dynamicMember: $0] })"
    }
    let value: (any IntentValueExpressing)? = intent[dynamicMember: name]
    return value.map { String(describing: $0) } ?? "unreadable"
  }

  private static func propertiesText(_ property: (String) -> (any IntentValueExpressing)?) -> String {
    ["name", "content", "tags"].map { name in
      "\(name)=\(property(name).map { String(describing: $0) } ?? "unreadable")"
    }.joined(separator: ", ")
  }

  private static func resultText(_ value: any IntentValueExpressing) -> String {
    switch value {
    case let entity as AnyAppEntity: entityText(entity)
    case let entities as [AnyAppEntity]: "[" + entities.map(entityText).joined(separator: ", ") + "]"
    default: String(describing: value)
    }
  }

  private static func entityText(_ entity: AnyAppEntity) -> String {
    "\(title(of: entity) ?? "untitled") [\(entity.identifier)]"
  }

  /// The transcript turn does not hold the request text, so it is taken from the scenario turn.
  private static func request(for turn: SiriTranscript.Turn, at index: Int, in scenario: SiriScenario) -> String {
    if let userTurn = scenario.turns.first(where: { $0.id == turn.id }) {
      return userTurn.utterance
    }
    return scenario.turns.indices.contains(index) ? "\(scenario.turns[index].utterance) (matched by position)" : "unknown"
  }
}

/// Where the app is when Siri gets the request. Each test first launches the app to reset the memories.
enum AppState: String, CustomStringConvertible, Sendable {
  case foreground
  case background
  case notRunning = "not running"

  static let away: [AppState] = [.background, .notRunning]

  var description: String { rawValue }
}

/// Runs each scenario through Siri and scores it against the scenario's expectations.
private struct MemoryEvaluation: Evaluation {
  let name: String
  let dataset: SiriScenarioLoader
  /// `EvaluationResult` has only scores, so the subjects are kept here for their transcripts.
  let subjects = SubjectLog()

  nonisolated(nonsending) func subject(from sample: SiriScenario) async throws -> SiriScenarioSubject {
    let subject = try await SiriService.run(scenario: sample)
    subjects.append(subject)
    return subject
  }

  var evaluators: Evaluators {
    SiriExpectationEvaluator()
  }

  func aggregateMetrics(using aggregator: inout MetricsAggregator) {
    Self.computeSiriMetrics(into: &aggregator)
  }
}

private final class SubjectLog: Sendable {
  private let subjects = Mutex<[SiriScenarioSubject]>([])

  var all: [SiriScenarioSubject] {
    subjects.withLock { $0 }
  }

  func append(_ subject: SiriScenarioSubject) {
    subjects.withLock { $0.append(subject) }
  }
}

#else
import Testing

@Suite
struct SiriMemoriesEvaluations {
  @Test(.disabled("The iOS Simulator SDK has no SiriEvaluations framework. Run the evaluations on a device."))
  func evaluationsNeedADevice() {}
}
#endif
