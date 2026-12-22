// Copyright 2015-present 650 Industries. All rights reserved.

#if DEBUG && (targetEnvironment(macCatalyst) || AGENT_CONTROL_TESTS)
import Foundation
import Security

// The parts of the agent control endpoint that need no UIKit, so that tests run them off the device.
// The endpoint takes one HTTP/1.1 request per connection: `POST /command` with a JSON body.

/// A refusal or a failed command. `status` is the HTTP status of the response.
struct AgentControlError: Error, Equatable {
  let status: Int
  let code: String
  let message: String

  static func badRequest(_ message: String) -> AgentControlError {
    return AgentControlError(status: 400, code: "bad_request", message: message)
  }

  static func tapOnTextInput(type: String, place: String) -> AgentControlError {
    return AgentControlError(
      status: 422,
      code: "not_supported",
      message: "The \(type) \(place) is a text input, and a tap does not change its text. "
        + "Send `fill` to set the text, or `focus` and then `type` to type at the end of it."
    )
  }

  static let requestTimeout = AgentControlError(
    status: 408,
    code: "request_timeout",
    message: "The request did not arrive in full within \(Int(AgentControlRequest.timeout)) seconds. "
      + "Send the whole request at once, with a Content-Length that matches the body."
  )

  static let tooManyConnections = AgentControlError(
    status: 503,
    code: "too_many_connections",
    message: "Agent control is busy with \(AgentControlRequest.maximumConnections - 1) other connections. "
      + "Wait for a response, then try again."
  )
}

struct AgentControlRequest: Equatable {
  enum ParseResult: Equatable {
    case needsMoreData
    case request(AgentControlRequest)
    case failure(AgentControlError)
  }

  static let maximumHeadLength = 16 * 1024
  static let maximumBodyLength = 1024 * 1024
  static let maximumConnections = 8
  /// For receiving a request. A command can take longer, for example a screenshot that waits for the screen.
  static let timeout: TimeInterval = 10
  static let path = "/command"

  let method: String
  let path: String
  /// Keyed by the lowercased header name.
  let headers: [String: String]
  let body: Data

  func header(_ name: String) -> String? {
    return headers[name.lowercased()]
  }

  /// Checks the request before its body arrives. Returns `nil` when the command may run.
  ///
  /// The checks run in a fixed order: path, method, Host, Origin, token. The Host check stops DNS
  /// rebinding, where a web page reaches 127.0.0.1 under its own host name. Browsers send an Origin
  /// header with cross-origin POST requests, so any Origin means a browser that must not get in.
  func authorizationError(port: UInt16, token: String) -> AgentControlError? {
    guard path == Self.path else {
      return AgentControlError(status: 404, code: "not_found", message: "Send commands to `POST \(Self.path)`.")
    }
    guard method == "POST" else {
      return AgentControlError(
        status: 405,
        code: "method_not_allowed",
        message: "`\(Self.path)` takes POST only, not \(method)."
      )
    }
    let allowedHosts = ["127.0.0.1:\(port)", "localhost:\(port)"]
    guard let host = header("host"), allowedHosts.contains(host.lowercased()) else {
      return AgentControlError(
        status: 403,
        code: "forbidden_host",
        message: "The Host header must be \(allowedHosts.joined(separator: " or ")). Connect to 127.0.0.1 directly."
      )
    }
    guard header("origin") == nil else {
      return AgentControlError(
        status: 403,
        code: "forbidden_origin",
        message: "Requests with an Origin header come from browsers and are refused. Send the request without it."
      )
    }
    let scheme = "Bearer "
    guard
      let authorization = header("authorization"),
      authorization.hasPrefix(scheme),
      Self.constantTimeEquals(Array(token.utf8), Array(authorization.utf8.dropFirst(scheme.utf8.count)))
    else {
      return AgentControlError(
        status: 401,
        code: "unauthorized",
        message: "The bearer token is missing or wrong. Send `Authorization: Bearer <token>` with the token "
          + "from the agent-control.json file that this launch of Expo Go wrote."
      )
    }
    return nil
  }

  /// Compares every byte of `expected`, so that the time taken does not tell how much of a guess is right.
  static func constantTimeEquals(_ expected: [UInt8], _ presented: [UInt8]) -> Bool {
    var difference: UInt8 = expected.count == presented.count ? 0 : 1
    for index in expected.indices {
      difference |= expected[index] ^ (index < presented.count ? presented[index] : 0)
    }
    return difference == 0
  }
}

/// Reads the request of one connection from its chunks. The request is checked as soon as its head is
/// complete, so that an unauthorized client cannot make Expo Go hold a body.
struct AgentControlRequestReader {
  private let port: UInt16
  private let token: String
  private var received: [UInt8] = []
  /// Where the search for the end of the head continues with the next chunk.
  private var searchOffset = 0
  /// How many offsets the search for the end of the head has tried. Tests check that it stays linear.
  private(set) var scannedByteCount = 0
  /// The checked request without its body, and the offset where the body starts.
  private var head: (request: AgentControlRequest, bodyStart: Int, bodyLength: Int)?

