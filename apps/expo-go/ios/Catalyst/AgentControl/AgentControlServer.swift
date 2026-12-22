// Copyright 2015-present 650 Industries. All rights reserved.

#if DEBUG && targetEnvironment(macCatalyst)
import Network
import os
import UIKit

/// An HTTP endpoint on 127.0.0.1 through which an agent on this Mac drives Expo Go, the way it drives
/// Expo Go in an iOS Simulator. It runs only when Expo Go starts with `--agent-control`.
///
/// Each launch makes a new token and writes the port, the token and the process ID to
/// `~/Library/Application Support/Expo Go/agent-control.json`, which only the user can read.
/// A connection carries one request: `POST /command` with a JSON body. See AgentControlProtocol.swift.
final class AgentControlServer {
  static let launchArgument = "--agent-control"

  private static var shared: AgentControlServer?
  private static let logger = Logger(subsystem: Bundle.main.bundleIdentifier ?? "Expo Go", category: "AgentControl")
  private static let receiveChunkLength = 64 * 1024
  private static let discardPeriod: TimeInterval = 1

  private let listener: NWListener
  private let token: String
  private let directory: URL
  private let queue = DispatchQueue(label: "expo.go.agent-control")
  private var port: UInt16?
  private var openConnections = 0

  @MainActor
  static func startIfRequested() {
    guard ProcessInfo.processInfo.arguments.contains(launchArgument), shared == nil else {
      return
    }
    do {
      let server = try AgentControlServer()
      shared = server
      server.start()
    } catch {
      logger.error("Agent control did not start: \(error.localizedDescription, privacy: .public)")
    }
  }

