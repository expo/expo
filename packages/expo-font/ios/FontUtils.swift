import CoreGraphics
import ExpoModulesCore
import Foundation

/**
 * Queries custom native font names from the Info.plist `UIAppFonts`.
 * We return this in JS from `getLoadedFonts()`. The JS api is mostly documented around font families, but this returns postScript names.
 * Returning families would probably be "more correct" but would break loading fonts at runtime:
 * loading e.g. Inter would succeed and then loading Inter-Bold would be skipped, both being the
 * Inter family.
 * For now, providing a postScript name as `fontFamily` style works because RN core is forgiving about this:  https://github.com/react/react-native/blob/v0.86.0/packages/react-native/ReactCommon/react/renderer/textlayoutmanager/platform/ios/react/renderer/textlayoutmanager/RCTFontUtils.mm#L359
 */
internal func queryCustomNativeFonts() -> [String] {
  // [0] Read from main bundle's Info.plist
  guard let fontFilePaths = Bundle.main.object(forInfoDictionaryKey: "UIAppFonts") as? [String] else {
    return []
  }

  // [1] Get font family names for each font file. A variable font file has one descriptor per named
  // instance of its variation axes, and they all share a family name, so the family names are
  // deduplicated to avoid looking up — and returning — the same family once per instance.
  var fontFamilyNames = [String]()

  for fontFilePath in fontFilePaths {
    guard let fontUrl = Bundle.main.url(forResource: fontFilePath, withExtension: nil),
      let fontDescriptors = CTFontManagerCreateFontDescriptorsFromURL(fontUrl as CFURL) as? [CTFontDescriptor] else {
      continue
    }
    for descriptor in fontDescriptors {
      guard let fontFamilyName = CTFontDescriptorCopyAttribute(descriptor, kCTFontFamilyNameAttribute) as? String else {
        continue
      }
      if !fontFamilyNames.contains(fontFamilyName) {
        fontFamilyNames.append(fontFamilyName)
      }
    }
  }

  // [2] Retrieve font names by family names
  return fontFamilyNames.flatMap { fontFamilyName in
  #if os(iOS) || os(tvOS)
    return UIFont.fontNames(forFamilyName: fontFamilyName)
  #elseif os(macOS)
    return NSFontManager.shared.availableMembers(ofFontFamily: fontFamilyName)?.compactMap { $0[0] as? String } ?? []
  #endif
  }
}

/**
 Returns the PostScript names to register an alias for, for the file at the given url.

 A variable font file exposes each of the named instances of its variation axes under its own
 PostScript name. RN walks every name the family reports and keeps the one
 whose weight is closest to the requested one, so a name it cannot see is a weight it cannot pick:
 https://github.com/react/react-native/blob/v0.86.0/packages/react-native/ReactCommon/react/renderer/textlayoutmanager/platform/ios/react/renderer/textlayoutmanager/RCTFontUtils.mm#L372-L386

 Every other file resolves to the single name of its default font, which leaves the alias behaving
 as it did before variable fonts were handled: ``UIFont/_expo_fontNames(forFamilyName:)`` looks that
 name up as a family name, so fonts registered elsewhere under the same family stay reachable
 through the alias.
 */
internal func postScriptNames(inFileAt url: CFURL, alias: String) throws -> [String] {
  guard let fontDescriptors = CTFontManagerCreateFontDescriptorsFromURL(url) as? [CTFontDescriptor] else {
    throw FontCreationFailedException(alias)
  }

  var postScriptNames = fontDescriptors.compactMap { descriptor in
    return CTFontDescriptorCopyAttribute(descriptor, kCTFontNameAttribute) as? String
  }

  if postScriptNames.isEmpty {
    throw FontNoPostScriptException(alias)
  }

  // ``CGFont`` reports the PostScript name of the file's default instance, which is the one to
  // move up front.
  let defaultPostScriptName = defaultInstancePostScriptName(url: url)

  let hasVariationAxes = fontDescriptors.contains { descriptor in
    let axes = CTFontDescriptorCopyAttribute(descriptor, kCTFontVariationAxesAttribute) as? [Any]
    return !(axes?.isEmpty ?? true)
  }

  if hasVariationAxes, postScriptNames.count > 1 {
    // RN falls back to the first name when no font matches the requested traits (e.g. an
    // italic style against a font with only upright instances) so the first name has to be the default weight:
    // https://github.com/react/react-native/blob/v0.86.0/packages/react-native/ReactCommon/react/renderer/textlayoutmanager/platform/ios/react/renderer/textlayoutmanager/RCTFontUtils.mm#L388-L393
    //
    // This assumes `CTFontManagerCreateFontDescriptorsFromURL` always returns a descriptor for
    // the axes' default location, carrying the name ``CGFont`` reports — undocumented CoreText
    // behavior. The warning below fires if that assumption ever fails.
    if let defaultPostScriptName,
      let defaultIndex = postScriptNames.firstIndex(of: defaultPostScriptName) {
      postScriptNames.remove(at: defaultIndex)
      postScriptNames.insert(defaultPostScriptName, at: 0)
    } else {
      log.warn("expo-font could not find the default instance of font file " +
        "'\((url as URL).lastPathComponent)' among its \(postScriptNames.count) named instances. " +
        "`fontWeight` may pick the wrong face for '\(alias)'.")
    }
    return postScriptNames
  }

  return [defaultPostScriptName ?? postScriptNames[0]]
}