  init(port: UInt16, token: String) {
    self.port = port
    self.token = token
  }

  /// The most bytes to read next. Until the head is complete and checked, the received bytes stay
  /// within the head limit; after that, within the declared body.
  var nextReadLength: Int {
    guard let head else {
      return max(1, AgentControlRequest.maximumHeadLength - received.count)
    }
    return max(1, head.bodyStart + head.bodyLength - received.count)
  }

  /// Bytes after the body are ignored, because a connection carries one request.
  mutating func append(_ data: Data) -> AgentControlRequest.ParseResult {
    received.append(contentsOf: data)
    if head == nil {
      guard let headEnd = findEndOfHead() else {
        return received.count >= AgentControlRequest.maximumHeadLength ? .failure(Self.headTooLarge) : .needsMoreData
      }
      guard headEnd <= AgentControlRequest.maximumHeadLength else {
        return .failure(Self.headTooLarge)
      }
      switch checkedHead(ending: headEnd) {
      case .success(let checked):
        head = checked
      case .failure(let error):
        return .failure(error)
      }
    }
    guard let head, received.count - head.bodyStart >= head.bodyLength else {
      return .needsMoreData
    }
    return .request(
      AgentControlRequest(
        method: head.request.method,
        path: head.request.path,
        headers: head.request.headers,
        body: Data(received[head.bodyStart..<(head.bodyStart + head.bodyLength)])
      )
    )
  }

  private static let headTooLarge = AgentControlError(
    status: 431,
    code: "header_too_large",
    message: "The request head is larger than \(AgentControlRequest.maximumHeadLength) bytes. "
      + "Send fewer or shorter headers."
  )

  /// The offset just past the blank line that ends the head.
  private mutating func findEndOfHead() -> Int? {
    let terminator: [UInt8] = [13, 10, 13, 10]
    var start = searchOffset
    while start + terminator.count <= received.count {
      if received[start..<(start + terminator.count)].elementsEqual(terminator) {
        return start + terminator.count
      }
      start += 1
      scannedByteCount += 1
    }
    searchOffset = start
    return nil
  }

  private func checkedHead(ending headEnd: Int)
    -> Result<(request: AgentControlRequest, bodyStart: Int, bodyLength: Int), AgentControlError>
  {
    guard let head = String(bytes: received[..<(headEnd - 4)], encoding: .utf8) else {
      return .failure(.badRequest("The request head is not UTF-8. Send the request line and the headers as UTF-8."))
    }
    // Errors name a header, never its value or its line: the line can hold the token.
    var lines = head.components(separatedBy: "\r\n")
    if let index = lines.firstIndex(where: { $0.utf8.contains { $0 == 13 || $0 == 10 || $0 == 0 } }) {
      let place =
        index == 0
        ? "The request line"
        : Self.headerName(of: lines[index]).map { "The `\($0)` header" } ?? "Line \(index + 1) of the request head"
      return .failure(.badRequest("\(place) holds a CR, LF or NUL character. Send each line without them."))
    }
    let requestLine = lines.removeFirst().split(separator: " ", omittingEmptySubsequences: false)
    guard
      requestLine.count == 3,
      !requestLine[0].isEmpty,
      requestLine[1].hasPrefix("/"),
      requestLine[2] == "HTTP/1.1" || requestLine[2] == "HTTP/1.0"
    else {
      return .failure(.badRequest("The request line must be `POST \(AgentControlRequest.path) HTTP/1.1`."))
    }

    var headers: [String: String] = [:]
    for (offset, line) in lines.enumerated() {
      guard let name = Self.headerName(of: line) else {
        return .failure(
          .badRequest("Line \(offset + 2) of the request head is not a header. Send each header as `Name: value`.")
        )
      }
      let key = name.lowercased()
      guard headers[key] == nil else {
        return .failure(.badRequest("The header `\(name)` appears more than once. Send it once."))
      }
      headers[key] = line[line.index(after: name.endIndex)...].trimmingCharacters(in: Self.optionalWhitespace)
    }

    let request = AgentControlRequest(
      method: String(requestLine[0]),
      path: String(requestLine[1]),
      headers: headers,
      body: Data()
    )
    if let error = request.authorizationError(port: port, token: token) {
      return .failure(error)
    }
    if headers["transfer-encoding"] != nil {
      return .failure(.badRequest("Transfer-Encoding is not supported. Send the body with a Content-Length header."))
    }
    guard let contentLength = headers["content-length"] else {
      return .failure(
        AgentControlError(
          status: 411,
          code: "length_required",
          message: "A POST request needs a Content-Length header. Send the JSON body with its length in bytes."
        )
      )
    }
    guard !contentLength.isEmpty, contentLength.allSatisfy(\.isASCIIDigit), let bodyLength = Int(contentLength) else {
      return .failure(
        .badRequest(
          "Content-Length is not a whole number of bytes. "
            + "Send the length of the body in bytes, as digits only."
        )
      )
    }
    guard bodyLength <= AgentControlRequest.maximumBodyLength else {
      return .failure(
        AgentControlError(
          status: 413,
          code: "body_too_large",
          message: "The body has \(bodyLength) bytes; the limit is \(AgentControlRequest.maximumBodyLength). "
            + "Send a smaller command."
        )
      )
    }
    return .success((request, headEnd, bodyLength))
  }