  private init() throws {
    let applicationSupport = try FileManager.default.url(
      for: .applicationSupportDirectory,
      in: .userDomainMask,
      appropriateFor: nil,
      create: false
    )
    directory = applicationSupport.appendingPathComponent("Expo Go", isDirectory: true)
    token = try AgentControlEndpoint.makeToken()

    let parameters = NWParameters.tcp
    parameters.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: .any)
    parameters.acceptLocalOnly = true
    do {
      listener = try NWListener(using: parameters)
    } catch {
      throw ListenerError(underlying: error)
    }
  }

  @MainActor
  private func start() {
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(applicationWillTerminate),
      name: UIApplication.willTerminateNotification,
      object: nil
    )
    listener.stateUpdateHandler = { [self] state in
      switch state {
      case .ready:
        listenerIsReady()
      case .waiting(let error):
        Self.logger.error(
          "Agent control waits for the network: \(error.localizedDescription, privacy: .public). It starts when the error clears."
        )
      case .failed(let error):
        Self.logger.error(
          "Agent control stopped: \(error.localizedDescription, privacy: .public). Quit Expo Go and start it again with \(Self.launchArgument, privacy: .public)."
        )
        listener.cancel()
        removeEndpointFile()
      default:
        break
      }
    }
    listener.newConnectionHandler = { [self] connection in
      handle(connection)
    }
    listener.start(queue: queue)
  }

  // MARK: - Endpoint file

  private func listenerIsReady() {
    guard let port = listener.port?.rawValue else {
      return
    }
    self.port = port
    let pid = ProcessInfo.processInfo.processIdentifier
    do {
      let file = try AgentControlEndpoint(port: port, token: token, pid: pid).write(toDirectory: directory)
      Self.logger.notice(
        "Agent control listens on 127.0.0.1:\(port, privacy: .public). Its token is in \(file.path, privacy: .public)."
      )
    } catch {
      // Without the file no client can find the token, so the endpoint is of no use.
      Self.logger.error("Agent control stopped: \(error.localizedDescription, privacy: .public)")
      listener.cancel()
    }
  }

  @objc private func applicationWillTerminate() {
    queue.sync {
      listener.cancel()
      removeEndpointFile()
    }
  }

  private func removeEndpointFile() {
    AgentControlEndpoint.remove(fromDirectory: directory, pid: ProcessInfo.processInfo.processIdentifier)
  }

  // MARK: - Connections

  /// One connection and its single request. Used on `queue` only.
  private final class Exchange {
    let connection: NWConnection
    var reader: AgentControlRequestReader?
    var timer: DispatchWorkItem?
    var hasResponded = false

    init(connection: NWConnection) {
      self.connection = connection
    }
  }

  private func handle(_ connection: NWConnection) {
    // Counted before the connection starts, so that a burst holds at most `maximumConnections`
    // sockets. The last one only answers 503; beyond it, a connection closes without an answer.
    guard openConnections < AgentControlRequest.maximumConnections else {
      connection.cancel()
      return
    }
    openConnections += 1
    connection.stateUpdateHandler = { [weak self, weak connection] state in
      switch state {
      case .failed:
        connection?.cancel()
      case .cancelled:
        self?.openConnections -= 1
      default:
        break
      }
    }
    connection.start(queue: queue)

    let exchange = Exchange(connection: connection)
    guard openConnections < AgentControlRequest.maximumConnections else {
      respond(.failure(.tooManyConnections), to: exchange, discardingInput: true)
      return
    }
    guard let port else {
      let error = AgentControlError(
        status: 503,
        code: "not_ready",
        message: "Agent control has no port yet, because its listener is still starting. Try again in a moment."
      )
      respond(.failure(error), to: exchange, discardingInput: true)
      return
    }
    exchange.reader = AgentControlRequestReader(port: port, token: token)
    startTimer(for: exchange) { [self] exchange in
      respond(.failure(.requestTimeout), to: exchange, discardingInput: true)
    }
    receive(exchange)
  }

  private func receive(_ exchange: Exchange) {
    guard let length = exchange.reader?.nextReadLength else {
      return
    }
    exchange.connection.receive(minimumIncompleteLength: 1, maximumLength: min(length, Self.receiveChunkLength)) {
      [self] content, _, isComplete, error in
      guard !exchange.hasResponded, let result = exchange.reader?.append(content ?? Data()) else {
        return
      }
      switch result {
      case .needsMoreData where isComplete || error != nil:
        // The client closed its side before the request was complete; nobody reads a response.
        stopTimer(of: exchange)
        exchange.connection.cancel()
      case .needsMoreData:
        receive(exchange)
      case .request(let request):
        stopTimer(of: exchange)
        run(request, for: exchange)
      case .failure(let error):
        respond(.failure(error), to: exchange, discardingInput: true)
      }
    }
  }

  private func run(_ request: AgentControlRequest, for exchange: Exchange) {
    let command: AgentControlCommand
    do {
      command = try AgentControlCommand(json: request.body)
    } catch {
      respond(.failure(error), to: exchange)
      return
    }
    DispatchQueue.main.async { [self] in
      let start = ContinuousClock.now
      AgentControlCommands.run(command) { [self] result in
        let response: AgentControlResponse
        switch result {
        case .success(let data):
          let elapsed = (ContinuousClock.now - start).components
          let milliseconds = Double(elapsed.seconds) * 1000 + Double(elapsed.attoseconds) / 1e15
          response = .success(data, milliseconds: (milliseconds * 100).rounded() / 100)
        case .failure(let error):
          response = .failure(error)
        }
        queue.async { [self] in
          respond(response, to: exchange)
        }
      }
    }
  }

  /// Sends the one response of the exchange, then closes the connection. The timer runs again during
  /// the send, so that a client that does not read the response cannot hold the connection.
  ///
  /// A refusal can go out while the client still sends its request. Closing with unread input makes the
  /// system reset the connection, and the client can lose the response. So after a refusal, Expo Go
  /// closes its side and reads and drops the rest for a short time before it closes the connection.
  private func respond(_ response: AgentControlResponse, to exchange: Exchange, discardingInput: Bool = false) {
    guard !exchange.hasResponded else {
      return
    }
    exchange.hasResponded = true
    if response.status == 408 || response.status == 503 {
      Self.logger.error("Agent control refused a connection with HTTP \(response.status, privacy: .public).")
    }
    startTimer(for: exchange) { exchange in
      exchange.connection.cancel()
    }
    exchange.connection.send(
      content: response.serialized,
      contentContext: .finalMessage,
      isComplete: true,
      completion: .contentProcessed { [self] error in
        guard discardingInput, error == nil else {
          stopTimer(of: exchange)
          exchange.connection.cancel()
          return
        }
        startTimer(for: exchange, after: Self.discardPeriod) { exchange in
          exchange.connection.cancel()
        }
        discardInput(of: exchange, discarded: 0)
      }
    )
  }

  private func discardInput(of exchange: Exchange, discarded: Int) {
    exchange.connection.receive(minimumIncompleteLength: 1, maximumLength: Self.receiveChunkLength) {
      [self] content, _, isComplete, error in
      let discarded = discarded + (content?.count ?? 0)
      if isComplete || error != nil || discarded >= AgentControlRequest.maximumBodyLength {
        stopTimer(of: exchange)
        exchange.connection.cancel()
      } else {
        discardInput(of: exchange, discarded: discarded)
      }
    }
  }

  /// The work item holds the exchange weakly, because the queue keeps a cancelled item until its time.
  private func startTimer(
    for exchange: Exchange,
    after period: TimeInterval = AgentControlRequest.timeout,
    onTimeout: @escaping (Exchange) -> Void
  ) {
    stopTimer(of: exchange)
    let timer = DispatchWorkItem { [weak exchange] in
      guard let exchange else {
        return
      }
      exchange.timer = nil
      onTimeout(exchange)
    }
    exchange.timer = timer
    queue.asyncAfter(deadline: .now() + period, execute: timer)
  }

  private func stopTimer(of exchange: Exchange) {
    exchange.timer?.cancel()
    exchange.timer = nil
  }

  private struct ListenerError: LocalizedError {
    let underlying: Error

    var errorDescription: String? {
      return "Expo Go could not listen on 127.0.0.1: \(underlying.localizedDescription). "
        + "Check that no firewall or security tool blocks local connections, then start Expo Go again."
    }
  }
}
#endif
