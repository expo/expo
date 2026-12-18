#if os(iOS)
import ExpoMediaSession
import ExpoModulesTestCore
import Foundation
import Testing

@testable import ExpoAudio
@testable import ExpoModulesCore

@Suite("AudioRecorder finish", .serialized)
@JavaScriptActor
struct AudioRecorderFinishTests {
  let appContext: AppContext
  let runtime: ExpoRuntime
  let session = FakeMediaSessionManager()

  init() throws {
    appContext = TestAppContext()
    runtime = try appContext.runtime
    appContext.moduleRegistry.register(module: AudioModule(appContext: appContext), name: nil)
  }

  @Test
  func `reports an error when the recording does not finish successfully`() async throws {
    let recorder = try await makeRecordingRecorder()

    recorder.didFinish(recorder.ref, successfully: false)

    let status = try #require(try await waitForStatuses().first)
    #expect(status.isFinished == true)
    #expect(status.hasError == true)
    #expect(status.error != nil)
    #expect(status.url == nil)
  }

  @Test
  func `reports the file url when the recording finishes successfully`() async throws {
    let recorder = try await makeRecordingRecorder()

    recorder.didFinish(recorder.ref, successfully: true)

    let status = try #require(try await waitForStatuses().first)
    #expect(status.hasError == false)
    #expect(status.error == nil)
    #expect(status.url == recorder.ref.url.absoluteString)
  }

  @Test
  func `keeps the encode error when the unsuccessful finish follows it`() async throws {
    let recorder = try await makeRecordingRecorder()
    let encodeError = NSError(
      domain: "AudioRecorderFinishTests",
      code: 1,
      userInfo: [NSLocalizedDescriptionKey: "Encoder failed"]
    )

    recorder.encodeErrorDidOccur(recorder.ref, error: encodeError)
    recorder.didFinish(recorder.ref, successfully: false)

    let statuses = try await waitForStatuses()
    #expect(statuses.count == 1)
    #expect(statuses.first?.error == "Encoder failed")
    recorder.sessionUse.queue.sync {}
    #expect(session.uses.count == 1)
    #expect(try #require(session.uses.last).isEnded)
  }

  @Test
  func `reports a failed finish after a failed prepare`() async throws {
    let recorder = try await makeRecordingRecorder()
    // A failed prepare puts the recorder into `.error` without emitting an event.
    recorder.currentState = .error

    recorder.didFinish(recorder.ref, successfully: false)

    let statuses = try await waitForStatuses()
    #expect(statuses.count == 1)
    #expect(statuses.first?.hasError == true)
  }

  @Test
  func `ends the session use when the recording does not finish successfully`() async throws {
    let recorder = try await makeRecordingRecorder()

    recorder.didFinish(recorder.ref, successfully: false)
    recorder.sessionUse.queue.sync {}

    #expect(try #require(session.uses.last).isEnded)
    #expect(recorder.getRecordingStatus()["isRecording"] as? Bool == false)
  }

  // MARK: - Helpers

  private struct Status: Decodable {
    let isFinished: Bool
    let hasError: Bool
    let error: String?
    let url: String?
  }

  /// A recorder in the recording state with a live session use, paired with a JavaScript object that
  /// collects its `recordingStatusUpdate` payloads in `globalThis.statuses`.
  private func makeRecordingRecorder() async throws -> AudioRecorder {
    let recorder = try makeStubbedRecorder(session: session)
    recorder.sessionUse.sync { recorder.sessionUse.begin(SessionRequirements(capabilities: .record)) }
    recorder.updateStateForDirectRecording()

    try await runtime.execute {
      try runtime.global().setProperty("recorder", value: AudioRecorder.encode(recorder, in: runtime))
      try runtime.eval(
        """
        globalThis.statuses = []
        recorder.addListener('recordingStatusUpdate', status => { globalThis.statuses.push(status) })
        """
      )
    }
    return recorder
  }

  /// Waits until the recorder emits a status, then waits a little longer so that a second event
  /// still queued for the JavaScript thread arrives too, and returns every status it emitted.
  private func waitForStatuses() async throws -> [Status] {
    let deadline = Date().addingTimeInterval(2)
    while Date() < deadline {
      if try await !readStatuses().isEmpty {
        try await Task.sleep(nanoseconds: 200_000_000)
        return try await readStatuses()
      }
      try await Task.sleep(nanoseconds: 50_000_000)
    }
    return []
  }

  private func readStatuses() async throws -> [Status] {
    let json = try await runtime.execute {
      try runtime.eval("JSON.stringify(globalThis.statuses)").asString()
    }
    return try JSONDecoder().decode([Status].self, from: Data(json.utf8))
  }
}
#endif
