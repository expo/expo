#if !os(macOS)
import CoreText
import ExpoModulesCore
import UIKit

/// Makes fonts fall back to the same emoji font as the system font.
///
/// A font without a cascade list falls back to the `AppleColorEmoji` font for emoji. The system font
/// falls back to the `.AppleColorEmojiUI` font, which has much smaller ascent and descent. With a
/// custom font, a line that contains an emoji is taller than the other lines. If the line height is
/// fixed, the baseline of that line moves up instead.
///
/// To prevent this, the fonts that `UIFont(name:size:)` returns get a cascade list that starts with
/// the emoji font of the system font. CoreText examines the cascade list before its default fallback
/// list, so the fallback for all other characters does not change.
internal enum EmojiFallback {
  static func install() {
    _ = swizzleFontWithNameOnce
  }

  /**
   The emoji font that the system font falls back to. Its size is not important, because CoreText
   gives a fallback font the size of the font that it replaces.
   */
  fileprivate static let cascadeList: [CTFontDescriptor] = {
    let emoji = "😀" as CFString
    let systemFont = UIFont.systemFont(ofSize: UIFont.systemFontSize)
    let emojiFont = CTFontCreateForString(
      systemFont as CTFont,
      emoji,
      CFRange(location: 0, length: CFStringGetLength(emoji))
    )
    return [CTFontCopyFontDescriptor(emojiFont)]
  }()

  fileprivate static let cache = NSCache<NSString, UIFont>()

  /**
   Call this when fonts are registered or unregistered, because a font name can then refer to
   a different font.
   */
  static func clearCache() {
    cache.removeAllObjects()
  }

  fileprivate static func withSystemEmojiFallback(_ font: UIFont) -> UIFont {
    if font.fontDescriptor.fontAttributes[.cascadeList] != nil {
      return font
    }
    let descriptor = font.fontDescriptor.addingAttributes([.cascadeList: cascadeList])
    return UIFont(descriptor: descriptor, size: font.pointSize)
  }
}

private let swizzleFontWithNameOnce: Void = {
  let originalMethod = class_getClassMethod(UIFont.self, NSSelectorFromString("fontWithName:size:"))
  let newMethod = class_getClassMethod(UIFont.self, #selector(UIFont._expo_font(withName:size:)))

  if let originalMethod, let newMethod {
    method_exchangeImplementations(originalMethod, newMethod)
  } else {
    log.error("expo-font is unable to swizzle `UIFont.init(name:size:)`")
  }
}()

extension UIFont {
  /**
   Returns the font with the given name and size, with the same emoji fallback as the system font.
   */
  @objc
  static dynamic func _expo_font(withName fontName: String, size fontSize: CGFloat) -> UIFont? {
    let key = "\(fontName)|\(fontSize)" as NSString
    if let font = EmojiFallback.cache.object(forKey: key) {
      return font
    }
    // Calls the original implementation, because the implementations are exchanged.
    guard let font = UIFont._expo_font(withName: fontName, size: fontSize) else {
      return nil
    }
    let result = EmojiFallback.withSystemEmojiFallback(font)
    EmojiFallback.cache.setObject(result, forKey: key)
    return result
  }
}
#endif
