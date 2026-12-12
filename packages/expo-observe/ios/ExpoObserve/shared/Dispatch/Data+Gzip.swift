// Copyright 2025-present 650 Industries. All rights reserved.

import Foundation
import zlib

extension Data {
  /// Compresses the data to the gzip format, for a request body sent with `Content-Encoding: gzip`.
  /// Returns `nil` when zlib fails.
  func gzipped() -> Data? {
    var stream = z_stream()
    // Adding 16 to the window bits makes zlib write a gzip header and trailer instead of zlib ones.
    let initResult = deflateInit2_(
      &stream,
      Z_DEFAULT_COMPRESSION,
      Z_DEFLATED,
      MAX_WBITS + 16,
      8,
      Z_DEFAULT_STRATEGY,
      ZLIB_VERSION,
      Int32(MemoryLayout<z_stream>.size)
    )
    guard initResult == Z_OK else {
      return nil
    }
    defer { deflateEnd(&stream) }

    // `deflateBound` includes the gzip header and trailer, so one `Z_FINISH` call writes everything.
    var output = Data(count: Int(deflateBound(&stream, uLong(count))))
    let result = withUnsafeBytes { input in
      output.withUnsafeMutableBytes { buffer in
        stream.next_in = UnsafeMutablePointer(mutating: input.bindMemory(to: Bytef.self).baseAddress)
        stream.avail_in = uInt(input.count)
        stream.next_out = buffer.bindMemory(to: Bytef.self).baseAddress
        stream.avail_out = uInt(buffer.count)
        return deflate(&stream, Z_FINISH)
      }
    }
    guard result == Z_STREAM_END else {
      return nil
    }
    output.count = Int(stream.total_out)
    return output
  }
}
