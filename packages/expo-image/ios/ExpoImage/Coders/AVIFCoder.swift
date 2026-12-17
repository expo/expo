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

private let imageIOEncodesAVIF = (CGImageDestinationCopyTypeIdentifiers() as? [String] ?? []).contains("public.avif")

internal final class AVIFCoder: SDImageIOAnimatedCoder {
  nonisolated(unsafe) static let shared = AVIFCoder()

  private var animatedImageOptions: [SDImageCoderOption: Any]?
  #if targetEnvironment(simulator)
  private let hdrCoderLock = NSLock()
  private var hdrCoder: AVIFCoder?
  #endif

  override init() {
    super.init()
  }

  required init(incrementalWithOptions options: [SDImageCoderOption: Any]? = nil) {
    super.init(incrementalWithOptions: options)
  }

  required init?(animatedImageData data: Data?, options: [SDImageCoderOption: Any]? = nil) {
    animatedImageOptions = options
    super.init(animatedImageData: data, options: AVIFCoder.scalesAfterDecoding ? AVIFCoder.optionsDecodingAtFullSize(options) : options)
  }

  override func canDecode(from data: Data?) -> Bool {
    guard let data, data.count >= 12 else {
      return false
    }
    let brand = String(data: data.dropFirst(4).prefix(8), encoding: .ascii)
    return brand == "ftypavif" || brand == "ftypavis"
  }

  override func canIncrementalDecode(from data: Data?) -> Bool {
    return canDecode(from: data)
  }

  override func canEncode(to format: SDImageFormat) -> Bool {
    return format == avifImageFormat && imageIOEncodesAVIF
  }

  override func decodedImage(with data: Data?, options: [SDImageCoderOption: Any]? = nil) -> UIImage? {
    let shouldScaleAfterDecoding = AVIFCoder.scalesAfterDecoding && isStillImage(data, options: options)
    let decodeOptions = shouldScaleAfterDecoding ? AVIFCoder.optionsDecodingAtFullSize(options) : options
    var image = super.decodedImage(with: data, options: decodeOptions)

    #if targetEnvironment(simulator)
    if isMissingSDRConversion(image, options: decodeOptions) {
      image = super.decodedImage(with: data, options: optionsDecodingToHDR(decodeOptions)).flatMap(convertedToSDR) ?? image
    }
    #endif

    if shouldScaleAfterDecoding {
      return image.map { scaledToThumbnailSize($0, options: options) }
    }
    return image
  }

  override func animatedImageFrame(at index: UInt) -> UIImage? {
    let frame = super.animatedImageFrame(at: index)

    #if targetEnvironment(simulator)
    if isMissingSDRConversion(frame, options: animatedImageOptions) {
      if let sdrFrame = simulatorHDRCoder()?.animatedImageFrame(at: index).flatMap(convertedToSDR) {
        return sdrFrame
      }
    }
    #endif

    if AVIFCoder.scalesAfterDecoding {
      return frame.map { scaledToThumbnailSize($0, options: animatedImageOptions) }
    }
    return frame
  }

  #if targetEnvironment(simulator)
  private func simulatorHDRCoder() -> AVIFCoder? {
    hdrCoderLock.lock()
    defer { hdrCoderLock.unlock() }
    if let hdrCoder {
      return hdrCoder
    }
    let coder = AVIFCoder(animatedImageData: animatedImageData, options: optionsDecodingToHDR(animatedImageOptions))
    hdrCoder = coder
    return coder
  }

  // ImageIO in the iOS Simulator returns black pixels, still tagged as HDR, when asked to decode an HDR image to SDR.
  private func isMissingSDRConversion(_ image: UIImage?, options: [SDImageCoderOption: Any]?) -> Bool {
    guard let cgImage = image?.cgImage else {
      return false
    }
    let decodesToHDR = options?[.decodeToHDR] as? Bool ?? false
    return !decodesToHDR && SDImageCoderHelper.cgImageIsHDR(cgImage)
  }

  private func optionsDecodingToHDR(_ options: [SDImageCoderOption: Any]?) -> [SDImageCoderOption: Any] {
    var hdrOptions = options ?? [:]
    hdrOptions[.decodeToHDR] = true
    return hdrOptions
  }

  // `SDImageCoderHelper.cgImageCreateDecoded` can wait on the main thread through UIKit, so a decode thread draws into its own context.
  private func convertedToSDR(_ image: UIImage) -> UIImage? {
    guard
      let cgImage = image.cgImage,
      let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
      let context = CGContext(
        data: nil,
        width: cgImage.width,
        height: cgImage.height,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
      )
    else {
      return nil
    }
    context.draw(cgImage, in: CGRect(x: 0, y: 0, width: cgImage.width, height: cgImage.height))
    guard let sdrCGImage = context.makeImage() else {
      return nil
    }
    let sdrImage = UIImage(cgImage: sdrCGImage, scale: image.scale, orientation: image.imageOrientation)
    sdrImage.sd_imageFormat = image.sd_imageFormat
    return sdrImage
  }
  #endif

  // ImageIO before iOS 18 returns a blank thumbnail for a 10-bit AVIF image. On those versions, an image is decoded at full size and then scaled.
  private static var scalesAfterDecoding: Bool {
    if #available(iOS 18, tvOS 18, *) {
      return false
    }
    return true
  }

  private static func optionsDecodingAtFullSize(_ options: [SDImageCoderOption: Any]?) -> [SDImageCoderOption: Any]? {
    var fullSizeOptions = options
    fullSizeOptions?[.decodeThumbnailPixelSize] = nil
    return fullSizeOptions
  }

  private func isStillImage(_ data: Data?, options: [SDImageCoderOption: Any]?) -> Bool {
    if options?[.decodeFirstFrameOnly] as? Bool == true {
      return true
    }
    guard let data, let source = CGImageSourceCreateWithData(data as CFData, nil) else {
      return false
    }
    return CGImageSourceGetCount(source) <= 1
  }

  private func scaledToThumbnailSize(_ image: UIImage, options: [SDImageCoderOption: Any]?) -> UIImage {
    guard let thumbnailSize = (options?[.decodeThumbnailPixelSize] as? NSValue)?.cgSizeValue, thumbnailSize.width > 0, thumbnailSize.height > 0 else {
      return image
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