internal func defaultInstancePostScriptName(url: CFURL) -> String? {
  return CGDataProvider(url: url).flatMap { CGFont($0)?.postScriptName as String? }
}

// `kCTFontWeightTrait` is 0.0 for regular, negative for lighter, positive for bolder.
internal func fontTraits(inFileAt url: CFURL) -> (isItalic: Bool, weightTrait: CGFloat)? {
  guard let fontDescriptors = CTFontManagerCreateFontDescriptorsFromURL(url) as? [CTFontDescriptor],
    !fontDescriptors.isEmpty else {
    return nil
  }

  let defaultPostScriptName = defaultInstancePostScriptName(url: url)
  let defaultDescriptor = defaultPostScriptName.flatMap { defaultName in
    fontDescriptors.first { descriptor in
      (CTFontDescriptorCopyAttribute(descriptor, kCTFontNameAttribute) as? String) == defaultName
    }
  }

  if defaultDescriptor == nil, fontDescriptors.count > 1 {
    log.warn("expo-font could not find the default instance of font file " +
      "'\((url as URL).lastPathComponent)' among its \(fontDescriptors.count) descriptors. " +
      "`fontWeight` may pick the wrong face for this family.")
  }

  let descriptor = defaultDescriptor ?? fontDescriptors[0]

  guard let traits = CTFontDescriptorCopyAttribute(descriptor, kCTFontTraitsAttribute) as? [String: Any] else {
    return nil
  }

  let symbolicTraits = (traits[kCTFontSymbolicTrait as String] as? NSNumber)?.uint32Value ?? 0
  let isItalic = symbolicTraits & CTFontSymbolicTraits.traitItalic.rawValue != 0
  let weightTrait = (traits[kCTFontWeightTrait as String] as? NSNumber)?.doubleValue ?? 0

  return (isItalic: isItalic, weightTrait: CGFloat(weightTrait))
}

/**
 Registers the given font to make it discoverable through font descriptor matching.
 Returns whether this URL owns a registration, rather than relying on a duplicate name at another URL.
 */
internal func registerFont(fontUrl: CFURL, fontFamilyAlias: String) throws -> Bool {
  #if !os(macOS)
  defer { EmojiFallback.clearCache() }
  #endif
  var error: Unmanaged<CFError>?

  if !CTFontManagerRegisterFontsForURL(fontUrl, .process, &error), let error = error?.takeRetainedValue() {
    let fontError = CTFontManagerError(rawValue: CFErrorGetCode(error))

    switch fontError {
    case .alreadyRegistered:
      return true
    case .duplicatedName:
      // The requested URL was not registered. A different URL still owns this font name.
      return false
    default:
      throw FontRegistrationFailedException(FontRegistrationErrorInfo(fontFamilyAlias: fontFamilyAlias, cfError: error, ctFontManagerError: fontError))
    }
  }
  return true
}

/**
 Unregisters the given font, so the app will no longer be able to render it.
 Returns a boolean indicating if the font is successfully unregistered after this function completes.
 */
internal func unregisterFont(url: CFURL) throws -> Bool {
  #if !os(macOS)
  defer { EmojiFallback.clearCache() }
  #endif
  var error: Unmanaged<CFError>?

  if !CTFontManagerUnregisterFontsForURL(url, .process, &error), let error = error?.takeRetainedValue() {
    if let ctFontManagerError = CTFontManagerError(rawValue: CFErrorGetCode(error as CFError)) {
      return switch ctFontManagerError {
      case .systemRequired, .inUse:
        false
      case .notRegistered:
        true
      default:
        throw UnregisteringFontFailedException(error)
      }
    }
  }
  return true
}