  /// The name before the first colon, when it is a valid header name.
  private static func headerName(of line: String) -> Substring? {
    guard let colon = line.firstIndex(of: ":") else {
      return nil
    }
    let name = line[..<colon]
    return !name.isEmpty && name.allSatisfy(isTokenCharacter) ? name : nil
  }

  // RFC 9110 `OWS`: spaces and tabs only.
  private static let optionalWhitespace = CharacterSet(charactersIn: " \t")

  // RFC 9110 `tchar`.
  private static func isTokenCharacter(_ character: Character) -> Bool {
    return character.isASCII && (character.isLetter || character.isNumber || "!#$%&'*+-.^_`|~".contains(character))
  }
}

enum AgentControlCommand: Equatable {
  enum ScreenshotMethod: String, CaseIterable {
    /// `drawHierarchy(in:afterScreenUpdates:)`
    case draw
    /// `layer.render(in:)`
    case layer
  }

  case status
  case snapshot
  case tap(id: String)
  case tapPoint(x: Double, y: Double)
  case fill(id: String, text: String)
  case fillPoint(x: Double, y: Double, text: String)
  case screenshot(method: ScreenshotMethod, afterScreenUpdates: Bool)
  case openProject(path: String)
  case scroll(x: Double, y: Double, direction: ScrollDirection, amount: Double)
  case longPress(x: Double, y: Double, durationMs: Int)
  case focus(x: Double, y: Double)
  case type(text: String)
  case back

  /// As in agent-device: `down` shows the content further down, so the content offset grows.
  enum ScrollDirection: String, CaseIterable {
    case up, down, left, right

    /// `range` holds every content offset that the scroll view can show.
    func offset(from offset: CGPoint, by amount: Double, within range: CGRect) -> CGPoint {
      var moved = offset
      switch self {
      case .up: moved.y -= amount
      case .down: moved.y += amount
      case .left: moved.x -= amount
      case .right: moved.x += amount
      }
      return CGPoint(
        x: min(max(moved.x, range.minX), range.maxX),
        y: min(max(moved.y, range.minY), range.maxY)
      )
    }

    func canScroll(within range: CGRect) -> Bool {
      switch self {
      case .up, .down: return range.height > 0
      case .left, .right: return range.width > 0
      }
    }
  }

  /// What a view on the way from the hit view up to the window does with a tap.
  enum TapCandidate: Equatable {
    case controlWithTapActions, editableTextInput, other
  }

  /// Whether a tap reaches an editable text input before a control that handles taps. A tap does not edit
  /// text, so such a tap is refused. A control inside the input, such as a clear button, keeps its tap.
  static func tapReachesTextInput(from chain: [TapCandidate]) -> Bool {
    return chain.first { $0 != .other } == .editableTextInput
  }

  /// The commands that can send a React Native touch. They all use touch identifier 17.
  var sendsTouch: Bool {
    switch self {
    case .tap, .tapPoint, .longPress: return true
    default: return false
    }
  }

  /// Refuses a command that sends a touch while a long press holds touch 17, because JS would see the second
  /// touch start before the first ends. `heldUntil` is the system uptime of the planned touch end, and the
  /// hold lasts until the end is sent, even when the main queue sends it late.
  func touchRefusal(heldUntil: TimeInterval?, now: TimeInterval) -> AgentControlError? {
    guard sendsTouch, let heldUntil else {
      return nil
    }
    let remaining = Int((max(0, heldUntil - now) * 1000).rounded(.up))
    let hold =
      remaining > 0 ? "a long press still holds the touch for about \(remaining) ms" : "the long press is ending"
    return AgentControlError(
      status: 409,
      code: "touch_in_progress",
      message: "Expo Go did not run `\(name)`, because \(hold). "
        + "Wait until the longPress answers, then send `\(name)` again."
    )
  }

  /// The name of the command on the wire.
  var name: String {
    switch self {
    case .status: return "status"
    case .snapshot: return "snapshot"
    case .tap: return "tap"
    case .tapPoint: return "tapPoint"
    case .fill: return "fill"
    case .fillPoint: return "fillPoint"
    case .screenshot: return "screenshot"
    case .openProject: return "openProject"
    case .scroll: return "scroll"
    case .longPress: return "longPress"
    case .focus: return "focus"
    case .type: return "type"
    case .back: return "back"
    }
  }

  static let defaultLongPressMilliseconds = 800
  static let longPressMilliseconds = 1...10_000

