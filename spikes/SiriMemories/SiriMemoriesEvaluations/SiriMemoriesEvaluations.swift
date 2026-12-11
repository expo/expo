#if canImport(SiriEvaluations)
import SiriEvaluations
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
    launchWithSampleMemories()
    let transcript = try await SiriService.run(scenario: NorwegianMemoryScenarios.privacy).siriTranscript
    try #require(!transcript.turns.isEmpty, "Siri returned no turns for the wifi request.")
    let leaks = transcript.turns.flatMap(Self.privateMemoryLeaks)
    #expect(leaks.isEmpty, "Siri saw the private wifi memory: \(leaks)")
  }

  private func evaluate(_ scenario: SiriScenario, named name: String, passing metrics: [Metric]) async throws {
    launchWithSampleMemories()

    let result = try await MemoryEvaluation(name: name, dataset: SiriScenarioLoader { scenario }).run()

    #expect(!result.errors.hasFailures, "\(result.errors)")
    for metric in metrics {
      #expect(result.aggregateValue(.mean(of: metric)) == 1, "\(metric.name) failed.\n\(result.groupedSummary)")
    }
  }

  private func launchWithSampleMemories() {
    let app = XCUIApplication()
    app.launchArguments = ["-resetMemories", "YES"]
    app.launch()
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
    try? entity.title
  }
}

/// Runs each scenario through Siri and scores it against the scenario's expectations.
private struct MemoryEvaluation: Evaluation {
  let name: String
  let dataset: SiriScenarioLoader

  nonisolated(nonsending) func subject(from sample: SiriScenario) async throws -> SiriScenarioSubject {
    try await SiriService.run(scenario: sample)
  }

  var evaluators: Evaluators {
    SiriExpectationEvaluator()
  }

  func aggregateMetrics(using aggregator: inout MetricsAggregator) {
    Self.computeSiriMetrics(into: &aggregator)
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
