// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import Darwin
import Foundation

/// A command that Expo Go runs on the Mac: Expo CLI, a package install, or the login shell. It runs in
/// a process group of its own, so that stopping it also stops Metro's workers.
///
/// Expo Go ends the group with SIGTERM, and with SIGKILL after a grace period. A watchdog in the group
/// does the same when Expo Go cannot: it blocks on a pipe whose write end only Expo Go holds. When Expo
/// Go quits, crashes or is force quit, the system closes that end, and the watchdog ends the group. When
/// the command exits while Expo Go runs, Expo Go writes a line to the pipe, and the watchdog exits.
///
/// The command ends when its process exits. Its output can arrive for a short time after that, but
/// Expo Go does not wait for the output pipes to close: a process outside the group, such as a daemon
/// that a shell startup file starts with `setsid`, can keep them open forever.
///
/// Call it on the main queue. It calls back on the main queue.
final class DevServerProcess {
  enum Stream {
    case standardOutput
    case standardError
  }

  enum Termination {
    case exited(code: Int32)
    case signaled(Int32)
    /// Another part of Expo Go reaped the process, so its status is lost.
    case unknown

    /// From `waitid`.
    init(_ info: siginfo_t) {
      self = info.si_code == CLD_EXITED ? .exited(code: info.si_status) : .signaled(info.si_status)
    }

    var isSuccess: Bool {
      if case .exited(code: 0) = self {
        return true
      }
      return false
    }

    var description: String {
      switch self {
      case .exited(let code):
        return "exit code \(code)"
      case .signaled(let signal):
        return "signal \(signal)"
      case .unknown:
        return "an unknown status"
      }
    }
  }

  struct SpawnError: LocalizedError {
    let command: String
    let code: Int32

    var errorDescription: String? {
      return "Expo Go could not start `\(command)`: \(String(cString: strerror(code))). Restart Expo Go, then try again."
    }
  }

  private static let stopGracePeriod: TimeInterval = 3
  private static let killWaitPeriod: TimeInterval = 1
  private static let groupCheckInterval: TimeInterval = 0.05
  private static let outputDrainPeriod: TimeInterval = 0.5
  private static let outputQueue = DispatchQueue(label: "expo.go.devserver.output", qos: .utility)

  // `$1` is the directory, the rest is the command. Only the watchdog keeps fd 3. A separate
  // `exec 3<&-` closes it: with `exec "$@" 3<&-`, sh hands the command a copy of it. The watchdog
  // ignores SIGTERM, so that it lives to send SIGKILL. Its `read` succeeds only on the line from Expo Go.
  private static let script = """
    cd "$1" || exit 1
    shift
    (trap '' TERM; read -r _ <&3 || { kill -TERM 0; sleep \(Int(stopGracePeriod)); kill -KILL 0; }) >/dev/null 2>&1 &
    exec 3<&-
    exec "$@"
    """

  let processID: pid_t
  private let onExit: (Termination) -> Void
  private let onFinish: (Termination) -> Void
  private var lifeline: Int32
  private var exitSource: DispatchSourceProcess?
  private var outputSources: [DispatchSourceRead] = []
  private var openOutputCount = 2
  private var termination: Termination?
  private var isFinished = false
  private var isEndingGroup = false
  private var isPastKillWait = false
  private var isReaped = false
  private var stopCompletions: [() -> Void] = []

  var hasExited: Bool {
    return termination != nil
  }

