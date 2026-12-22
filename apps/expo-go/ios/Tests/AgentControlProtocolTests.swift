// Copyright 2015-present 650 Industries. All rights reserved.

#if DEBUG && (targetEnvironment(macCatalyst) || AGENT_CONTROL_TESTS)
import XCTest
@testable import Expo_Go

final class AgentControlProtocolTests: XCTestCase {
  private let port: UInt16 = 54321
  private let token = "k6Yb0vQ3w2l8mZb1a9X4c7d5e3f1g0h2i4j6k8l0mNo"

  private func request(
    _ method: String = "POST",
    _ path: String = "/command",
    headers: [(String, String)]? = nil,
    body: String = #"{"command":"status"}"#
  ) -> Data {
    let headers =
      headers ?? [
        ("Host", "127.0.0.1:\(port)"),
        ("Authorization", "Bearer \(token)"),
        ("Content-Length", "\(body.utf8.count)"),
      ]
    let head = (["\(method) \(path) HTTP/1.1"] + headers.map { "\($0): \($1)" }).joined(separator: "\r\n")
    return Data((head + "\r\n\r\n" + body).utf8)
  }

  private var authorized: [(String, String)] {
    return [("Host", "127.0.0.1:\(port)"), ("Authorization", "Bearer \(token)")]
  }

  private func parse(_ data: Data) -> AgentControlRequest.ParseResult {
    var reader = AgentControlRequestReader(port: port, token: token)
    return reader.append(data)
  }

  private func parsedRequest(_ data: Data, file: StaticString = #filePath, line: UInt = #line) -> AgentControlRequest? {
    guard case .request(let request) = parse(data) else {
      XCTFail("Expected a complete request, got \(parse(data))", file: file, line: line)
      return nil
    }
    return request
  }

  private func parseFailure(_ data: Data) -> AgentControlError? {
    if case .failure(let error) = parse(data) {
      return error
    }
    return nil
  }

  /// The refusal of a request with an empty body, or `nil` when the request passes.
  private func authorizationError(_ headers: [(String, String)], method: String = "POST", path: String = "/command")
    -> AgentControlError?
  {
    switch parse(request(method, path, headers: headers + [("Content-Length", "0")], body: "")) {
    case .failure(let error):
      return error
    case .request:
      return nil
    case .needsMoreData:
      XCTFail("Expected a complete request")
      return nil
    }
  }

  private func command(_ json: String) throws -> AgentControlCommand {
    return try AgentControlCommand(json: Data(json.utf8))
  }

  private func commandError(_ json: String) -> AgentControlError? {
    do {
      _ = try AgentControlCommand(json: Data(json.utf8))
      return nil
    } catch {
      return error
    }
  }

  private func jsonObject(_ data: Data) throws -> [String: Any] {
    return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
  }

  private func headLines(of response: AgentControlResponse) throws -> [String] {
    let serialized = response.serialized
    let separator = try XCTUnwrap(serialized.range(of: Data("\r\n\r\n".utf8)))
    let head = try XCTUnwrap(String(data: serialized[..<separator.lowerBound], encoding: .utf8))
    XCTAssertEqual(serialized[separator.upperBound...], response.body)
    return head.components(separatedBy: "\r\n")
  }

  // MARK: - Parsing

