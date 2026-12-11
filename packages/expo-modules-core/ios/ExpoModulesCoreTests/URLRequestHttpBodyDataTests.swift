// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation
import Testing

@testable import ExpoModulesCore

/// Serves `body`, then answers every read with `endResult` while `hasBytesAvailable` stays true,
/// like AFNetworking's multipart body stream. Stops after `maxEndReads` so a reader that never ends still ends.
private final class EndlessBodyStream: InputStream {
  private let body: Data
  private let endResult: Int
  private let maxEndReads: Int
  private var offset = 0
  private(set) var endReads = 0

  init(body: Data, endResult: Int, maxEndReads: Int = 100) {
    self.body = body
    self.endResult = endResult
    self.maxEndReads = maxEndReads
    super.init(data: Data())
  }

  override var hasBytesAvailable: Bool {
    return endReads < maxEndReads
  }

  override func read(_ buffer: UnsafeMutablePointer<UInt8>, maxLength len: Int) -> Int {
    guard offset < body.count else {
      endReads += 1
      return endResult
    }
    let count = min(len, body.count - offset)
    body.copyBytes(to: buffer, from: offset..<(offset + count))
    offset += count
    return count
  }

  override func open() {}

  override func close() {}
}

@Suite("URLRequest.httpBodyData")
struct URLRequestHttpBodyDataTests {
  private let body = Data("field=value".utf8)

  private func request(with stream: InputStream) -> URLRequest {
    var request = URLRequest(url: URL(string: "https://example.com/upload")!)
    request.httpMethod = "POST"
    request.httpBodyStream = stream
    return request
  }

  @Test
  func `stops at the end of a body stream that still reports bytes available`() {
    let stream = EndlessBodyStream(body: body, endResult: 0)

    #expect(request(with: stream).httpBodyData() == body)
    #expect(stream.endReads == 1)
  }

  @Test
  func `returns nil when reading the body stream fails`() {
    let stream = EndlessBodyStream(body: body, endResult: -1)

    #expect(request(with: stream).httpBodyData() == nil)
    #expect(stream.endReads == 1)
  }
}