  /// - Parameters:
  ///   - searchPath: The PATH of the command. `nil` keeps the PATH of Expo Go.
  ///   - onExit: Runs as soon as the process exits. Output can still arrive for `outputDrainPeriod`.
  ///   - onFinish: Runs after `onExit`, once the output has ended or had `outputDrainPeriod` to end.
  init(
    command: [String],
    directory: String,
    searchPath: String?,
    onOutput: @escaping (Stream, [String]) -> Void,
    onExit: @escaping (Termination) -> Void = { _ in },
    onFinish: @escaping (Termination) -> Void
  ) throws {
    let commandLine = command.joined(separator: " ")
    var pipes: [(read: Int32, write: Int32)] = []
    let processID: pid_t
    do {
      for _ in 0..<3 {
        pipes.append(try Self.makePipe(for: commandLine))
      }
      // The watchdog can be gone when Expo Go writes its line. Without this, that write raises
      // SIGPIPE, which ends Expo Go.
      guard fcntl(pipes[2].write, F_SETNOSIGPIPE, 1) == 0 else {
        throw SpawnError(command: commandLine, code: errno)
      }
      processID = try Self.spawn(
        command: command,
        directory: directory,
        searchPath: searchPath,
        standardOutput: pipes[0].write,
        standardError: pipes[1].write,
        lifeline: pipes[2].read
      )
    } catch {
      pipes.forEach { close($0.read); close($0.write) }
      throw error
    }
    let (output, errors, lifeline) = (pipes[0], pipes[1], pipes[2])
    [output.write, errors.write, lifeline.read].forEach { close($0) }

    self.processID = processID
    self.lifeline = lifeline.write
    self.onExit = onExit
    self.onFinish = onFinish

    outputSources = [(output.read, Stream.standardOutput), (errors.read, Stream.standardError)].map { descriptor, stream in
      Self.readLines(from: descriptor) { lines in
        onOutput(stream, lines)
      } onEnd: { [self] in
        openOutputCount -= 1
        finishIfDone()
      }
    }
    let exitSource = DispatchSource.makeProcessSource(identifier: processID, eventMask: .exit, queue: .main)
    exitSource.setEventHandler { [self] in
      didExit()
    }
    exitSource.resume()
    self.exitSource = exitSource
  }

  /// Sends SIGTERM to the process group, and SIGKILL to what still runs after a grace period.
  /// `completion` runs once no process of the group is left, so that the dev server no longer holds its
  /// port, and at most `stopGracePeriod + killWaitPeriod` after the stop.
  func stop(then completion: @escaping () -> Void = {}) {
    guard !isReaped else {
      completion()
      return
    }
    stopCompletions.append(completion)
    endGroup()
  }

  /// Sends SIGKILL to the process group.
  func kill() {
    signalGroup(SIGKILL)
  }

  /// Runs a command to its end and gives its standard output, or what it printed before the timeout.
  /// An interactive shell can ignore SIGTERM, so the timeout sends SIGKILL.
  static func output(
    of command: [String],
    directory: String,
    timeout: TimeInterval,
    completion: @escaping (String) -> Void
  ) throws {
    var output = ""
    let process = try DevServerProcess(
      command: command,
      directory: directory,
      searchPath: nil,
      onOutput: { stream, lines in
        if stream == .standardOutput {
          output += lines.map { $0 + "\n" }.joined()
        }
      },
      onFinish: { _ in completion(output) }
    )
    DispatchQueue.main.asyncAfter(deadline: .now() + timeout) {
      process.kill()
    }
  }

