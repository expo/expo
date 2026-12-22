import ExpoModulesJSI
import Testing

/// Compares `getString()` with the standard library's UTF-16 decoder for strings that the engine stores as
/// UTF-16. The comparison is byte for byte: `==` on strings would accept canonically equivalent text.
@Suite
@JavaScriptActor
struct StringTranscodingTests {
  let runtime = JavaScriptRuntime()

  @Test
  func `getString matches the standard library decoder for random UTF-16`() throws {
    var generator = SplitMix64(seed: 0x5EED)
    for _ in 0..<2_000 {
      let length = Int(generator.next() % 80)
      try expectDecodedLikeStandardLibrary(randomUnits(count: length, using: &generator))
    }
    for length in [511, 512, 1_000, 4_096] {
      try expectDecodedLikeStandardLibrary(randomUnits(count: length, using: &generator))
    }
  }

  @Test
  func `getString handles surrogates at the edges of 8-unit blocks`() throws {
    let pair: [UInt16] = [0xD83C, 0xDF89]
    let polish = Array("zażółć gęślą".utf16)
    for offset in 0..<17 {
      let prefix = Array(polish.prefix(offset))
      try expectDecodedLikeStandardLibrary(prefix + pair + polish)
      try expectDecodedLikeStandardLibrary(prefix + [0xD83C] + polish)
      try expectDecodedLikeStandardLibrary(prefix + [0xDF89] + polish)
      try expectDecodedLikeStandardLibrary(prefix + [0xDF89, 0xD83C] + polish)
      try expectDecodedLikeStandardLibrary(prefix + [0xD83C, 0xD83C, 0xDF89] + polish)
    }
  }

  @Test
  func `getString handles runs of surrogate pairs`() throws {
    let pairs = Array(String(repeating: "🎉😀𝄞", count: 8).utf16)
    let polish = Array("zażółć gęślą".utf16)
    for offset in 0..<17 {
      let prefix = Array(polish.prefix(offset))
      try expectDecodedLikeStandardLibrary(prefix + pairs)
      try expectDecodedLikeStandardLibrary(prefix + pairs + Array("a漢".utf16) + pairs)
      // An unpaired surrogate at each position of the run.
      for position in offset..<(offset + 18) {
        var units = prefix + pairs
        units.insert(0xD83D, at: position)
        try expectDecodedLikeStandardLibrary(units)
        units[position] = 0xDE00
        try expectDecodedLikeStandardLibrary(units)
      }
    }
  }

  @Test
  func `getString encodes the boundary code units`() throws {
    let boundaries: [UInt16] = [0x7F, 0x80, 0x7FF, 0x800, 0xFFF, 0x1000, 0xD7FF, 0xE000, 0xFFFD, 0xFFFF]
    for unit in boundaries {
      try expectDecodedLikeStandardLibrary([0x105] + Array(repeating: unit, count: 23))
      try expectDecodedLikeStandardLibrary(Array("abcdefg".utf16) + [unit] + Array("hijklmnopqrstuvw".utf16))
    }
  }

  private func expectDecodedLikeStandardLibrary(
    _ units: [UInt16],
    sourceLocation: SourceLocation = #_sourceLocation
  ) throws {
    let source = "String.fromCharCode.apply(null, [\(units.map(String.init).joined(separator: ","))])"
    let decoded = try runtime.eval(source).getString()
    let expected = String(decoding: units, as: UTF16.self)
    #expect(Array(decoded.utf8) == Array(expected.utf8), "\(units)", sourceLocation: sourceLocation)
  }

  /// Code units from every range the transcoder treats differently, so blocks of 8 units mix them.
  private func randomUnits(count: Int, using generator: inout SplitMix64) -> [UInt16] {
    var units: [UInt16] = []
    while units.count < count {
      switch generator.next() % 8 {
      case 0, 1:
        units.append(UInt16(generator.next() % 0x80))
      case 2, 3:
        units.append(UInt16(0x80 + generator.next() % 0x780))
      case 4:
        units.append(UInt16(0x800 + generator.next() % (0xD800 - 0x800)))
      case 5:
        units.append(UInt16(0xE000 + generator.next() % 0x2000))
      case 6:
        units.append(contentsOf: [UInt16(0xD800 + generator.next() % 0x400), UInt16(0xDC00 + generator.next() % 0x400)])
      default:
        units.append(UInt16(0xD800 + generator.next() % 0x800))
      }
    }
    return Array(units.prefix(count))
  }
}

/// A small seeded generator, so a failure can be repeated.
private struct SplitMix64 {
  var state: UInt64

  init(seed: UInt64) {
    state = seed
  }

  mutating func next() -> UInt64 {
    state &+= 0x9E37_79B9_7F4A_7C15
    var z = state
    z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
    z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
    return z ^ (z >> 31)
  }
}
