// Copyright 2026-present 650 Industries. All rights reserved.

import ImageIO
internal import SDWebImage

// SDWebImage defines no AVIF format. This is the value `SDWebImageAVIFCoder` uses for it.
private let avifImageFormat = SDImageFormat(rawValue: 15)

// An ImageIO without AVIF types of its own reads AVIF as HEIF, and reports animation properties in the HEICS dictionary.
private let animationDictionary: String = {
  let imageIOTypes = CGImageSourceCopyTypeIdentifiers() as? [String] ?? []
  let dictionary = imageIOTypes.contains("public.avis") ? kCGImagePropertyAVISDictionary : kCGImagePropertyHEICSDictionary
  return dictionary as String
}()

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

  override func decodedImage(with data: Data?, options: [SDImageCoderOption: Any]? = nil) -> UIImage? {
    if #available(iOS 18, tvOS 18, *) {
      return super.decodedImage(with: data, options: options)
    }
    return decodedImageScaledAfterDecoding(with: data, options: options)
  }

  // ImageIO before iOS 18 returns a blank thumbnail for a 10-bit AVIF image, so this decodes a still image at full size and then scales it.
  private func decodedImageScaledAfterDecoding(with data: Data?, options: [SDImageCoderOption: Any]?) -> UIImage? {
    guard let thumbnailSize = (options?[.decodeThumbnailPixelSize] as? NSValue)?.cgSizeValue, thumbnailSize.width > 0, thumbnailSize.height > 0 else {
      return super.decodedImage(with: data, options: options)
    }
    var fullSizeOptions = options
    fullSizeOptions?[.decodeThumbnailPixelSize] = nil

    guard let image = super.decodedImage(with: data, options: fullSizeOptions), image.images == nil else {
      return super.decodedImage(with: data, options: options)
    }
    let pixelSize = CGSize(width: image.size.width * image.scale, height: image.size.height * image.scale)
    let scaledSize = SDImageCoderHelper.scaledSize(
      withImageSize: pixelSize,
      scale: thumbnailSize,
      preserveAspectRatio: options?[.decodePreserveAspectRatio] as? Bool ?? true,
      shouldScaleUp: false
    )
    let scaledSizeInPoints = CGSize(width: scaledSize.width / image.scale, height: scaledSize.height / image.scale)

    guard scaledSize != pixelSize, let downscaledImage = image.sd_resizedImage(with: scaledSizeInPoints, scaleMode: .fill) else {
      return image
    }
    downscaledImage.sd_imageFormat = image.sd_imageFormat
    return downscaledImage
  }

  // ImageIO reports a different loop count for the same file from one iOS version to another.
  override var animatedImageLoopCount: UInt {
    return 0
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
    return animationDictionary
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