  /// Starts `/bin/sh` with the script, in a process group of its own, and gives its process ID.
  private static func spawn(
    command: [String],
    directory: String,
    searchPath: String?,
    standardOutput: Int32,
    standardError: Int32,
    lifeline: Int32
  ) throws -> pid_t {
    func check(_ result: Int32) throws {
      guard result == 0 else {
        throw SpawnError(command: command.joined(separator: " "), code: result)
      }
    }

    var fileActions: posix_spawn_file_actions_t?
    try check(posix_spawn_file_actions_init(&fileActions))
    defer { posix_spawn_file_actions_destroy(&fileActions) }
    try check(posix_spawn_file_actions_addopen(&fileActions, STDIN_FILENO, "/dev/null", O_RDONLY, 0))
    try check(posix_spawn_file_actions_adddup2(&fileActions, standardOutput, STDOUT_FILENO))
    try check(posix_spawn_file_actions_adddup2(&fileActions, standardError, STDERR_FILENO))
    try check(posix_spawn_file_actions_adddup2(&fileActions, lifeline, 3))

    var attributes: posix_spawnattr_t?
    try check(posix_spawnattr_init(&attributes))
    defer { posix_spawnattr_destroy(&attributes) }
    // A new group, so `killpg` and the watchdog reach every process of the command. Only the file
    // descriptors above are inherited. Signals start with their defaults, so SIGTERM works even
    // when Expo Go blocks or ignores it.
    try check(posix_spawnattr_setflags(
      &attributes,
      Int16(POSIX_SPAWN_SETPGROUP | POSIX_SPAWN_CLOEXEC_DEFAULT | POSIX_SPAWN_SETSIGDEF | POSIX_SPAWN_SETSIGMASK)
    ))
    try check(posix_spawnattr_setpgroup(&attributes, 0))
    var allSignals = sigset_t()
    var noSignals = sigset_t()
    sigfillset(&allSignals)
    sigemptyset(&noSignals)
    try check(posix_spawnattr_setsigdefault(&attributes, &allSignals))
    try check(posix_spawnattr_setsigmask(&attributes, &noSignals))

    let arguments = ["/bin/sh", "-c", Self.script, "sh", directory] + command
    let environment = Self.environment(searchPath: searchPath).map { "\($0.key)=\($0.value)" }
    var processID: pid_t = 0
    try check(Self.withCStrings(arguments) { argv in
      Self.withCStrings(environment) { envp in
        posix_spawn(&processID, "/bin/sh", &fileActions, &attributes, argv, envp)
      }
    })
    return processID
  }