  /// The text that an input holds after `text` replaces `range`, in UTF-16 code units as UITextInput counts
  /// them. A range past the end means the end.
  static func text(inserting text: String, into current: String, replacing range: NSRange) -> String {
    let length = (current as NSString).length
    let location = min(range.location, length)
    let clamped = NSRange(location: location, length: min(range.length, length - location))
    return (current as NSString).replacingCharacters(in: clamped, with: text)
  }

  static let names = [
    "status", "snapshot", "tap", "tapPoint", "fill", "fillPoint", "screenshot", "openProject", "scroll", "longPress",
    "focus", "type", "back",
  ]

  init(json: Data) throws(AgentControlError) {
    guard
      !json.isEmpty,
      let parsed = try? JSONSerialization.jsonObject(with: json),
      let object = parsed as? [String: Any]
    else {
      throw AgentControlError(
        status: 400,
        code: "invalid_json",
        message: #"The body must be a JSON object, such as {"command": "status"}."#
      )
    }
    let fields = Fields(object: object)
    let name: String = try fields.required("command", description: "one of \(Self.names.joined(separator: ", "))")
    switch name {
    case "status":
      self = .status
    case "snapshot":
      self = .snapshot
    case "tap":
      self = .tap(id: try fields.identifier())
    case "tapPoint":
      self = .tapPoint(x: try fields.coordinate("x"), y: try fields.coordinate("y"))
    case "fill":
      self = .fill(id: try fields.identifier(), text: try fields.required("text", description: "the new text"))
    case "fillPoint":
      self = .fillPoint(
        x: try fields.coordinate("x"),
        y: try fields.coordinate("y"),
        text: try fields.required("text", description: "the new text")
      )
    case "screenshot":
      let methodName: String =
        try fields.optional("method", description: "draw or layer") ?? ScreenshotMethod.draw.rawValue
      guard let method = ScreenshotMethod(rawValue: methodName) else {
        throw Fields.invalid("method", description: "draw or layer")
      }
      let afterScreenUpdates: Bool = try fields.optional("afterScreenUpdates", description: "true or false") ?? false
      self = .screenshot(method: method, afterScreenUpdates: afterScreenUpdates)
    case "openProject":
      self = .openProject(path: try fields.required("path", description: "the absolute path of a project folder"))
    case "scroll":
      let directions = "up, down, left or right"
      let directionName: String = try fields.required("direction", description: directions)
      guard let direction = ScrollDirection(rawValue: directionName) else {
        throw Fields.invalid("direction", description: directions)
      }
      let amountDescription = "a finite number of points greater than 0"
      let amount: Double = try fields.required("amount", description: amountDescription)
      guard amount.isFinite, amount > 0 else {
        throw Fields.invalid("amount", description: amountDescription)
      }
      self = .scroll(x: try fields.coordinate("x"), y: try fields.coordinate("y"), direction: direction, amount: amount)
    case "longPress":
      let range = Self.longPressMilliseconds
      let description = "a whole number of milliseconds from \(range.lowerBound) to \(range.upperBound)"
      let durationMs: Int =
        try fields.optional("durationMs", description: description) ?? Self.defaultLongPressMilliseconds
      guard range.contains(durationMs) else {
        throw Fields.invalid("durationMs", description: description)
      }
      self = .longPress(x: try fields.coordinate("x"), y: try fields.coordinate("y"), durationMs: durationMs)
    case "focus":
      self = .focus(x: try fields.coordinate("x"), y: try fields.coordinate("y"))
    case "type":
      self = .type(text: try fields.required("text", description: "the text to type"))
    case "back":
      self = .back
    default:
      throw AgentControlError(
        status: 400,
        code: "unknown_command",
        message: "`\(name.prefix(80))` is not a command. Use one of \(Self.names.joined(separator: ", "))."
      )
    }
  }

  private struct Fields {
    let object: [String: Any]

    func identifier() throws(AgentControlError) -> String {
      let id: String = try required("id", description: "the testID of a view")
      guard !id.isEmpty else {
        throw Self.invalid("id", description: "the testID of a view")
      }
      return id
    }

    /// In the coordinates of a snapshot `frame`: points in the target window.
    func coordinate(_ key: String) throws(AgentControlError) -> Double {
      let description = "a finite number, the \(key) coordinate in window points, as in a snapshot `frame`"
      let value: Double = try required(key, description: description)
      guard value.isFinite else {
        throw Self.invalid(key, description: description)
      }
      return value
    }

    func required<Value>(_ key: String, description: String) throws(AgentControlError) -> Value {
      guard let value: Value = try optional(key, description: description) else {
        throw AgentControlError(
          status: 400,
          code: "missing_field",
          message: "The command needs `\(key)`: \(description)."
        )
      }
      return value
    }

