import Foundation
import Testing
import zlib

@testable import ExpoObserve

@Suite("DispatchUtils.makeRequest")
struct DispatchUtilsRequestTests {
  private struct Payload: Codable, Equatable {
    let name: String
    let values: [Double]
  }

  @Test
  func `request body is gzip-compressed JSON`() throws {
    let payload = Payload(name: "expo.app_startup.tti", values: [1.5, 2.25, 3.125])

    let request = try DispatchUtils.makeRequest(
      to: URL(string: "https://o.expo.dev/project-id/v1/metrics")!,
      body: payload
    )

    #expect(request.value(forHTTPHeaderField: "Content-Encoding") == "gzip")
    let compressedBody = try #require(request.httpBody)
    let body = try #require(gunzip(compressedBody))
    // `JSONEncoder` does not keep the key order from one encode to the next, so compare the decoded value.
    #expect(try JSONDecoder().decode(Payload.self, from: body) == payload)
  }
}

/// Decompresses gzip data. zlib checks the gzip header and the CRC-32 and length in the trailer.
/// Returns `nil` for anything that is not complete gzip data, and for bytes after the trailer.
private func gunzip(_ data: Data) -> Data? {
  var stream = z_stream()
  guard inflateInit2_(&stream, MAX_WBITS + 16, ZLIB_VERSION, Int32(MemoryLayout<z_stream>.size)) == Z_OK
  else {
    return nil
  }
  defer { inflateEnd(&stream) }

  var output = Data()
  var chunk = [UInt8](repeating: 0, count: 4096)
  var status = Z_OK
  data.withUnsafeBytes { input in
    stream.next_in = UnsafeMutablePointer(mutating: input.bindMemory(to: Bytef.self).baseAddress)
    stream.avail_in = uInt(input.count)
    while status == Z_OK {
      chunk.withUnsafeMutableBufferPointer { buffer in
        stream.next_out = buffer.baseAddress
        stream.avail_out = uInt(buffer.count)
        status = inflate(&stream, Z_NO_FLUSH)
        output.append(buffer.baseAddress!, count: buffer.count - Int(stream.avail_out))
      }
    }
  }
  return status == Z_STREAM_END && stream.avail_in == 0 ? output : nil
}