  private func didExit() {
    exitSource?.cancel()
    exitSource = nil
    var info = siginfo_t()
    var result: Int32
    repeat {
      // WNOWAIT leaves the command unreaped until its group has ended, so that no other process can
      // take its ID, which is also the ID of the group.
      result = waitid(P_PID, id_t(processID), &info, WEXITED | WNOWAIT)
    } while result == -1 && errno == EINTR
    let termination = result == 0 ? Termination(info) : .unknown
    self.termination = termination
    if result == 0 {
      // The watchdog is in the group, so the group cannot end before the watchdog's SIGKILL. Expo Go
      // ends the group itself.
      closeLifeline(releasingWatchdog: true)
      endGroup()
      checkGroup()
    } else {
      // Another part of Expo Go reaped the command, so its ID can belong to another process now.
      // Without the line, the watchdog ends the group: it signals its own group, not an ID.
      isReaped = true
      closeLifeline(releasingWatchdog: false)
      completeStops()
    }
    onExit(termination)
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.outputDrainPeriod) { [self] in
      outputSources.forEach { $0.cancel() }
    }
    finishIfDone()
  }

  /// Sends SIGTERM to the group now and SIGKILL after the grace period. A stop waits for the group to
  /// end for `killWaitPeriod` after the SIGKILL, so that a process in an uninterruptible wait cannot
  /// hold it up.
  private func endGroup() {
    guard !isEndingGroup else {
      return
    }
    isEndingGroup = true
    signalGroup(SIGTERM)
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.stopGracePeriod) { [self] in
      signalGroup(SIGKILL)
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.stopGracePeriod + Self.killWaitPeriod) { [self] in
      isPastKillWait = true
      if hasExited {
        reap()
      }
      completeStops()
    }
  }

  /// Reaps the command once no process of its group is left. Runs after the command has exited.
  private func checkGroup() {
    guard !isReaped else {
      return
    }
    // When the only process left is the exited command, killpg fails with EPERM, not ESRCH.
    if killpg(processID, 0) != 0 || isPastKillWait {
      reap()
    } else {
      DispatchQueue.main.asyncAfter(deadline: .now() + Self.groupCheckInterval) { [self] in
        checkGroup()
      }
    }
  }

  private func reap() {
    guard !isReaped else {
      return
    }
    while waitpid(processID, nil, 0) == -1 && errno == EINTR {}
    isReaped = true
    completeStops()
  }

  private func completeStops() {
    let completions = stopCompletions
    stopCompletions = []
    completions.forEach { $0() }
  }

  private func finishIfDone() {
    guard let termination, openOutputCount == 0, !isFinished else {
      return
    }
    isFinished = true
    onFinish(termination)
  }

  /// Closes the write end of the lifeline. With `releasingWatchdog`, a line first tells the watchdog to
  /// exit without a signal. Without it, the watchdog ends the group.
  private func closeLifeline(releasingWatchdog: Bool) {
    guard lifeline >= 0 else {
      return
    }
    if releasingWatchdog {
      _ = write(lifeline, "\n", 1)
    }
    close(lifeline)
    lifeline = -1
  }

  private func signalGroup(_ signal: Int32) {
    if !isReaped {
      killpg(processID, signal)
    }
  }

  private static func environment(searchPath: String?) -> [String: String] {
    // Xcode sets DYLD_ variables for Expo Go, and __XPC_ variables for its XPC services, to load its
    // debugging libraries. They do not belong in Node.js.
    var environment = ProcessInfo.processInfo.environment.filter { name, _ in
      !name.hasPrefix("DYLD_") && !name.hasPrefix("__XPC_")
    }
    if let searchPath {
      environment["PATH"] = searchPath
    }
    environment["FORCE_COLOR"] = "0"
    // With CI set, Metro does not watch files, so a saved change does not reach the app.
    environment.removeValue(forKey: "CI")
    return environment
  }

  /// A pipe whose descriptors are above 0 to 3, the descriptors of the child, so that no `dup2` of the
  /// spawn copies a descriptor onto itself. Close-on-exec keeps them out of anything else that Expo Go
  /// starts.
  private static func makePipe(for command: String) throws -> (read: Int32, write: Int32) {
    var descriptors: [Int32] = [-1, -1]
    guard pipe(&descriptors) == 0 else {
      throw SpawnError(command: command, code: errno)
    }
    defer { descriptors.forEach { close($0) } }
    let readEnd = fcntl(descriptors[0], F_DUPFD_CLOEXEC, 4)
    guard readEnd >= 0 else {
      throw SpawnError(command: command, code: errno)
    }
    let writeEnd = fcntl(descriptors[1], F_DUPFD_CLOEXEC, 4)
    guard writeEnd >= 0 else {
      let code = errno
      close(readEnd)
      throw SpawnError(command: command, code: code)
    }
    return (readEnd, writeEnd)
  }

  /// Gives the lines of each read on the main queue. `onEnd` runs on the main queue after the last
  /// lines, when the pipe ends or the source is cancelled.
  private static func readLines(
    from descriptor: Int32,
    deliver: @escaping ([String]) -> Void,
    onEnd: @escaping () -> Void
  ) -> DispatchSourceRead {
    _ = fcntl(descriptor, F_SETFL, fcntl(descriptor, F_GETFL) | O_NONBLOCK)
    let source = DispatchSource.makeReadSource(fileDescriptor: descriptor, queue: outputQueue)
    var lineBuffer = LineBuffer()
    var buffer = [UInt8](repeating: 0, count: 16 * 1024)
    source.setEventHandler {
      let count = read(descriptor, &buffer, buffer.count)
      guard count > 0 else {
        if count == 0 || (errno != EAGAIN && errno != EINTR) {
          source.cancel()
        }
        return
      }
      let lines = lineBuffer.append(buffer[0..<count])
      if !lines.isEmpty {
        DispatchQueue.main.async {
          deliver(lines)
        }
      }
    }
    source.setCancelHandler {
      close(descriptor)
      let lastLine = lineBuffer.flush()
      DispatchQueue.main.async {
        if let lastLine {
          deliver([lastLine])
        }
        onEnd()
      }
    }
    source.resume()
    return source
  }

  private static func withCStrings<Result>(
    _ strings: [String],
    _ body: ([UnsafeMutablePointer<CChar>?]) -> Result
  ) -> Result {
    let cStrings = strings.map { strdup($0) } + [nil]
    defer { cStrings.forEach { free($0) } }
    return body(cStrings)
  }
}
#endif