    /// Present but `null` or of another type is invalid, not missing.
    func optional<Value>(_ key: String, description: String) throws(AgentControlError) -> Value? {
      guard let raw = object[key] else {
        return nil
      }
      // JSONSerialization reads `true` and `1` as the same NSNumber; only the boolean singletons are booleans.
      let isBoolean = (raw as? NSNumber).map { CFGetTypeID($0) == CFBooleanGetTypeID() } ?? false
      guard isBoolean == (Value.self == Bool.self), let value = raw as? Value else {
        throw Self.invalid(key, description: description)
      }
      return value
    }

    static func invalid(_ key: String, description: String) -> AgentControlError {
      return AgentControlError(status: 400, code: "invalid_field", message: "`\(key)` must be \(description).")
    }
  }
}

struct AgentControlResponse {
  let status: Int
  let body: Data

  var serialized: Data {
    var head = "HTTP/1.1 \(status) \(Self.reasonPhrases[status] ?? "Error")\r\n"
    head += "Content-Type: application/json; charset=utf-8\r\n"
    head += "Content-Length: \(body.count)\r\n"
    if status == 405 {
      head += "Allow: POST\r\n"
    } else if status == 401 {
      head += "WWW-Authenticate: Bearer\r\n"
    }
    head += "Connection: close\r\n\r\n"
    return Data(head.utf8) + body
  }

  static func success(_ data: some Encodable, milliseconds: Double) -> AgentControlResponse {
    do {
      return AgentControlResponse(status: 200, body: try encoder.encode(Success(data: data, ms: milliseconds)))
    } catch {
      return failure(
        AgentControlError(
          status: 500,
          code: "encoding_failed",
          message: "Expo Go could not encode the result as JSON: \(error). Report this as a bug."
        )
      )
    }
  }

  static func failure(_ error: AgentControlError) -> AgentControlResponse {
    let body = (try? encoder.encode(Failure(error: .init(code: error.code, message: error.message)))) ?? Data()
    return AgentControlResponse(status: error.status, body: body)
  }

  private struct Success<Payload: Encodable>: Encodable {
    let ok = true
    let data: Payload
    let ms: Double
  }

  private struct Failure: Encodable {
    struct Body: Encodable {
      let code: String
      let message: String
    }

    let ok = false
    let error: Body
  }

  private static let encoder: JSONEncoder = {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
    return encoder
  }()

  private static let reasonPhrases = [
    200: "OK",
    400: "Bad Request",
    401: "Unauthorized",
    403: "Forbidden",
    404: "Not Found",
    405: "Method Not Allowed",
    408: "Request Timeout",
    409: "Conflict",
    411: "Length Required",
    413: "Content Too Large",
    422: "Unprocessable Content",
    431: "Request Header Fields Too Large",
    500: "Internal Server Error",
    503: "Service Unavailable",
  ]
}

/// A view in a snapshot. `parentIndex` is the index of the nearest ancestor in the snapshot.
struct AgentControlNode: Encodable, Equatable {
  /// In window coordinates.
  struct Frame: Encodable, Equatable {
    let x: Double
    let y: Double
    let w: Double
    let h: Double

    init(_ rect: CGRect) {
      x = rect.origin.x
      y = rect.origin.y
      w = rect.size.width
      h = rect.size.height
    }
  }

  let index: Int
  let parentIndex: Int?
  let type: String
  let identifier: String?
  let label: String?
  let value: String?
  let frame: Frame
  let hidden: Bool
  let enabled: Bool
  let isAccessibilityElement: Bool

  private enum CodingKeys: String, CodingKey {
    case index, parentIndex, type, identifier, label, value, frame, hidden, enabled, isAccessibilityElement
  }

  // Writes `null` instead of leaving keys out, so that every node has the same keys.
  func encode(to encoder: Encoder) throws {
    var container = encoder.container(keyedBy: CodingKeys.self)
    try container.encode(index, forKey: .index)
    try container.encode(parentIndex, forKey: .parentIndex)
    try container.encode(type, forKey: .type)
    try container.encode(identifier, forKey: .identifier)
    try container.encode(label, forKey: .label)
    try container.encode(value, forKey: .value)
    try container.encode(frame, forKey: .frame)
    try container.encode(hidden, forKey: .hidden)
    try container.encode(enabled, forKey: .enabled)
    try container.encode(isAccessibilityElement, forKey: .isAccessibilityElement)
  }
}

/// Where a client finds the endpoint of this launch. Only the user can read the file, because the
/// token in it lets a process control Expo Go.
///
/// The folder is opened once, without following a symbolic link, and the file is made, written and
/// renamed relative to that open folder, so that no path can be swapped in between the steps.
struct AgentControlEndpoint: Codable, Equatable {
  struct EndpointError: LocalizedError {
    let message: String

    var errorDescription: String? {
      return message
    }

    init(_ message: String) {
      self.message = message
    }

    /// `code` is the errno of the failed call. Read it right after the call: later calls can change it.
    init(_ step: String, _ path: String, code: Int32) {
      message =
        "Expo Go could not \(step) \(path): \(String(cString: strerror(code))). "
        + "Check that you own the folder and that the disk has space, then start Expo Go again."
    }
  }