  func testCompleteRequestParses() throws {
    let request = try XCTUnwrap(parsedRequest(self.request(body: #"{"command":"snapshot"}"#)))
    XCTAssertEqual(request.method, "POST")
    XCTAssertEqual(request.path, "/command")
    XCTAssertEqual(request.body, Data(#"{"command":"snapshot"}"#.utf8))
  }

  func testHeaderNamesAreCaseInsensitive() throws {
    let data = request(
      headers: [
        ("HOST", "localhost:\(port)"), ("authorization", "Bearer \(token)"), ("content-LENGTH", "2"),
        ("X-Custom", " padded "),
      ],
      body: "{}"
    )
    let request = try XCTUnwrap(parsedRequest(data))
    XCTAssertEqual(request.header("host"), "localhost:\(port)")
    XCTAssertEqual(request.header("Content-Length"), "2")
    XCTAssertEqual(request.header("x-custom"), "padded")
    XCTAssertEqual(request.body, Data("{}".utf8))
  }

  func testIncompleteHeadNeedsMoreData() {
    let data = request()
    let head = data[..<(data.range(of: Data("\r\n\r\n".utf8))?.lowerBound ?? data.endIndex)]
    XCTAssertEqual(parse(Data()), .needsMoreData)
    XCTAssertEqual(parse(Data("POST /comm".utf8)), .needsMoreData)
    XCTAssertEqual(parse(Data(head)), .needsMoreData)
  }

  func testIncompleteBodyNeedsMoreData() {
    let data = request()
    XCTAssertEqual(parse(data.dropLast()), .needsMoreData)
  }

  func testBytesAfterTheBodyAreIgnored() throws {
    let request = try XCTUnwrap(parsedRequest(self.request(body: "{}") + Data("extra".utf8)))
    XCTAssertEqual(request.body, Data("{}".utf8))
  }

  func testHeadOverTheLimitFailsWithoutItsEnd() {
    let data = Data("POST /command HTTP/1.1\r\nX-Padding: ".utf8) + Data(repeating: UInt8(ascii: "a"), count: 16 * 1024)
    XCTAssertEqual(parseFailure(data)?.status, 431)
  }

  func testCompleteHeadOverTheLimitFails() {
    let padding = String(repeating: "a", count: 16 * 1024)
    let data = request(
      headers: [("Host", "127.0.0.1:\(port)"), ("X-Padding", padding), ("Content-Length", "0")],
      body: ""
    )
    XCTAssertEqual(parseFailure(data)?.status, 431)
  }

  func testHeadAtTheLimitParses() {
    let base = request(headers: authorized + [("Content-Length", "0"), ("X-Padding", "")], body: "")
    let padding = String(repeating: "a", count: 16 * 1024 - base.count)
    let data = request(headers: authorized + [("Content-Length", "0"), ("X-Padding", padding)], body: "")
    XCTAssertEqual(data.count, 16 * 1024)
    XCTAssertNotNil(parsedRequest(data))
  }

  func testBodyOverTheLimitFailsBeforeItArrives() {
    let data = request(headers: authorized + [("Content-Length", "\(1024 * 1024 + 1)")], body: "")
    XCTAssertEqual(parseFailure(data)?.status, 413)
  }

  func testBodyAtTheLimitIsAwaited() {
    let data = request(headers: authorized + [("Content-Length", "\(1024 * 1024)")], body: "{}")
    XCTAssertEqual(parse(data), .needsMoreData)
  }

  func testPostWithoutContentLengthFails() {
    let data = request(headers: authorized, body: "")
    XCTAssertEqual(parseFailure(data)?.status, 411)
  }

  func testGetIsRefusedWithoutWaitingForABody() {
    XCTAssertEqual(parseFailure(request("GET", headers: authorized, body: ""))?.status, 405)
    XCTAssertEqual(
      parseFailure(request("GET", headers: authorized + [("Content-Length", "10")], body: ""))?.status,
      405
    )
  }

  func testFramingErrorsSayWhatToSend() {
    let cases = [
      Array("POST /command HTTP/1.1\r\nX-Bytes: ".utf8) + [0xFF] + Array("\r\n\r\n".utf8),
      Array(Data("POST /command HTTP/1.1\r\nNoColon\r\n\r\n".utf8)),
      Array(request(headers: authorized + [("Content-Length", "abc")], body: "")),
    ]
    for bytes in cases {
      let message = parseFailure(Data(bytes))?.message ?? ""
      XCTAssertTrue(message.contains("Send "), message)
    }
  }

  func testInvalidContentLengthFails() {
    for value in ["abc", "-1", "+2", "2 2", "", "99999999999999999999999"] {
      let data = request(headers: authorized + [("Content-Length", value)], body: "{}")
      XCTAssertEqual(parseFailure(data)?.status, 400, "Content-Length: \(value)")
    }
  }

  func testTransferEncodingFails() {
    let data = request(
      headers: authorized + [("Transfer-Encoding", "chunked"), ("Content-Length", "2")],
      body: "{}"
    )
    XCTAssertEqual(parseFailure(data)?.status, 400)
  }

  func testDuplicateHeaderFails() {
    let data = request(
      headers: [("Host", "127.0.0.1:\(port)"), ("host", "evil.example:\(port)"), ("Content-Length", "2")],
      body: "{}"
    )
    XCTAssertEqual(parseFailure(data)?.status, 400)
  }

  func testMalformedHeadFails() {
    let heads = [
      "POST /command\r\nContent-Length: 0\r\n\r\n",
      "POST /command HTTP/2\r\nContent-Length: 0\r\n\r\n",
      "POST  /command HTTP/1.1\r\nContent-Length: 0\r\n\r\n",
      "POST /command HTTP/1.1\r\nNoColon\r\n\r\n",
      "POST /command HTTP/1.1\r\n: empty-name\r\n\r\n",
      "POST /command HTTP/1.1\r\nContent-Length: 0\r\n folded\r\n\r\n",
      "POST /command HTTP/1.1\r\nBad Name: x\r\nContent-Length: 0\r\n\r\n",
    ]
    for head in heads {
      XCTAssertEqual(parseFailure(Data(head.utf8))?.status, 400, head.debugDescription)
    }
  }

  func testHeaderValuesWithControlCharactersFail() {
    for value in ["a\rb", "a\nb", "a\u{0}b"] {
      let data = request(headers: authorized + [("X-Value", value), ("Content-Length", "2")], body: "{}")
      XCTAssertEqual(parseFailure(data)?.status, 400, value.debugDescription)
    }
  }

  func testHeadErrorsNeverEchoHeaderContent() throws {
    let secret = "s3cr3t-Tok3n-Value"
    func response(_ data: Data) throws -> String {
      let error = try XCTUnwrap(parseFailure(data), String(decoding: data, as: UTF8.self).debugDescription)
      XCTAssertEqual(error.status, 400, error.message)
      return String(decoding: AgentControlResponse.failure(error).serialized, as: UTF8.self)
    }
    let cases: [(header: String, name: String?)] = [
      ("Authorization: Bearer \(secret)\rmore", "Authorization"),
      ("Authorization: Bearer \(secret)\u{0}", "Authorization"),
      ("X-Value: \(secret)\nmore", "X-Value"),
      ("Authorization Bearer \(secret)", nil),
      ("Bad Name: Bearer \(secret)", nil),
      (": Bearer \(secret)", nil),
      (" \(secret)", nil),
    ]
    for (header, name) in cases {
      let text = try response(Data("POST /command HTTP/1.1\r\nHost: 127.0.0.1:\(port)\r\n\(header)\r\n\r\n".utf8))
      XCTAssertFalse(text.contains(secret), text)
      XCTAssertTrue(text.contains("Send "), text)
      if let name {
        XCTAssertTrue(text.contains("`\(name)`"), text)
      }
    }
    let length = try response(request(headers: authorized + [("Content-Length", secret)], body: ""))
    XCTAssertFalse(length.contains(secret), length)
    XCTAssertTrue(length.contains("Content-Length"), length)
  }

  func testHeaderValuesAreTrimmedOfSpacesAndTabsOnly() throws {
    let data = request(
      headers: authorized + [
        ("X-Padded", " \t padded \t"), ("X-Unicode", "\u{00A0}spaced\u{00A0}"), ("Content-Length", "2"),
      ],
      body: "{}"
    )
    let request = try XCTUnwrap(parsedRequest(data))
    XCTAssertEqual(request.header("x-padded"), "padded")
    XCTAssertEqual(request.header("x-unicode"), "\u{00A0}spaced\u{00A0}")
  }

  func testHeadFedByteByByteIsScannedOnce() {
    let padding = String(repeating: "a", count: 16 * 1024 - 200)
    let data = request(headers: authorized + [("X-Padding", padding), ("Content-Length", "0")], body: "")
    var reader = AgentControlRequestReader(port: port, token: token)
    for byte in data {
      _ = reader.append(Data([byte]))
    }
    XCTAssertGreaterThan(reader.scannedByteCount, 0)
    XCTAssertLessThanOrEqual(reader.scannedByteCount, data.count)
  }

  func testReadsStayWithinTheHeadLimitUntilTheHeadIsChecked() {
    var reader = AgentControlRequestReader(port: port, token: token)
    XCTAssertEqual(reader.nextReadLength, 16 * 1024)
    XCTAssertEqual(reader.append(Data("POST /command HTTP/1.1\r\n".utf8)), .needsMoreData)
    XCTAssertEqual(reader.nextReadLength, 16 * 1024 - 24)
    let rest = request(headers: authorized + [("Content-Length", "10")], body: "{\"a\"")
      .dropFirst("POST /command HTTP/1.1\r\n".utf8.count)
    XCTAssertEqual(reader.append(Data(rest)), .needsMoreData)
    XCTAssertEqual(reader.nextReadLength, 6)
  }

  func testRequestArrivesByteByByte() throws {
    let data = request(body: #"{"command":"tap","id":"inc-button"}"#)
    var reader = AgentControlRequestReader(port: port, token: token)
    for byte in data.dropLast() {
      XCTAssertEqual(reader.append(Data([byte])), .needsMoreData)
    }
    guard case .request(let request) = reader.append(Data([data[data.endIndex - 1]])) else {
      return XCTFail("Expected a complete request")
    }
    XCTAssertEqual(request.body, Data(#"{"command":"tap","id":"inc-button"}"#.utf8))
    XCTAssertEqual(request.header("authorization"), "Bearer \(token)")
  }

  func testEndOfHeadSplitAcrossChunksIsFound() throws {
    let data = request(body: "{}")
    let end = try XCTUnwrap(data.range(of: Data("\r\n\r\n".utf8))).lowerBound
    for split in (end + 1)...(end + 3) {
      var reader = AgentControlRequestReader(port: port, token: token)
      XCTAssertEqual(reader.append(data[..<split]), .needsMoreData)
      guard case .request = reader.append(data[split...]) else {
        return XCTFail("Expected a complete request with a split at \(split - end)")
      }
    }
  }

  // MARK: - Request checks

  func testChecksRunBeforeTheBodyArrives() {
    let pending = [("Content-Length", "100")]
    XCTAssertEqual(parseFailure(request("POST", "/x", headers: authorized + pending, body: ""))?.status, 404)
    XCTAssertEqual(
      parseFailure(request(headers: [("Host", "evil.example")] + pending, body: ""))?.code,
      "forbidden_host"
    )
    XCTAssertEqual(
      parseFailure(request(headers: [("Host", "127.0.0.1:\(port)")] + pending, body: ""))?.code,
      "unauthorized"
    )
  }

  func testTokenIsCheckedBeforeTheBodyFraming() {
    let host = ("Host", "127.0.0.1:\(port)")
    XCTAssertEqual(parseFailure(request(headers: [host], body: ""))?.code, "unauthorized")
    XCTAssertEqual(
      parseFailure(request(headers: [host, ("Content-Length", "\(1024 * 1024 + 1)")], body: ""))?.code,
      "unauthorized"
    )
    XCTAssertEqual(parseFailure(request(headers: [host, ("Content-Length", "abc")], body: ""))?.code, "unauthorized")
  }

  func testOtherPathsAreNotFound() {
    let headers = [("Host", "127.0.0.1:\(port)"), ("Authorization", "Bearer \(token)")]
    XCTAssertEqual(authorizationError(headers, path: "/")?.status, 404)
    XCTAssertEqual(authorizationError(headers, path: "/command/")?.status, 404)
    XCTAssertEqual(authorizationError(headers, path: "/command?x=1")?.status, 404)
    XCTAssertEqual(authorizationError(headers, method: "GET", path: "/status")?.status, 404)
  }

  func testOtherMethodsAreNotAllowed() {
    let headers = [("Host", "127.0.0.1:\(port)"), ("Authorization", "Bearer \(token)")]
    for method in ["GET", "PUT", "DELETE", "OPTIONS", "post"] {
      XCTAssertEqual(authorizationError(headers, method: method)?.status, 405, method)
    }
  }

  func testLoopbackHostsWithThePortAreAccepted() {
    for host in ["127.0.0.1:\(port)", "localhost:\(port)", "LocalHost:\(port)"] {
      XCTAssertNil(authorizationError([("Host", host), ("Authorization", "Bearer \(token)")]), host)
    }
  }

  func testOtherHostsAreRefused() {
    let hosts = [
      "evil.example:\(port)", "127.0.0.1", "localhost", "127.0.0.1:\(port + 1)", "[::1]:\(port)",
      "127.0.0.1:\(port).evil.example", "0.0.0.0:\(port)", "",
    ]
    for host in hosts {
      let error = authorizationError([("Host", host), ("Authorization", "Bearer \(token)")])
      XCTAssertEqual(error?.status, 403, host)
      XCTAssertEqual(error?.code, "forbidden_host", host)
    }
    XCTAssertEqual(authorizationError([("Authorization", "Bearer \(token)")])?.code, "forbidden_host")
  }

  func testAnyOriginIsRefused() {
    for origin in ["http://127.0.0.1:\(port)", "null", "https://evil.example", ""] {
      let error = authorizationError([
        ("Host", "127.0.0.1:\(port)"), ("Origin", origin), ("Authorization", "Bearer \(token)"),
      ])
      XCTAssertEqual(error?.status, 403, origin)
      XCTAssertEqual(error?.code, "forbidden_origin", origin)
    }
  }

  func testMissingOrWrongTokenIsUnauthorized() {
    let host = ("Host", "127.0.0.1:\(port)")
    let authorizations = [
      nil, "Bearer", "Bearer ", "Bearer wrong", "Basic \(token)", "\(token)", "Bearer \(token)x",
      "Bearer \(token.dropLast())", "Bearer  \(token)x",
    ]
    for authorization in authorizations {
      let headers = [host] + (authorization.map { [("Authorization", $0)] } ?? [])
      let error = authorizationError(headers)
      XCTAssertEqual(error?.status, 401, authorization ?? "no Authorization header")
      XCTAssertEqual(error?.code, "unauthorized", authorization ?? "no Authorization header")
    }
  }

  func testRightTokenIsAccepted() {
    XCTAssertNil(authorizationError([("Host", "127.0.0.1:\(port)"), ("Authorization", "Bearer \(token)")]))
  }

  func testTokenMustFollowBearerAndOneSpace() {
    let host = ("Host", "127.0.0.1:\(port)")
    for authorization in [
      "bearer \(token)", "BEARER \(token)", "Bearer\t\(token)", "Bearer  \(token)", "Bearer \t\(token)",
    ] {
      XCTAssertEqual(
        authorizationError([host, ("Authorization", authorization)])?.code,
        "unauthorized",
        authorization.debugDescription
      )
    }
  }

  func testChecksRunInOrder() {
    // Each request fails every check after the one it is expected to fail on.
    XCTAssertEqual(
      authorizationError([("Host", "evil.example"), ("Origin", "null")], method: "GET", path: "/x")?.status,
      404
    )
    XCTAssertEqual(authorizationError([("Host", "evil.example"), ("Origin", "null")], method: "GET")?.status, 405)
    XCTAssertEqual(authorizationError([("Host", "evil.example"), ("Origin", "null")])?.code, "forbidden_host")
    XCTAssertEqual(authorizationError([("Host", "127.0.0.1:\(port)"), ("Origin", "null")])?.code, "forbidden_origin")
    XCTAssertEqual(authorizationError([("Host", "127.0.0.1:\(port)")])?.code, "unauthorized")
  }

  func testTokensCompareByEveryByte() {
    XCTAssertTrue(AgentControlRequest.constantTimeEquals(Array("abc".utf8), Array("abc".utf8)))
    XCTAssertFalse(AgentControlRequest.constantTimeEquals(Array("abc".utf8), Array("abd".utf8)))
    XCTAssertFalse(AgentControlRequest.constantTimeEquals(Array("abc".utf8), Array("ab".utf8)))
    XCTAssertFalse(AgentControlRequest.constantTimeEquals(Array("abc".utf8), Array("abcd".utf8)))
    XCTAssertFalse(AgentControlRequest.constantTimeEquals(Array("abc".utf8), []))
  }

  // MARK: - Commands

  func testEachCommandDecodes() throws {
    XCTAssertEqual(try command(#"{"command":"status"}"#), .status)
    XCTAssertEqual(try command(#"{"command":"snapshot"}"#), .snapshot)
    XCTAssertEqual(try command(#"{"command":"tap","id":"inc-button"}"#), .tap(id: "inc-button"))
    XCTAssertEqual(
      try command(#"{"command":"fill","id":"name-input","text":"spike"}"#),
      .fill(id: "name-input", text: "spike")
    )
    XCTAssertEqual(try command(#"{"command":"fill","id":"name-input","text":""}"#), .fill(id: "name-input", text: ""))
    XCTAssertEqual(
      try command(#"{"command":"screenshot","method":"layer","afterScreenUpdates":true}"#),
      .screenshot(method: .layer, afterScreenUpdates: true)
    )
    XCTAssertEqual(
      try command(#"{"command":"screenshot","method":"draw","afterScreenUpdates":false}"#),
      .screenshot(method: .draw, afterScreenUpdates: false)
    )
  }

  func testScreenshotDefaultsToDrawWithoutWaiting() throws {
    XCTAssertEqual(try command(#"{"command":"screenshot"}"#), .screenshot(method: .draw, afterScreenUpdates: false))
  }

  func testUnknownFieldsAreIgnored() throws {
    XCTAssertEqual(try command(#"{"command":"tap","id":"a","extra":[1,2]}"#), .tap(id: "a"))
  }

  func testUnknownCommandFails() {
    let error = commandError(#"{"command":"swipe"}"#)
    XCTAssertEqual(error?.status, 400)
    XCTAssertEqual(error?.code, "unknown_command")
    XCTAssertTrue(error?.message.contains("swipe") == true, error?.message ?? "")
    XCTAssertTrue(error?.message.contains("screenshot") == true, error?.message ?? "")
  }

  func testMissingFieldsFail() {
    let cases = [
      (#"{}"#, "command"),
      (#"{"command":"tap"}"#, "id"),
      (#"{"command":"fill","text":"x"}"#, "id"),
      (#"{"command":"fill","id":"name-input"}"#, "text"),
    ]
    for (json, field) in cases {
      let error = commandError(json)
      XCTAssertEqual(error?.status, 400, json)
      XCTAssertEqual(error?.code, "missing_field", json)
      XCTAssertTrue(error?.message.contains("`\(field)`") == true, "\(json): \(error?.message ?? "")")
    }
  }

  func testInvalidFieldsFail() {
    let cases = [
      (#"{"command":7}"#, "command"),
      (#"{"command":"tap","id":""}"#, "id"),
      (#"{"command":"tap","id":3}"#, "id"),
      (#"{"command":"fill","id":"a","text":null}"#, "text"),
      (#"{"command":"screenshot","method":"metal"}"#, "method"),
      (#"{"command":"screenshot","afterScreenUpdates":"yes"}"#, "afterScreenUpdates"),
      (#"{"command":"screenshot","afterScreenUpdates":1}"#, "afterScreenUpdates"),
    ]
    for (json, field) in cases {
      let error = commandError(json)
      XCTAssertEqual(error?.status, 400, json)
      XCTAssertEqual(error?.code, "invalid_field", json)
      XCTAssertTrue(error?.message.contains("`\(field)`") == true, "\(json): \(error?.message ?? "")")
    }
  }

  func testPointCommandsDecode() throws {
    XCTAssertEqual(try command(#"{"command":"tapPoint","x":120.5,"y":300}"#), .tapPoint(x: 120.5, y: 300))
    XCTAssertEqual(try command(#"{"command":"tapPoint","x":-4,"y":1e2}"#), .tapPoint(x: -4, y: 100))
    XCTAssertEqual(
      try command(#"{"command":"fillPoint","x":201,"y":487.25,"text":"spike"}"#),
      .fillPoint(x: 201, y: 487.25, text: "spike")
    )
    XCTAssertEqual(try command(#"{"command":"fillPoint","x":0,"y":0,"text":""}"#), .fillPoint(x: 0, y: 0, text: ""))
  }

  func testPointCommandsNeedCoordinatesAndText() {
    let cases = [
      (#"{"command":"tapPoint","y":3}"#, "x"),
      (#"{"command":"tapPoint","x":3}"#, "y"),
      (#"{"command":"fillPoint","y":3,"text":"a"}"#, "x"),
      (#"{"command":"fillPoint","x":3,"text":"a"}"#, "y"),
      (#"{"command":"fillPoint","x":3,"y":3}"#, "text"),
    ]
    for (json, field) in cases {
      let error = commandError(json)
      XCTAssertEqual(error?.status, 400, json)
      XCTAssertEqual(error?.code, "missing_field", json)
      XCTAssertTrue(error?.message.contains("`\(field)`") == true, "\(json): \(error?.message ?? "")")
    }
  }

  func testPointCommandsRefuseCoordinatesThatAreNotFiniteNumbers() {
    let cases = [
      (#"{"command":"tapPoint","x":"120","y":3}"#, "x"),
      (#"{"command":"tapPoint","x":3,"y":null}"#, "y"),
      (#"{"command":"tapPoint","x":true,"y":3}"#, "x"),
      (#"{"command":"tapPoint","x":3,"y":[3]}"#, "y"),
      // JSONSerialization reads -1e999 as -infinity.
      (#"{"command":"tapPoint","x":-1e999,"y":3}"#, "x"),
      (#"{"command":"fillPoint","x":3,"y":-1e999,"text":"a"}"#, "y"),
      (#"{"command":"fillPoint","x":3,"y":3,"text":5}"#, "text"),
      (#"{"command":"fillPoint","x":3,"y":3,"text":null}"#, "text"),
    ]
    for (json, field) in cases {
      let error = commandError(json)
      XCTAssertEqual(error?.status, 400, json)
      XCTAssertEqual(error?.code, "invalid_field", json)
      XCTAssertTrue(error?.message.contains("`\(field)`") == true, "\(json): \(error?.message ?? "")")
    }
    for json in [#"{"command":"tapPoint","x":NaN,"y":3}"#, #"{"command":"tapPoint","x":1e999,"y":3}"#] {
      XCTAssertEqual(commandError(json)?.code, "invalid_json", json)
    }
  }

  func testCommandNamesListThePointCommands() {
    XCTAssertEqual(
      AgentControlCommand.names,
      [
        "status", "snapshot", "tap", "tapPoint", "fill", "fillPoint", "screenshot", "openProject", "scroll",
        "longPress", "focus", "type", "back",
      ]
    )
    let message = commandError(#"{"command":"swipe"}"#)?.message ?? ""
    XCTAssertTrue(message.contains("tapPoint") && message.contains("fillPoint"), message)
    XCTAssertTrue(message.contains("longPress") && message.contains("openProject"), message)
  }

  // MARK: - Project, gesture and keyboard commands

  func testProjectGestureAndKeyboardCommandsDecode() throws {
    XCTAssertEqual(
      try command(#"{"command":"openProject","path":"/Users/me/my-app"}"#),
      .openProject(path: "/Users/me/my-app")
    )
    XCTAssertEqual(
      try command(#"{"command":"scroll","x":200,"y":500.5,"direction":"down","amount":120}"#),
      .scroll(x: 200, y: 500.5, direction: .down, amount: 120)
    )
    for direction in AgentControlCommand.ScrollDirection.allCases {
      XCTAssertEqual(
        try command(#"{"command":"scroll","x":1,"y":2,"direction":"\#(direction.rawValue)","amount":0.5}"#),
        .scroll(x: 1, y: 2, direction: direction, amount: 0.5)
      )
    }
    XCTAssertEqual(
      try command(#"{"command":"longPress","x":10,"y":20,"durationMs":1500}"#),
      .longPress(x: 10, y: 20, durationMs: 1500)
    )
    XCTAssertEqual(
      try command(#"{"command":"longPress","x":10,"y":20,"durationMs":1}"#),
      .longPress(x: 10, y: 20, durationMs: 1)
    )
    XCTAssertEqual(
      try command(#"{"command":"longPress","x":10,"y":20,"durationMs":10000}"#),
      .longPress(x: 10, y: 20, durationMs: 10000)
    )
    XCTAssertEqual(try command(#"{"command":"focus","x":201,"y":487}"#), .focus(x: 201, y: 487))
    XCTAssertEqual(try command(#"{"command":"type","text":"héllo 👋"}"#), .type(text: "héllo 👋"))
    XCTAssertEqual(try command(#"{"command":"back"}"#), .back)
  }

  func testLongPressHoldsFor800MillisecondsByDefault() throws {
    XCTAssertEqual(try command(#"{"command":"longPress","x":10,"y":20}"#), .longPress(x: 10, y: 20, durationMs: 800))
  }

  func testProjectGestureAndKeyboardCommandsNeedTheirFields() {
    let cases = [
      (#"{"command":"openProject"}"#, "path"),
      (#"{"command":"scroll","y":1,"direction":"down","amount":10}"#, "x"),
      (#"{"command":"scroll","x":1,"direction":"down","amount":10}"#, "y"),
      (#"{"command":"scroll","x":1,"y":1,"amount":10}"#, "direction"),
      (#"{"command":"scroll","x":1,"y":1,"direction":"down"}"#, "amount"),
      (#"{"command":"longPress","y":1}"#, "x"),
      (#"{"command":"longPress","x":1}"#, "y"),
      (#"{"command":"focus","y":1}"#, "x"),
      (#"{"command":"focus","x":1}"#, "y"),
      (#"{"command":"type"}"#, "text"),
    ]
    for (json, field) in cases {
      let error = commandError(json)
      XCTAssertEqual(error?.status, 400, json)
      XCTAssertEqual(error?.code, "missing_field", json)
      XCTAssertTrue(error?.message.contains("`\(field)`") == true, "\(json): \(error?.message ?? "")")
    }
  }

  func testProjectGestureAndKeyboardCommandsRefuseInvalidFields() {
    let cases = [
      (#"{"command":"openProject","path":5}"#, "path"),
      (#"{"command":"openProject","path":null}"#, "path"),
      (#"{"command":"openProject","path":["/a"]}"#, "path"),
      (#"{"command":"scroll","x":"1","y":1,"direction":"down","amount":10}"#, "x"),
      (#"{"command":"scroll","x":1,"y":-1e999,"direction":"down","amount":10}"#, "y"),
      (#"{"command":"scroll","x":1,"y":1,"direction":"sideways","amount":10}"#, "direction"),
      (#"{"command":"scroll","x":1,"y":1,"direction":"Down","amount":10}"#, "direction"),
      (#"{"command":"scroll","x":1,"y":1,"direction":2,"amount":10}"#, "direction"),
      (#"{"command":"scroll","x":1,"y":1,"direction":"down","amount":0}"#, "amount"),
      (#"{"command":"scroll","x":1,"y":1,"direction":"down","amount":-5}"#, "amount"),
      (#"{"command":"scroll","x":1,"y":1,"direction":"down","amount":-1e999}"#, "amount"),
      (#"{"command":"scroll","x":1,"y":1,"direction":"down","amount":"10"}"#, "amount"),
      (#"{"command":"scroll","x":1,"y":1,"direction":"down","amount":true}"#, "amount"),
      (#"{"command":"longPress","x":-1e999,"y":1}"#, "x"),
      (#"{"command":"longPress","x":1,"y":null}"#, "y"),
      (#"{"command":"longPress","x":1,"y":1,"durationMs":0}"#, "durationMs"),
      (#"{"command":"longPress","x":1,"y":1,"durationMs":-800}"#, "durationMs"),
      (#"{"command":"longPress","x":1,"y":1,"durationMs":10001}"#, "durationMs"),
      (#"{"command":"longPress","x":1,"y":1,"durationMs":800.5}"#, "durationMs"),
      (#"{"command":"longPress","x":1,"y":1,"durationMs":"800"}"#, "durationMs"),
      (#"{"command":"longPress","x":1,"y":1,"durationMs":true}"#, "durationMs"),
      (#"{"command":"longPress","x":1,"y":1,"durationMs":null}"#, "durationMs"),
      (#"{"command":"focus","x":1,"y":-1e999}"#, "y"),
      (#"{"command":"focus","x":false,"y":1}"#, "x"),
      (#"{"command":"type","text":5}"#, "text"),
      (#"{"command":"type","text":null}"#, "text"),
    ]
    for (json, field) in cases {
      let error = commandError(json)
      XCTAssertEqual(error?.status, 400, json)
      XCTAssertEqual(error?.code, "invalid_field", json)
      XCTAssertTrue(error?.message.contains("`\(field)`") == true, "\(json): \(error?.message ?? "")")
    }
    XCTAssertEqual(
      commandError(#"{"command":"scroll","x":1,"y":1,"direction":"down","amount":1e999}"#)?.code,
      "invalid_json"
    )
  }

  // MARK: - Project folder

  func testProjectFolderMustBeAnAbsolutePath() {
    for path in ["", "my-app", "./my-app", "~/my-app"] {
      XCTAssertThrowsError(try AgentControlProject.resolvedFolder(path), path) { error in
        let error = error as? AgentControlError
        XCTAssertEqual(error?.status, 422, path)
        XCTAssertEqual(error?.code, "path_not_absolute", path)
        XCTAssertTrue(error?.message.contains("absolute") == true, error?.message ?? "")
      }
    }
  }

  func testProjectFolderMustExist() throws {
    let parent = try temporaryDirectory().deletingLastPathComponent()
    let missing = parent.appendingPathComponent("missing").path
    XCTAssertThrowsError(try AgentControlProject.resolvedFolder(missing)) { error in
      let error = error as? AgentControlError
      XCTAssertEqual(error?.status, 422)
      XCTAssertEqual(error?.code, "folder_not_found")
      XCTAssertTrue(error?.message.contains("`\(missing)`") == true, error?.message ?? "")
    }
    // A trailing space shows inside the quotes.
    let spaced = parent.appendingPathComponent("missing ").path
    XCTAssertThrowsError(try AgentControlProject.resolvedFolder(spaced)) { error in
      XCTAssertTrue((error as? AgentControlError)?.message.contains("`\(spaced)`") == true, "\(error)")
    }
  }

  func testProjectFolderMustBeAFolder() throws {
    let parent = try temporaryDirectory().deletingLastPathComponent()
    let file = parent.appendingPathComponent("package.json")
    XCTAssertTrue(FileManager.default.createFile(atPath: file.path, contents: Data("{}".utf8)))
    XCTAssertThrowsError(try AgentControlProject.resolvedFolder(file.path)) { error in
      let error = error as? AgentControlError
      XCTAssertEqual(error?.status, 422)
      XCTAssertEqual(error?.code, "not_a_folder")
    }
    // realpath refuses a file with a trailing slash itself, with ENOTDIR.
    XCTAssertThrowsError(try AgentControlProject.resolvedFolder(file.path + "/")) { error in
      XCTAssertEqual((error as? AgentControlError)?.status, 422)
    }
  }

  func testProjectFolderResolvesSymlinks() throws {
    let parent = try temporaryDirectory().deletingLastPathComponent()
    let folder = parent.appendingPathComponent("my-app")
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
    let link = parent.appendingPathComponent("link")
    try FileManager.default.createSymbolicLink(at: link, withDestinationURL: folder)
    let real = try XCTUnwrap(realpath(folder.path, nil).map { pointer in
      defer { free(pointer) }
      return String(cString: pointer)
    })
    XCTAssertEqual(try AgentControlProject.resolvedFolder(link.path), real)
    XCTAssertEqual(try AgentControlProject.resolvedFolder(folder.path + "/"), real)
    XCTAssertEqual(try AgentControlProject.resolvedFolder(parent.path + "/./my-app/../my-app"), real)
  }

  func testProjectFolderRefusesControlCharacters() {
    for path in ["/tmp/a\u{0}b", "/tmp/a\nb", "/tmp/\u{1b}[31m", "\u{0}", "/tmp/a\u{7f}"] {
      XCTAssertThrowsError(try AgentControlProject.resolvedFolder(path), path.debugDescription) { error in
        let error = error as? AgentControlError
        XCTAssertEqual(error?.status, 422, path.debugDescription)
        XCTAssertEqual(error?.code, "path_has_control_character", path.debugDescription)
        XCTAssertFalse(error?.message.contains("/tmp") ?? true, error?.message ?? "")
        XCTAssertTrue(error?.message.contains("control character") == true, error?.message ?? "")
      }
    }
    // A zero width joiner in an emoji is a format character, not a control character.
    XCTAssertThrowsError(try AgentControlProject.resolvedFolder("/nonexistent-\(UUID())/👨‍👩‍👧")) { error in
      XCTAssertEqual((error as? AgentControlError)?.code, "folder_not_found")
    }
  }

  // MARK: - Open in progress

  func testOpenProjectIsRefusedWhileAnOpenStartsOrLoads() throws {
    for state in [AgentControlProject.State.starting, .loading] {
      let project = AgentControlProject(path: "/a", state: state, error: nil)
      for (elapsed, remaining) in [(0.0, "130 s"), (129.0, "1 s"), (128.5, "2 s")] {
        let error = try XCTUnwrap(project.openRefusal(openedAt: 1000, now: 1000 + elapsed), "\(state) \(elapsed)")
        XCTAssertEqual(error.status, 409)
        XCTAssertEqual(error.code, "open_in_progress")
        for part in ["`\(state.rawValue)`", "Wait", "`loaded`", "`error`", "openProject", "about \(remaining)"] {
          XCTAssertTrue(error.message.contains(part), "\(part): \(error.message)")
        }
        XCTAssertTrue(error.message.contains("A person can also choose File > Close Folder"), error.message)
      }
    }
  }

  func testOpenProjectRunsAgain130SecondsAfterTheLastOpen() {
    for state in [AgentControlProject.State.starting, .loading] {
      let project = AgentControlProject(path: "/a", state: state, error: nil)
      XCTAssertNil(project.openRefusal(openedAt: 1000, now: 1130), "\(state)")
      XCTAssertNil(project.openRefusal(openedAt: 1000, now: 5000), "\(state)")
      // Opened from the menu, not by openProject.
      XCTAssertNil(project.openRefusal(openedAt: nil, now: 1000), "\(state)")
    }
  }

  func testOpenProjectIsRefusedWhileExpoGoChangesScreens() throws {
    for state in [AgentControlProject.State.none, .starting, .loading, .loaded, .error] {
      let project = AgentControlProject(path: "/a", state: state, error: nil)
      for openedAt in [nil, 0.0, 1000.0] {
        let error = try XCTUnwrap(
          project.openRefusal(openedAt: openedAt, now: 1000, isChangingScreens: true),
          "\(state) \(String(describing: openedAt))"
        )
        XCTAssertEqual(error.status, 409)
        XCTAssertEqual(error.code, "open_in_progress")
        XCTAssertEqual(
          error.message,
          "Expo Go did not run openProject, because it is still changing screens, which takes about 0.3 s. "
            + "Wait about 1 s, then send openProject again."
        )
      }
      XCTAssertNil(
        AgentControlProject(path: "/a", state: .loaded, error: nil).openRefusal(openedAt: 1000, now: 1000, isChangingScreens: false)
      )
    }
  }

  func testOpenProjectRunsWhenNoOpenIsInProgress() {
    for state in [AgentControlProject.State.none, .loaded, .error] {
      XCTAssertNil(AgentControlProject(path: "/a", state: state, error: nil).openRefusal(openedAt: 1000, now: 1000), "\(state)")
    }
    XCTAssertNil(AgentControlProject(path: nil, state: .none, error: nil).openRefusal(openedAt: 1000, now: 1000))
  }

  // MARK: - Project status

  func testProjectStatusWithoutAFolder() throws {
    let project = AgentControlProject(folder: nil, devServer: .starting, app: .loaded)
    XCTAssertEqual(project, AgentControlProject(path: nil, state: .none, error: nil))
    let json = try jsonObject(JSONEncoder().encode(project))
    XCTAssertEqual(Set(json.keys), ["path", "state", "error"])
    XCTAssertTrue(json["path"] is NSNull)
    XCTAssertEqual(json["state"] as? String, "none")
    XCTAssertTrue(json["error"] is NSNull)
  }

  func testProjectStatusFollowsTheDevServerThenTheApp() throws {
    let path = "/Users/me/my-app"
    let cases: [(AgentControlProject.DevServer, AgentControlProject.App?, AgentControlProject)] = [
      (.stopped, nil, AgentControlProject(path: path, state: .none, error: nil)),
      (.starting, nil, AgentControlProject(path: path, state: .starting, error: nil)),
      (.failed("Expo Go cannot find Node.js."), nil, AgentControlProject(path: path, state: .error, error: "Expo Go cannot find Node.js.")),
      (.running, nil, AgentControlProject(path: path, state: .loading, error: nil)),
      (.running, .loading, AgentControlProject(path: path, state: .loading, error: nil)),
      (.running, .loaded, AgentControlProject(path: path, state: .loaded, error: nil)),
      (.running, .failed("Unable to resolve module ./Missing."), AgentControlProject(path: path, state: .error, error: "Unable to resolve module ./Missing.")),
      // An app of an earlier run does not count while the dev server is not running.
      (.starting, .loaded, AgentControlProject(path: path, state: .starting, error: nil)),
    ]
    for (devServer, app, expected) in cases {
      XCTAssertEqual(AgentControlProject(folder: path, devServer: devServer, app: app), expected, "\(devServer), \(String(describing: app))")
    }
    let json = try jsonObject(JSONEncoder().encode(AgentControlProject(folder: path, devServer: .running, app: .loaded)))
    XCTAssertEqual(json["path"] as? String, path)
    XCTAssertEqual(json["state"] as? String, "loaded")
    XCTAssertTrue(json["error"] is NSNull)
  }

  func testProjectIsNotLoadedWhileExpoGoChangesScreens() {
    let path = "/a"
    let cases: [(AgentControlProject.DevServer, AgentControlProject.App?, AgentControlProject.State)] = [
      (.running, .loaded, .loading),
      (.running, .loading, .loading),
      (.running, nil, .loading),
      (.running, .failed("x"), .error),
      (.starting, nil, .starting),
      (.stopped, nil, .none),
    ]
    for (devServer, app, state) in cases {
      let project = AgentControlProject(folder: path, devServer: devServer, app: app, isChangingScreens: true)
      XCTAssertEqual(project.state, state, "\(devServer), \(String(describing: app))")
    }
    XCTAssertEqual(
      AgentControlProject(folder: path, devServer: .running, app: .loaded, isChangingScreens: false).state,
      .loaded
    )
  }

  func testProjectStatusExplainsAnAppErrorWithoutAMessage() {
    let project = AgentControlProject(folder: "/a", devServer: .running, app: .failed(nil))
    XCTAssertEqual(project.state, .error)
    let message = project.error ?? ""
    XCTAssertTrue(message.contains("could not load") && message.contains("openProject"), message)
  }

  func testProjectAppPrefersTheVisibleAppThenTheNewest() {
    let now = Date()
    let older = AgentControlProject.AppRecord(created: now.addingTimeInterval(-60), isVisible: false, app: .failed(nil))
    let newer = AgentControlProject.AppRecord(created: now.addingTimeInterval(-30), isVisible: false, app: .loading)
    let visible = AgentControlProject.AppRecord(created: now.addingTimeInterval(-90), isVisible: true, app: .loaded)
    XCTAssertNil(AgentControlProject.app(of: [], openedAt: nil))
    XCTAssertEqual(AgentControlProject.app(of: [older, newer], openedAt: nil), .loading)
    XCTAssertEqual(AgentControlProject.app(of: [older, newer, visible], openedAt: nil), .loaded)
  }

  func testProjectAppIgnoresAppsThatLoadedBeforeTheOpen() {
    let openedAt = Date()
    let before = AgentControlProject.AppRecord(created: openedAt.addingTimeInterval(-5), isVisible: true, app: .loaded)
    XCTAssertNil(AgentControlProject.app(of: [before], openedAt: openedAt))
    XCTAssertEqual(
      AgentControlProject(folder: "/a", devServer: .running, app: AgentControlProject.app(of: [before], openedAt: openedAt)).state,
      .loading
    )
    let reloading = AgentControlProject.AppRecord(created: openedAt, isVisible: false, app: .loading)
    XCTAssertEqual(AgentControlProject.app(of: [before, reloading], openedAt: openedAt), .loading)
    let reloaded = AgentControlProject.AppRecord(created: openedAt.addingTimeInterval(0.4), isVisible: true, app: .loaded)
    XCTAssertEqual(AgentControlProject.app(of: [before, reloaded], openedAt: openedAt), .loaded)
  }

  // MARK: - Tap on a text input

  func testTapOnATextInputPointsToFillAndType() {
    let error = AgentControlError.tapOnTextInput(type: "RCTUITextField", place: "at (201, 117)")
    XCTAssertEqual(error.status, 422)
    XCTAssertEqual(error.code, "not_supported")
    for part in ["RCTUITextField", "at (201, 117)", "`fill`", "`focus`", "`type`"] {
      XCTAssertTrue(error.message.contains(part), "\(part): \(error.message)")
    }
    XCTAssertFalse(error.message.contains("switch"), error.message)
  }

  func testTapReachesTheTextInputThatHoldsTheHitView() {
    typealias Candidate = AgentControlCommand.TapCandidate
    // The hit view is the input, or a view inside it, such as its text canvas.
    XCTAssertTrue(AgentControlCommand.tapReachesTextInput(from: [.editableTextInput, .other]))
    XCTAssertTrue(AgentControlCommand.tapReachesTextInput(from: [.other, .other, .editableTextInput, .other]))
    // A control inside the input that handles taps, such as a clear button, keeps its tap.
    XCTAssertFalse(AgentControlCommand.tapReachesTextInput(from: [.controlWithTapActions, .editableTextInput]))
    XCTAssertFalse(AgentControlCommand.tapReachesTextInput(from: [.other, .controlWithTapActions, .other]))
    XCTAssertFalse(AgentControlCommand.tapReachesTextInput(from: [.other, .other]))
    XCTAssertFalse(AgentControlCommand.tapReachesTextInput(from: [Candidate]()))
  }

  // MARK: - Touch held by a long press

  func testCommandsThatTouchAreRefusedWhileALongPressHolds() throws {
    let touching: [AgentControlCommand] = [
      .tap(id: "a"), .tapPoint(x: 1, y: 2), .longPress(x: 1, y: 2, durationMs: 800),
    ]
    for command in touching {
      let error = try XCTUnwrap(command.touchRefusal(heldUntil: 101.25, now: 100), "\(command)")
      XCTAssertEqual(error.status, 409)
      XCTAssertEqual(error.code, "touch_in_progress")
      for part in ["long press", "1250 ms", "Wait", "again"] {
        XCTAssertTrue(error.message.contains(part), "\(part): \(error.message)")
      }
    }
    XCTAssertTrue(
      AgentControlCommand.tapPoint(x: 1, y: 2).touchRefusal(heldUntil: 101, now: 100)?.message.contains("`tapPoint`") == true
    )
    XCTAssertEqual(try headLines(of: .failure(XCTUnwrap(touching[0].touchRefusal(heldUntil: 101, now: 100)))).first, "HTTP/1.1 409 Conflict")
  }

  func testCommandsWithoutATouchRunWhileALongPressHolds() {
    let others: [AgentControlCommand] = [
      .status, .snapshot, .fill(id: "a", text: "b"), .fillPoint(x: 1, y: 2, text: "b"),
      .screenshot(method: .draw, afterScreenUpdates: false), .openProject(path: "/a"),
      .scroll(x: 1, y: 2, direction: .down, amount: 10), .focus(x: 1, y: 2), .type(text: "a"), .back,
    ]
    for command in others {
      XCTAssertNil(command.touchRefusal(heldUntil: 101, now: 100), "\(command)")
    }
  }

  func testTouchesRunWithoutAHold() {
    XCTAssertNil(AgentControlCommand.tapPoint(x: 1, y: 2).touchRefusal(heldUntil: nil, now: 100))
  }

  func testAHoldPastItsEndStillRefusesUntilItsEndIsSent() throws {
    // The main queue can send the end late; the touch is held until then.
    let error = try XCTUnwrap(AgentControlCommand.tap(id: "a").touchRefusal(heldUntil: 99, now: 100))
    XCTAssertEqual(error.code, "touch_in_progress")
    XCTAssertTrue(error.message.contains("the long press is ending"), error.message)
    XCTAssertFalse(error.message.contains("0 ms"), error.message)
    for part in ["Wait", "again"] {
      XCTAssertTrue(error.message.contains(part), "\(part): \(error.message)")
    }
  }

  // MARK: - Scroll offsets

  func testScrollMovesTheContentTheWayAgentDeviceDoes() {
    let range = CGRect(x: 0, y: -20, width: 300, height: 1000)
    let start = CGPoint(x: 100, y: 100)
    XCTAssertEqual(AgentControlCommand.ScrollDirection.down.offset(from: start, by: 50, within: range), CGPoint(x: 100, y: 150))
    XCTAssertEqual(AgentControlCommand.ScrollDirection.up.offset(from: start, by: 50, within: range), CGPoint(x: 100, y: 50))
    XCTAssertEqual(AgentControlCommand.ScrollDirection.right.offset(from: start, by: 50, within: range), CGPoint(x: 150, y: 100))
    XCTAssertEqual(AgentControlCommand.ScrollDirection.left.offset(from: start, by: 50, within: range), CGPoint(x: 50, y: 100))
  }

  func testScrollStopsAtTheEndsOfTheContent() {
    let range = CGRect(x: 0, y: -20, width: 300, height: 1000)
    let start = CGPoint(x: 100, y: 100)
    XCTAssertEqual(AgentControlCommand.ScrollDirection.down.offset(from: start, by: 5000, within: range), CGPoint(x: 100, y: 980))
    XCTAssertEqual(AgentControlCommand.ScrollDirection.up.offset(from: start, by: 5000, within: range), CGPoint(x: 100, y: -20))
    XCTAssertEqual(AgentControlCommand.ScrollDirection.right.offset(from: start, by: 5000, within: range), CGPoint(x: 300, y: 100))
    XCTAssertEqual(AgentControlCommand.ScrollDirection.left.offset(from: start, by: 5000, within: range), CGPoint(x: 0, y: 100))
    let vertical = CGRect(x: 0, y: 0, width: 0, height: 400)
    XCTAssertEqual(AgentControlCommand.ScrollDirection.right.offset(from: .zero, by: 50, within: vertical), .zero)
  }

  func testScrollDirectionsKnowTheirAxis() {
    let vertical = CGRect(x: 0, y: 0, width: 0, height: 400)
    XCTAssertTrue(AgentControlCommand.ScrollDirection.down.canScroll(within: vertical))
    XCTAssertTrue(AgentControlCommand.ScrollDirection.up.canScroll(within: vertical))
    XCTAssertFalse(AgentControlCommand.ScrollDirection.left.canScroll(within: vertical))
    XCTAssertFalse(AgentControlCommand.ScrollDirection.right.canScroll(within: vertical))
  }

  // MARK: - Typed text

  func testTypedTextGoesAtTheCursor() {
    XCTAssertEqual(AgentControlCommand.text(inserting: "lo", into: "helworld", replacing: NSRange(location: 3, length: 0)), "helloworld")
    XCTAssertEqual(AgentControlCommand.text(inserting: "!", into: "hi", replacing: NSRange(location: 2, length: 0)), "hi!")
    XCTAssertEqual(AgentControlCommand.text(inserting: "o", into: "hello", replacing: NSRange(location: 1, length: 4)), "ho")
    // Ranges count UTF-16 code units, as UITextInput does.
    XCTAssertEqual(AgentControlCommand.text(inserting: "x", into: "👋a", replacing: NSRange(location: 2, length: 0)), "👋xa")
    XCTAssertEqual(AgentControlCommand.text(inserting: "x", into: "ab", replacing: NSRange(location: 9, length: 0)), "abx")
  }

  func testBodyThatIsNotAJSONObjectFails() {
    for json in ["", "not json", "[]", #""status""#, "{"] {
      let error = commandError(json)
      XCTAssertEqual(error?.status, 400, json)
      XCTAssertEqual(error?.code, "invalid_json", json)
    }
  }

  // MARK: - Responses

  func testSuccessResponse() throws {
    struct Payload: Encodable {
      let method: String
    }
    let response = AgentControlResponse.success(Payload(method: "react-native-touch"), milliseconds: 12.5)
    XCTAssertEqual(response.status, 200)
    let lines = try headLines(of: response)
    XCTAssertEqual(lines.first, "HTTP/1.1 200 OK")
    XCTAssertTrue(lines.contains("Content-Type: application/json; charset=utf-8"), "\(lines)")
    XCTAssertTrue(lines.contains("Content-Length: \(response.body.count)"), "\(lines)")
    XCTAssertTrue(lines.contains("Connection: close"), "\(lines)")
    let json = try jsonObject(response.body)
    XCTAssertEqual(Set(json.keys), ["ok", "data", "ms"])
    XCTAssertEqual(json["ok"] as? Bool, true)
    XCTAssertEqual((json["data"] as? [String: Any])?["method"] as? String, "react-native-touch")
    XCTAssertEqual(json["ms"] as? Double, 12.5)
  }

  func testFailureResponse() throws {
    let error = AgentControlError(status: 422, code: "element_not_found", message: "No view has the testID `x`.")
    let response = AgentControlResponse.failure(error)
    XCTAssertEqual(response.status, 422)
    let lines = try headLines(of: response)
    XCTAssertEqual(lines.first, "HTTP/1.1 422 Unprocessable Content")
    XCTAssertTrue(lines.contains("Content-Length: \(response.body.count)"), "\(lines)")
    XCTAssertTrue(lines.contains("Connection: close"), "\(lines)")
    let json = try jsonObject(response.body)
    XCTAssertEqual(Set(json.keys), ["ok", "error"])
    XCTAssertEqual(json["ok"] as? Bool, false)
    let body = try XCTUnwrap(json["error"] as? [String: Any])
    XCTAssertEqual(body["code"] as? String, "element_not_found")
    XCTAssertEqual(body["message"] as? String, "No view has the testID `x`.")
  }

  func testRefusalResponsesNameWhatIsExpected() throws {
    let methodLines = try headLines(
      of: .failure(AgentControlError(status: 405, code: "method_not_allowed", message: ""))
    )
    XCTAssertEqual(methodLines.first, "HTTP/1.1 405 Method Not Allowed")
    XCTAssertTrue(methodLines.contains("Allow: POST"), "\(methodLines)")
    let tokenLines = try headLines(of: .failure(AgentControlError(status: 401, code: "unauthorized", message: "")))
    XCTAssertEqual(tokenLines.first, "HTTP/1.1 401 Unauthorized")
    XCTAssertTrue(tokenLines.contains("WWW-Authenticate: Bearer"), "\(tokenLines)")
  }

  func testTimeoutAndBusyRefusals() throws {
    XCTAssertEqual(AgentControlError.requestTimeout.status, 408)
    XCTAssertEqual(AgentControlError.requestTimeout.code, "request_timeout")
    XCTAssertEqual(try headLines(of: .failure(.requestTimeout)).first, "HTTP/1.1 408 Request Timeout")
    XCTAssertEqual(AgentControlError.tooManyConnections.status, 503)
    XCTAssertEqual(AgentControlError.tooManyConnections.code, "too_many_connections")
    XCTAssertEqual(try headLines(of: .failure(.tooManyConnections)).first, "HTTP/1.1 503 Service Unavailable")
  }

  // MARK: - Snapshot nodes

  func testSnapshotNodeEncodesEveryKey() throws {
    let node = AgentControlNode(
      index: 3,
      parentIndex: nil,
      type: "RCTViewComponentView",
      identifier: "inc-button",
      label: nil,
      value: nil,
      frame: AgentControlNode.Frame(CGRect(x: 1.5, y: 2, width: 30, height: 40)),
      hidden: false,
      enabled: true,
      isAccessibilityElement: true
    )
    let json = try jsonObject(JSONEncoder().encode(node))
    XCTAssertEqual(
      Set(json.keys),
      [
        "index", "parentIndex", "type", "identifier", "label", "value", "frame", "hidden", "enabled",
        "isAccessibilityElement",
      ]
    )
    XCTAssertEqual(json["index"] as? Int, 3)
    XCTAssertTrue(json["parentIndex"] is NSNull)
    XCTAssertEqual(json["type"] as? String, "RCTViewComponentView")
    XCTAssertEqual(json["identifier"] as? String, "inc-button")
    XCTAssertTrue(json["label"] is NSNull)
    XCTAssertTrue(json["value"] is NSNull)
    XCTAssertEqual(json["hidden"] as? Bool, false)
    XCTAssertEqual(json["enabled"] as? Bool, true)
    XCTAssertEqual(json["isAccessibilityElement"] as? Bool, true)
    let frame = try XCTUnwrap(json["frame"] as? [String: Double])
    XCTAssertEqual(frame, ["x": 1.5, "y": 2, "w": 30, "h": 40])
  }

  func testSnapshotNodeEncodesItsParent() throws {
    let node = AgentControlNode(
      index: 4,
      parentIndex: 3,
      type: "UILabel",
      identifier: nil,
      label: "Count: 1",
      value: "1",
      frame: AgentControlNode.Frame(.zero),
      hidden: true,
      enabled: false,
      isAccessibilityElement: false
    )
    let json = try jsonObject(JSONEncoder().encode(node))
    XCTAssertEqual(json["parentIndex"] as? Int, 3)
    XCTAssertEqual(json["label"] as? String, "Count: 1")
    XCTAssertEqual(json["value"] as? String, "1")
    XCTAssertTrue(json["identifier"] is NSNull)
  }

  // MARK: - Token and endpoint file

  func testTokensAreLongRandomAndURLSafe() throws {
    let first = try AgentControlEndpoint.makeToken()
    let second = try AgentControlEndpoint.makeToken()
    XCTAssertEqual(first.count, 43)
    XCTAssertNotEqual(first, second)
    let alphabet = Set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_")
    XCTAssertTrue(first.allSatisfy(alphabet.contains), first)
  }

  private func temporaryDirectory() throws -> URL {
    let parent = FileManager.default.temporaryDirectory.appendingPathComponent("AgentControlTests-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
    addTeardownBlock {
      try? FileManager.default.removeItem(at: parent)
    }
    return parent.appendingPathComponent("Expo Go")
  }

  private func permissions(_ url: URL) throws -> Int {
    let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
    return try XCTUnwrap(attributes[.posixPermissions] as? Int)
  }

  func testEndpointFileIsPrivate() throws {
    let directory = try temporaryDirectory()
    let endpoint = AgentControlEndpoint(port: port, token: token, pid: 42)
    let file = try endpoint.write(toDirectory: directory)
    XCTAssertEqual(file, directory.appendingPathComponent("agent-control.json"))
    XCTAssertEqual(try permissions(directory), 0o700)
    XCTAssertEqual(try permissions(file), 0o600)
    XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directory.path), ["agent-control.json"])
    let json = try jsonObject(Data(contentsOf: file))
    XCTAssertEqual(Set(json.keys), ["port", "token", "pid"])
    XCTAssertEqual(json["port"] as? Int, Int(port))
    XCTAssertEqual(json["token"] as? String, token)
    XCTAssertEqual(json["pid"] as? Int, 42)
  }

  func testEndpointFileTightensAnExistingDirectoryAndReplacesAnOldFile() throws {
    let directory = try temporaryDirectory()
    try FileManager.default.createDirectory(
      at: directory,
      withIntermediateDirectories: false,
      attributes: [.posixPermissions: 0o755]
    )
    let oldFile = directory.appendingPathComponent("agent-control.json")
    FileManager.default.createFile(
      atPath: oldFile.path,
      contents: Data("old".utf8),
      attributes: [.posixPermissions: 0o644]
    )
    let file = try AgentControlEndpoint(port: port, token: token, pid: 42).write(toDirectory: directory)
    XCTAssertEqual(try permissions(directory), 0o700)
    XCTAssertEqual(try permissions(file), 0o600)
    XCTAssertEqual(try jsonObject(Data(contentsOf: file))["token"] as? String, token)
  }

  func testEndpointFileIsRemovedOnlyByItsProcess() throws {
    let directory = try temporaryDirectory()
    let file = try AgentControlEndpoint(port: port, token: token, pid: 42).write(toDirectory: directory)
    AgentControlEndpoint.remove(fromDirectory: directory, pid: 43)
    XCTAssertTrue(FileManager.default.fileExists(atPath: file.path))
    AgentControlEndpoint.remove(fromDirectory: directory, pid: 42)
    XCTAssertFalse(FileManager.default.fileExists(atPath: file.path))
    XCTAssertTrue(FileManager.default.fileExists(atPath: directory.path))
  }

  func testFolderThatIsASymlinkIsRefused() throws {
    let directory = try temporaryDirectory()
    let elsewhere = directory.deletingLastPathComponent().appendingPathComponent("elsewhere")
    try FileManager.default.createDirectory(at: elsewhere, withIntermediateDirectories: false)
    try FileManager.default.createSymbolicLink(at: directory, withDestinationURL: elsewhere)
    XCTAssertThrowsError(try AgentControlEndpoint(port: port, token: token, pid: 42).write(toDirectory: directory))
    XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: elsewhere.path), [])
  }

  func testMissingParentFolderIsNamed() throws {
    let parent = try temporaryDirectory().appendingPathComponent("missing")
    let directory = parent.appendingPathComponent("Expo Go")
    XCTAssertThrowsError(try AgentControlEndpoint(port: port, token: token, pid: 42).write(toDirectory: directory)) {
      let message = $0.localizedDescription
      XCTAssertTrue(message.contains("parent folder") && message.contains(parent.path), message)
    }
  }

  func testFolderThatIsAFileIsRefused() throws {
    let directory = try temporaryDirectory()
    FileManager.default.createFile(atPath: directory.path, contents: Data())
    XCTAssertThrowsError(try AgentControlEndpoint(port: port, token: token, pid: 42).write(toDirectory: directory))
  }

  func testFileThatIsASymlinkIsReplacedWithoutFollowingIt() throws {
    let directory = try temporaryDirectory()
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
    let target = directory.deletingLastPathComponent().appendingPathComponent("target.json")
    FileManager.default.createFile(atPath: target.path, contents: Data("untouched".utf8))
    let link = directory.appendingPathComponent("agent-control.json")
    try FileManager.default.createSymbolicLink(at: link, withDestinationURL: target)
    let file = try AgentControlEndpoint(port: port, token: token, pid: 42).write(toDirectory: directory)
    XCTAssertEqual(try Data(contentsOf: target), Data("untouched".utf8))
    let type = try FileManager.default.attributesOfItem(atPath: file.path)[.type] as? FileAttributeType
    XCTAssertEqual(type, .typeRegular)
    XCTAssertEqual(try permissions(file), 0o600)
  }

  func testFileBehindASymlinkIsNotRemoved() throws {
    let directory = try temporaryDirectory()
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
    let target = directory.deletingLastPathComponent().appendingPathComponent("target.json")
    let content = try JSONEncoder().encode(AgentControlEndpoint(port: port, token: token, pid: 42))
    FileManager.default.createFile(atPath: target.path, contents: content)
    let link = directory.appendingPathComponent("agent-control.json")
    try FileManager.default.createSymbolicLink(at: link, withDestinationURL: target)
    AgentControlEndpoint.remove(fromDirectory: directory, pid: 42)
    XCTAssertEqual(try Data(contentsOf: target), content)
    XCTAssertNotNil(try? FileManager.default.destinationOfSymbolicLink(atPath: link.path))
  }

  private func hasExtendedACL(_ url: URL, file: StaticString = #filePath, line: UInt = #line) -> Bool {
    guard let acl = acl_get_file(url.path, ACL_TYPE_EXTENDED) else {
      let code = errno
      // ENOENT is how acl_get_file reports no extended ACL; any other errno is a failed lookup.
      XCTAssertEqual(code, ENOENT, "acl_get_file failed: \(String(cString: strerror(code)))", file: file, line: line)
      return false
    }
    acl_free(UnsafeMutableRawPointer(acl))
    return true
  }

  func testExtendedACLsAreRemoved() throws {
    let directory = try temporaryDirectory()
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
    let inheritedRead =
      "!#acl 1\ngroup:ABCDEFAB-CDEF-ABCD-EFAB-CDEF0000000C:everyone:12:allow,file_inherit,directory_inherit:read\n"
    let acl = try XCTUnwrap(acl_from_text(inheritedRead))
    XCTAssertEqual(acl_set_file(directory.path, ACL_TYPE_EXTENDED, acl), 0)
    acl_free(UnsafeMutableRawPointer(acl))
    XCTAssertTrue(hasExtendedACL(directory))
    let file = try AgentControlEndpoint(port: port, token: token, pid: 42).write(toDirectory: directory)
    XCTAssertFalse(hasExtendedACL(directory))
    XCTAssertFalse(hasExtendedACL(file))
  }

  // MARK: - Extended ACL failures

  private func failingACL(lookup: @escaping (Int) -> AgentControlEndpoint.ExtendedACL.Lookup, removalError: Int32 = 0)
    -> AgentControlEndpoint.ExtendedACL
  {
    var calls = 0
    return AgentControlEndpoint.ExtendedACL(
      lookup: { _ in
        calls += 1
        return lookup(calls)
      },
      removeAll: { _ in removalError }
    )
  }

  private func assertWriteIsRefused(
    _ acl: AgentControlEndpoint.ExtendedACL,
    file: StaticString = #filePath,
    line: UInt = #line
  ) throws {
    let directory = try temporaryDirectory()
    XCTAssertThrowsError(
      try AgentControlEndpoint(port: port, token: token, pid: 42).write(toDirectory: directory, acl: acl),
      file: file,
      line: line
    )
    XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directory.path), [], file: file, line: line)
  }

  func testFailedACLLookupRefusesTheWrite() throws {
    try assertWriteIsRefused(failingACL(lookup: { _ in .failed(EIO) }))
  }

  func testFailedACLRemovalRefusesTheWrite() throws {
    try assertWriteIsRefused(failingACL(lookup: { _ in .present }, removalError: EPERM))
  }

  func testACLThatStaysAfterRemovalRefusesTheWrite() throws {
    try assertWriteIsRefused(failingACL(lookup: { _ in .present }))
  }

  // The lookups run in this order: the folder before and after it is restricted, then the file before
  // and after it is restricted.
  func testFailedACLLookupOnTheFileRefusesTheWrite() throws {
    try assertWriteIsRefused(failingACL(lookup: { call in call <= 2 ? .none : .failed(EIO) }))
  }

  func testACLFoundWhenTheRestrictedFolderIsCheckedRefusesTheWrite() throws {
    try assertWriteIsRefused(failingACL(lookup: { call in call == 2 ? .present : .none }))
  }

  func testACLFoundWhenTheRestrictedFileIsCheckedRefusesTheWrite() throws {
    try assertWriteIsRefused(failingACL(lookup: { call in call == 4 ? .present : .none }))
  }

  func testWriteLooksUpTheFolderAndTheFileTwice() throws {
    var calls = 0
    let acl = AgentControlEndpoint.ExtendedACL(
      lookup: { _ in
        calls += 1
        return .none
      },
      removeAll: { _ in 0 }
    )
    _ = try AgentControlEndpoint(port: port, token: token, pid: 42).write(
      toDirectory: try temporaryDirectory(),
      acl: acl
    )
    XCTAssertEqual(calls, 4)
  }

  // MARK: - Cleanup of other kinds of files

  func testCleanupLeavesAFIFOWithoutBlocking() throws {
    let directory = try temporaryDirectory()
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
    let fifo = directory.appendingPathComponent("agent-control.json")
    XCTAssertEqual(mkfifo(fifo.path, 0o600), 0)
    let done = expectation(description: "remove returns")
    DispatchQueue.global().async {
      AgentControlEndpoint.remove(fromDirectory: directory, pid: 42)
      done.fulfill()
    }
    wait(for: [done], timeout: 2)
    XCTAssertNotNil(try? FileManager.default.attributesOfItem(atPath: fifo.path))
  }

  func testCleanupLeavesAFileLargerThanAnEndpoint() throws {
    let directory = try temporaryDirectory()
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
    let file = directory.appendingPathComponent("agent-control.json")
    let content = #"{"port":1,"token":"t","pid":42}"# + String(repeating: " ", count: 4096)
    FileManager.default.createFile(atPath: file.path, contents: Data(content.utf8))
    AgentControlEndpoint.remove(fromDirectory: directory, pid: 42)
    XCTAssertTrue(FileManager.default.fileExists(atPath: file.path))
  }
}
#endif
