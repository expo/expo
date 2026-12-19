import CryptoKit
import Foundation

extension Data {
  init?(hexEncoded: String) {
    let hex = hexEncoded.replacingOccurrences(of: "0x", with: "")
    // `UInt8(_:radix:)` accepts a leading sign, so check the characters before parsing the pairs.
    guard hex.count.isMultiple(of: 2), hex.allSatisfy({ $0.isASCII && $0.isHexDigit }) else {
      return nil
    }

    let chars = Array(hex)
    let bytes = stride(from: 0, to: chars.count, by: 2)
      .map { String(chars[$0]) + String(chars[$0 + 1]) }
      .compactMap { UInt8($0, radix: 16) }

    self.init(bytes)
  }

  func getEncoded(with encoding: DataEncoding) -> String {
    switch encoding {
    case .base64:
      self.base64EncodedString()
    case .hex:
      self.map { String(format: "%02hhx", $0) }.joined()
    }
  }

  func formatted(with format: DataFormat?) -> BinaryOutput {
    switch format {
    case .bytes, nil:
      return .bytes(self)
    case .base64:
      return .base64(self.base64EncodedString())
    }
  }
}

// The same limit as `getRandomBytes` has in `src/Crypto.ts`.
private let MAX_NONCE_LENGTH = 1024

extension AES.GCM.Nonce {
  init(ofSize size: Int) throws {
    guard size >= 0, size <= MAX_NONCE_LENGTH else {
      throw NonceGenerationFailedException(size)
    }
    var data = Data(count: size)
    let status = try data.withUnsafeMutableBytes { (ptr: UnsafeMutableRawBufferPointer) in
      guard let baseAddress = ptr.baseAddress else {
        throw NonceGenerationFailedException(size)
      }
      return SecRandomCopyBytes(kSecRandomDefault, size, baseAddress)
    }
    guard status == errSecSuccess else {
      throw NonceGenerationFailedException(size)
    }
    try self.init(data: data)
  }
}