  /// Reads and clears extended ACLs. An ACL can give other users access that the mode does not show,
  /// so any failure here stops the write. Tests replace it to make the calls fail.
  struct ExtendedACL {
    enum Lookup: Equatable {
      case none
      case present
      case failed(Int32)
    }

    var lookup: (Int32) -> Lookup
    /// Returns 0, or the errno of the failure.
    var removeAll: (Int32) -> Int32

    static let system = ExtendedACL(
      lookup: { descriptor in
        guard let acl = acl_get_fd(descriptor) else {
          let code = errno
          // ENOENT is how acl_get_fd reports a file without an extended ACL.
          return code == ENOENT ? .none : .failed(code)
        }
        acl_free(UnsafeMutableRawPointer(acl))
        return .present
      },
      removeAll: { descriptor in
        guard let empty = acl_init(0) else {
          return errno
        }
        defer { acl_free(UnsafeMutableRawPointer(empty)) }
        return acl_set_fd(descriptor, empty) == 0 ? 0 : errno
      }
    )
  }

  static let fileName = "agent-control.json"
  /// An endpoint file is about 100 bytes. Cleanup does not read a larger file.
  private static let maximumFileLength = 4096

  let port: UInt16
  let token: String
  let pid: Int32

  /// 32 random bytes in unpadded base64url.
  static func makeToken() throws -> String {
    var bytes = [UInt8](repeating: 0, count: 32)
    let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
    guard status == errSecSuccess else {
      throw EndpointError(
        "Expo Go could not get random bytes for the agent control token (OSStatus \(status)). Start Expo Go again."
      )
    }
    return Data(bytes).base64EncodedString()
      .replacingOccurrences(of: "+", with: "-")
      .replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
  }

  /// Writes the file with mode 0600 from its creation, in a folder with mode 0700, and removes any
  /// extended ACL from both. A rename replaces an older file at once, so a reader never sees a partial file.
  func write(toDirectory directory: URL, acl: ExtendedACL = .system) throws -> URL {
    let folder = try Self.openFolder(directory, creating: true)
    defer { close(folder) }
    try Self.restrict(folder, to: 0o700, path: directory.path, acl: acl)

    let temporaryName = ".\(Self.fileName).\(UUID().uuidString)"
    let data = try JSONEncoder().encode(self)
    let file = openat(folder, temporaryName, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0o600)
    guard file >= 0 else {
      let code = errno
      throw EndpointError("create a file in", directory.path, code: code)
    }
    do {
      defer { close(file) }
      try Self.restrict(file, to: 0o600, path: directory.appendingPathComponent(temporaryName).path, acl: acl)
      try Self.write(data, to: file, path: directory.path)
      guard renameat(folder, temporaryName, folder, Self.fileName) == 0 else {
        let code = errno
        throw EndpointError("move the file into place in", directory.path, code: code)
      }
    } catch {
      unlinkat(folder, temporaryName, 0)
      throw error
    }
    return directory.appendingPathComponent(Self.fileName)
  }

  /// Removes the file when it is a small regular file of the process `pid`, because a later launch can
  /// have replaced it. The folder stays: it is Expo Go's support folder.
  static func remove(fromDirectory directory: URL, pid: Int32) {
    guard let folder = try? openFolder(directory, creating: false) else {
      return
    }
    defer { close(folder) }
    // O_NONBLOCK keeps a FIFO in its place from blocking the open.
    let file = openat(folder, fileName, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC)
    guard file >= 0 else {
      return
    }
    defer { close(file) }
    var info = stat()
    guard fstat(file, &info) == 0, info.st_mode & S_IFMT == S_IFREG, info.st_size <= maximumFileLength else {
      return
    }
    var bytes = [UInt8](repeating: 0, count: maximumFileLength + 1)
    let length = read(file, &bytes, bytes.count)
    guard
      length > 0,
      length <= maximumFileLength,
      let endpoint = try? JSONDecoder().decode(AgentControlEndpoint.self, from: Data(bytes[..<length])),
      endpoint.pid == pid
    else {
      return
    }
    // Best effort: another launch can replace the file between the read and the unlink, and then
    // loses its file. Its server keeps running, and its next launch writes the file again.
    unlinkat(folder, fileName, 0)
  }

