// Copyright 2026-present 650 Industries. All rights reserved.

import ImageIO
internal import SDWebImage

// The value `SDWebImageAVIFCoder` gives `SDImageFormatAVIF`.
private let avifImageFormat = SDImageFormat(rawValue: 15)

/**
 Decodes still and animated AVIF images with ImageIO.
 */
internal final class AVIFCoder: SDImageIOAnimatedCoder {
  nonisolated(unsafe) static let shared = AVIFCoder()

  override func canDecode(from data: Data?) -> Bool {
    guard let data, data.count >= 12 else {
      return false
    }
    let brand = String(data: data.dropFirst(4).prefix(8), encoding: .ascii)
    return brand == "ftypavif" || brand == "ftypavis"
  }

  override class var imageFormat: SDImageFormat {
    return avifImageFormat
  }

  override class var imageUTType: String {
    return "public.avif"
  }

  override class var animatedImageUTType: String {
    return "public.avis"
  }

  override class var dictionaryProperty: String {
    return kCGImagePropertyAVISDictionary as String
  }

  // ImageIO defines no AVIS constants for the keys below. The AVIS dictionary uses the HEICS keys.
  override class var unclampedDelayTimeProperty: String {
    return kCGImagePropertyHEICSUnclampedDelayTime as String
  }

  override class var delayTimeProperty: String {
    return kCGImagePropertyHEICSDelayTime as String
  }

  override class var loopCountProperty: String {
    return kCGImagePropertyHEICSLoopCount as String
  }

  override class var defaultLoopCount: UInt {
    return 0
  }
}
