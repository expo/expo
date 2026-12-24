// Copyright 2026-present 650 Industries. All rights reserved.

import CoreText
import Testing
import UIKit

@testable import ExpoFont

@Suite("EmojiFallback")
struct EmojiFallbackTests {
  init() {
    EmojiFallback.install()
  }

  /// The PostScript name of the font that CoreText uses for the characters that the font does not have.
  func fallbackFontName(_ font: UIFont, for string: String) -> String {
    let fallback = CTFontCreateForString(
      font as CTFont,
      string as CFString,
      CFRange(location: 0, length: string.utf16.count)
    )
    return CTFontCopyPostScriptName(fallback) as String
  }

  @Test
  func `a font from UIFont(name:size:) falls back to the emoji font of the system font`() throws {
    let font = try #require(UIFont(name: "Courier", size: 15))
    #expect(fallbackFontName(font, for: "😀") == fallbackFontName(.systemFont(ofSize: 15), for: "😀"))
  }

  @Test
  func `emoji fall back to the emoji font of the system font`() throws {
    let font = try #require(UIFont(name: "Courier", size: 15))
    let emojiFont = fallbackFontName(.systemFont(ofSize: 15), for: "😀")
    // Menlo comes before the emoji font in the default fallback list of Courier and has ☕ and ♥.
    for string in ["😀", "☕", "⚡", "♥️", "1️⃣", "🇬🇧", "👩‍⚕️", "👍🏽"] {
      #expect(fallbackFontName(font, for: string) == emojiFont)
    }
  }

  @Test
  func `a font made from its descriptor keeps the emoji fallback`() throws {
    let font = try #require(UIFont(name: "Courier", size: 15))
    // React Native adds font features and variations to the descriptor of the font.
    let monospacedNumbers: [UIFontDescriptor.FeatureKey: Int] = [
      .type: kNumberSpacingType,
      .selector: kMonospacedNumbersSelector,
    ]
    let descriptor = font.fontDescriptor.addingAttributes([.featureSettings: [monospacedNumbers]])
    let derived = UIFont(descriptor: descriptor, size: 20)
    #expect(fallbackFontName(derived, for: "😀") == fallbackFontName(.systemFont(ofSize: 20), for: "😀"))
  }

  @Test
  func `the fallback for other characters does not change`() throws {
    let font = try #require(UIFont(name: "Courier", size: 15))
    let unchanged = CTFontCreateWithName("Courier" as CFString, 15, nil)
    // The emoji font also has these symbols, but they must keep their text glyphs.
    for string in ["漢", "ש", "ก", "↔", "♥", "▶", "♠", "☺", "☀", "✔", "⚠"] {
      #expect(fallbackFontName(font, for: string) == fallbackFontName(unchanged, for: string))
    }
  }
}