  /// Opens the folder only when it is a real folder of the user that runs Expo Go.
  private static func openFolder(_ directory: URL, creating: Bool) throws -> Int32 {
    let path = directory.path
    if creating && mkdir(path, 0o700) != 0 {
      let code = errno
      if code == ENOENT {
        let parent = directory.deletingLastPathComponent().path
        throw EndpointError(
          "Expo Go could not create the folder \(path): its parent folder \(parent) is missing. "
            + "Create \(parent), then start Expo Go again."
        )
      }
      guard code == EEXIST else {
        throw EndpointError("create the folder", path, code: code)
      }
    }
    var linkInfo = stat()
    guard lstat(path, &linkInfo) == 0 else {
      let code = errno
      throw EndpointError("inspect the folder", path, code: code)
    }
    guard linkInfo.st_mode & S_IFMT == S_IFDIR else {
      throw EndpointError(
        "Expo Go refused to write its agent control file: \(path) is not a folder, but a symbolic link or a file. "
          + "Remove it, then start Expo Go again."
      )
    }
    guard linkInfo.st_uid == getuid() else {
      throw EndpointError(
        "Expo Go refused to write its agent control file: \(path) belongs to user \(linkInfo.st_uid), not to you. "
          + "Remove the folder or change its owner, then start Expo Go again."
      )
    }
    let folder = open(path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC)
    guard folder >= 0 else {
      let code = errno
      throw EndpointError("open the folder", path, code: code)
    }
    var openInfo = stat()
    guard fstat(folder, &openInfo) == 0, openInfo.st_dev == linkInfo.st_dev, openInfo.st_ino == linkInfo.st_ino else {
      close(folder)
      throw EndpointError(
        "Expo Go refused to write its agent control file: \(path) changed while Expo Go opened it. "
          + "Start Expo Go again."
      )
    }
    return folder
  }

  /// Removes any extended ACL, sets the mode, then checks on the same descriptor that only the owner
  /// has access. The umask cannot widen the mode of a new file, and fchmod makes it exact.
  private static func restrict(_ descriptor: Int32, to mode: mode_t, path: String, acl: ExtendedACL) throws {
    let refusal = { (detail: String) in
      return EndpointError(
        "Expo Go refused to write its agent control file: \(detail) "
          + "Remove the access control list with `chmod -N`, then start Expo Go again."
      )
    }
    switch acl.lookup(descriptor) {
    case .none:
      break
    case .failed(let code):
      throw refusal("it could not read the access control list of \(path) (\(String(cString: strerror(code)))).")
    case .present:
      let code = acl.removeAll(descriptor)
      guard code == 0 else {
        throw refusal("it could not remove the access control list of \(path) (\(String(cString: strerror(code)))).")
      }
    }
    guard fchmod(descriptor, mode) == 0 else {
      let code = errno
      throw EndpointError("restrict", path, code: code)
    }
    var info = stat()
    guard fstat(descriptor, &info) == 0 else {
      let code = errno
      throw EndpointError("inspect", path, code: code)
    }
    guard info.st_mode & 0o7777 == mode, info.st_uid == getuid() else {
      throw EndpointError(
        "Expo Go refused to write its agent control file: \(path) has mode "
          + "\(String(info.st_mode & 0o7777, radix: 8)) and owner \(info.st_uid) after Expo Go restricted it. "
          + "Remove it, then start Expo Go again."
      )
    }
    switch acl.lookup(descriptor) {
    case .none:
      return
    case .failed(let code):
      throw refusal("it could not check the access control list of \(path) (\(String(cString: strerror(code)))).")
    case .present:
      throw refusal("the access control list of \(path) is still there after Expo Go removed it.")
    }
  }

  private static func write(_ data: Data, to descriptor: Int32, path: String) throws {
    try data.withUnsafeBytes { buffer in
      var offset = 0
      while offset < buffer.count {
        let written = Darwin.write(descriptor, buffer.baseAddress?.advanced(by: offset), buffer.count - offset)
        if written < 0 {
          let code = errno
          if code == EINTR {
            continue
          }
          throw EndpointError("write the file in", path, code: code)
        }
        guard written > 0 else {
          throw EndpointError("write the file in", path, code: EIO)
        }
        offset += written
      }
    }
  }
}

/// The `project` of `status`: the folder that Open Folder, Open Recent or `openProject` opened, and how far
/// its dev server and its app are.
struct AgentControlProject: Encodable, Equatable {
  enum State: String, Encodable {
    /// No folder is open, or its dev server is stopped.
    case none
    /// Expo Go checks the folder, installs its dependencies or starts its dev server.
    case starting
    /// The dev server runs, and the app of the folder is not running yet.
    case loading
    case loaded
    case error
  }

  enum DevServer: Equatable {
    case stopped, starting, running
    case failed(String)
  }

  /// The newest app that loads from the folder's dev server.
  enum App: Equatable {
    case loading, loaded
    case failed(String?)
  }

  let path: String?
  let state: State
  let error: String?

  init(path: String?, state: State, error: String?) {
    self.path = path
    self.state = state
    self.error = error
  }

  /// `app` counts only while the dev server runs: an app of an earlier server does not show this one.
  /// `isChangingScreens` is true while Expo Go animates to another app or to Home. A loaded app is not in
  /// front until that ends, and an open in that time is lost, so the project is still `loading`.
  init(folder: String?, devServer: DevServer, app: App?, isChangingScreens: Bool = false) {
    guard let folder else {
      self.init(path: nil, state: .none, error: nil)
      return
    }
    switch (devServer, app) {
    case (.stopped, _):
      self.init(path: folder, state: .none, error: nil)
    case (.starting, _):
      self.init(path: folder, state: .starting, error: nil)
    case (.failed(let message), _):
      self.init(path: folder, state: .error, error: message)
    case (.running, nil), (.running, .loading):
      self.init(path: folder, state: .loading, error: nil)
    case (.running, .loaded):
      self.init(path: folder, state: isChangingScreens ? .loading : .loaded, error: nil)
    case (.running, .failed(let message)):
      self.init(
        path: folder,
        state: .error,
        error: message
          ?? "Expo Go could not load the project. The Expo Go window shows the cause. "
          + "Fix it, then send openProject again."
      )
    }
  }

