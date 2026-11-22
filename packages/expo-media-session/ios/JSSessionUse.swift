import ExpoModulesCore

@SharedObject("SessionUse")
final class JSSessionUse: SharedObject {
  private struct State {
    var requirements: SessionRequirements
    var use: (any SessionUse)?
  }

  private let client: String
  private let manager: any MediaSessionManaging
  private let state: Mutex<State>

  @Event
  var onPause: (SessionPauseEvent) -> Void

  @Event
  var onResume: () -> Void

  @Event
  var onDuck: (SessionDuckEvent) -> Void

  @Event
  var onFail: (SessionFailEvent) -> Void

  @Event
  var onEnded: () -> Void

  init(client: String, requirements: SessionRequirements, manager: any MediaSessionManaging) {
    self.client = client
    self.manager = manager
    self.state = Mutex(State(requirements: requirements))
    super.init()
  }

  @JS
  nonisolated func start() {
    state.withLock { state in
      guard state.use == nil else {
        return
      }
      state.use = manager.beginUse(client: client, requirements: state.requirements, delegate: self, queue: .main)
    }
  }

  @JS
  nonisolated func update(_ requirements: SessionRequirementsRecord) {
    let use = state.withLock { state in
      state.requirements = requirements.requirements
      return state.use
    }
    use?.update(requirements.requirements)
  }

  @JS
  nonisolated func end() {
    take()?.end()
  }

  override func sharedObjectDidRelease() {
    end()
  }

  private func isCurrent(_ use: any SessionUse) -> Bool {
    state.withLock { $0.use === use }
  }

  private func take(_ ended: (any SessionUse)? = nil) -> (any SessionUse)? {
    state.withLock { state in
      guard ended == nil || state.use === ended else {
        return nil
      }
      defer { state.use = nil }
      return state.use
    }
  }
}

extension JSSessionUse: SessionUseDelegate {
  func sessionUse(_ use: any SessionUse, pause reason: SessionPauseReason) {
    if isCurrent(use) {
      onPause(SessionPauseEvent(reason: reason.rawValue))
    }
  }

  func sessionUseResume(_ use: any SessionUse) {
    if isCurrent(use) {
      onResume()
    }
  }

  func sessionUse(_ use: any SessionUse, duck isDucked: Bool) {
    if isCurrent(use) {
      onDuck(SessionDuckEvent(isDucked: isDucked))
    }
  }

  func sessionUse(_ use: any SessionUse, didFail error: Error) {
    if isCurrent(use) {
      let message = (error as? Exception)?.description ?? error.localizedDescription
      onFail(SessionFailEvent(message: message))
    }
  }

  func sessionUseDidEnd(_ use: any SessionUse) {
    if take(use) != nil {
      onEnded()
    }
  }
}