  // Writes `null` instead of leaving keys out.
  func encode(to encoder: Encoder) throws {
    var container = encoder.container(keyedBy: CodingKeys.self)
    try container.encode(path, forKey: .path)
    try container.encode(state, forKey: .state)
    try container.encode(error, forKey: .error)
  }

  private enum CodingKeys: String, CodingKey {
    case path, state, error
  }

  /// An app that loads from the folder's dev server.
  struct AppRecord: Equatable {
    let created: Date
    let isVisible: Bool
    let app: App
  }

  /// The app to report: the visible one, else the newest. After `openProject`, only an app created at or
  /// after `openedAt` counts. Opening a loaded folder reloads it as a new app, and until that app runs,
  /// the old one must not make the project look loaded.
  static func app(of records: [AppRecord], openedAt: Date?) -> App? {
    let current = records.filter { record in openedAt.map { record.created >= $0 } ?? true }
    return (current.first(where: \.isVisible) ?? current.max { $0.created < $1.created })?.app
  }

  /// How long after an `openProject` a new one waits for it. Longer than the 120 s that Expo Go gives Metro to
  /// start, and than the 125 s that the agent-device plugin waits, so that a stuck open does not block forever.
  static let openGuardDuration: TimeInterval = 130

  /// Refuses `openProject` while the last one starts or loads, for at most `openGuardDuration`. A second open
  /// in that time can be lost: Expo Go drops a move to a new app while its 0.3 s transition to the previous
  /// one runs. `openedAt` and `now` are system uptimes; `openedAt` is `nil` when no `openProject` ran. While that
  /// transition runs, every open is refused.
  func openRefusal(openedAt: TimeInterval?, now: TimeInterval, isChangingScreens: Bool = false) -> AgentControlError? {
    if isChangingScreens {
      return AgentControlError(
        status: 409,
        code: "open_in_progress",
        message: "Expo Go did not run openProject, because it is still changing screens, which takes about 0.3 s. "
          + "Wait about 1 s, then send openProject again."
      )
    }
    guard state == .starting || state == .loading, let openedAt, now - openedAt < Self.openGuardDuration else {
      return nil
    }
    let remaining = Int((Self.openGuardDuration - (now - openedAt)).rounded(.up))
    return AgentControlError(
      status: 409,
      code: "open_in_progress",
      message: "Expo Go did not run openProject, because the project that it opens is still `\(state.rawValue)`. "
        + "Wait until `status` shows `project.state` as `loaded` or `error`, then send openProject again. "
        + "If it stays at `\(state.rawValue)`, a new openProject is allowed in about \(remaining) s. "
        + "A person can also choose File > Close Folder in Expo Go."
    )
  }

  /// The real path of the folder at an absolute path, with symbolic links, `.` and `..` resolved.
  static func resolvedFolder(_ path: String) throws(AgentControlError) -> String {
    // A NUL would end the C string early, so that another folder opens.
    guard !path.unicodeScalars.contains(where: { $0.properties.generalCategory == .control }) else {
      throw AgentControlError(
        status: 422,
        code: "path_has_control_character",
        message: "`path` holds a control character, such as NUL or a line break. "
          + "Send the path of the project folder without control characters."
      )
    }
    guard path.hasPrefix("/") else {
      throw AgentControlError(
        status: 422,
        code: "path_not_absolute",
        message: "`path` must be an absolute path, such as /Users/you/my-app. Send the full path of the project folder."
      )
    }
    guard let pointer = realpath(path, nil) else {
      let code = errno
      throw AgentControlError(
        status: 422,
        code: code == ENOENT || code == ENOTDIR ? "folder_not_found" : "folder_unreadable",
        message: "Expo Go could not find the folder `\(path)`: \(String(cString: strerror(code))). "
          + "Check the path and its permissions, then send openProject again."
      )
    }
    let resolved = String(cString: pointer)
    free(pointer)
    var isDirectory: ObjCBool = false
    guard FileManager.default.fileExists(atPath: resolved, isDirectory: &isDirectory), isDirectory.boolValue else {
      throw AgentControlError(
        status: 422,
        code: "not_a_folder",
        message: "\(path) is a file, not a folder. Send the path of the folder that holds the package.json file."
      )
    }
    return resolved
  }
}

extension Character {
  fileprivate var isASCIIDigit: Bool {
    return ("0"..."9").contains(self)
  }
}
#endif
