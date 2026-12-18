// Copyright 2024-present 650 Industries. All rights reserved.

import CoreGraphics
import ExpoModulesCore
import ImageIO
import Photos
import UniformTypeIdentifiers

extension UTType {
  static var avif: UTType {
    UTType(importedAs: "public.avif")
  }
}

internal struct ImageUtils {
  static func readImageFrom(mediaInfo: MediaInfo, shouldReadCroppedImage: Bool) -> UIImage? {
    // ---------------------------------------------------------------------------
    // 1. Fast-path  (allowsEditing == true)
    // ---------------------------------------------------------------------------
    // When the user confirms a crop in the system UI, UIKit puts the final bitmap
    // – with the crop *and* the correct visual orientation already baked in –
    // under `UIImagePickerController.InfoKey.editedImage`.
    // Re-using that image means we don't have to:
    //   • translate `cropRect` into the sensor's coordinate space, nor
    //   • worry about EXIF orientation flags that differ across formats.
    // This single line therefore handles the vast majority of cases safely.
    if shouldReadCroppedImage, let systemCropped = mediaInfo[.editedImage] as? UIImage {
      return systemCropped.fixOrientation()
    }

    // ---------------------------------------------------------------------------
    // 2. Manual path  (no .editedImage available)
    // ---------------------------------------------------------------------------
    // Some edge-cases (older iOS versions, multi-selection via PHPicker, or
    // editing disabled) don't supply `.editedImage`.  In those cases we:
    //   a) pull `.originalImage`,
    //   b) apply `cropRect` *before* touching orientation, and
    //   c) call `fixOrientation()` once at the end to normalize the bitmap.
    guard let originalImage = mediaInfo[.originalImage] as? UIImage else {
      return nil
    }

    if shouldReadCroppedImage {
      guard let cropRect = mediaInfo[.cropRect] as? CGRect,
        let cropped = ImageUtils.crop(image: originalImage, to: cropRect) else {
        return nil
      }
      // Crop first (rect is defined in the original pixel space), then rotate.
      return cropped.fixOrientation()
    }

    // No editing – only remove any EXIF orientation so JavaScript consumers see
    // an upright image.
    return originalImage.fixOrientation()
  }

  static func crop(image: UIImage, to: CGRect) -> UIImage? {
    guard let cgImage = image.cgImage?.cropping(to: to) else {
      return nil
    }
    return UIImage(cgImage: cgImage, scale: image.scale, orientation: image.imageOrientation)
  }

  static func readDataAndFileExtension(
    image: UIImage,
    mediaInfo: MediaInfo,
    options: ImagePickerOptions
  ) throws -> (imageData: Data?, fileExtension: String) {
    // nil when an image is picked from camera
    let referenceUrl = mediaInfo[.referenceURL] as? URL

    switch referenceUrl?.absoluteString {
    case .some(let s) where s.contains("ext=PNG"):
      let data = image.pngData()
      return (data, ".png")

    case .some(let s) where s.contains("ext=WEBP"):
      if options.allowsEditing {
        // switch to png if editing
        let data = image.pngData()
        return (data, ".png")
      }
      return (nil, ".webp")

    case .some(let s) where s.contains("ext=BMP"):
      if options.allowsEditing {
        // switch to png if editing
        let data = image.pngData()
        return (data, ".png")
      }
      return (nil, ".bmp")

    case .some(let s) where s.contains("ext=GIF"):
      var rawData: Data?
      if let imgUrl = mediaInfo[.imageURL] as? URL {
        rawData = try? Data(contentsOf: imgUrl)
      }
      let inputData = rawData ?? image.jpegData(compressionQuality: options.quality)
      let metadata = mediaInfo[.mediaMetadata] as? [String: Any]
      let cropRect = options.allowsEditing ? mediaInfo[.cropRect] as? CGRect : nil
      let gifData = try processGifData(
        inputData: inputData,
        compressionQuality: options.quality,
        initialMetadata: metadata,
        cropRect: cropRect
      )
      return (gifData, ".gif")
    default:
      let data = image.jpegData(compressionQuality: options.quality)
      return (data, ".jpg")
    }
  }

  static func readDataAndFileExtension(
    image: UIImage,
    rawData: Data,
    typeIdentifier: String,
    options: ImagePickerOptions
  ) throws -> (imageData: Data?, fileExtension: String) {
    // The type of `rawData`, rather than the provider's first registered type, which may differ
    switch typeIdentifier {
    case UTType.bmp.identifier:
      if options.allowsEditing {
        // switch to png if editing
        let data = image.pngData()
        return (data, ".png")
      }
      return (rawData, ".bmp")
    case UTType.png.identifier:
      let data = image.pngData()
      return (data, ".png")
    case UTType.webP.identifier:
      if options.allowsEditing {
        // switch to png if editing
        let data = image.pngData()
        return (data, ".png")
      }
      return (rawData, ".webp")
    case UTType.gif.identifier:
      let gifData = try processGifData(
        inputData: rawData,
        compressionQuality: options.quality,
        initialMetadata: nil
      )
      return (gifData, ".gif")
    case UTType.heic.identifier:
      return (rawData, ".heic")
    case UTType.tiff.identifier:
      return (rawData, ".tiff")
    case UTType.avif.identifier:
      return (rawData, ".avif")
    default:
      // Only JPEG data can be returned as is in a `.jpg` file. Any other type is converted to JPEG,
      // e.g. an Apple ProRAW photo (a DNG, `com.adobe.raw-image`), which the photo picker never
      // transcodes, not even in the `.compatible` mode.
      guard UTType(typeIdentifier)?.conforms(to: .jpeg) == true else {
        let quality = options.conversionQuality ?? options.quality
        // Fails rather than returning the URI of a file it could not write
        guard
          let data = transcodeToJpeg(data: rawData, compressionQuality: quality)
            ?? image.jpegData(compressionQuality: quality)
        else {
          throw FailedToConvertImageException(typeIdentifier)
        }
        return (data, ".jpg")
      }
      if options.quality >= 1.0 {
        return (rawData, ".jpg")
      }
      let data = image.jpegData(compressionQuality: options.quality)
      return (data, ".jpg")
    }
  }

  /**
   Converts image data of any type ImageIO reads (e.g. RAW) to a JPEG of the same size, keeping its
   metadata and color profile. The orientation is applied to the pixels.
   The image is drawn as a thumbnail as large as the image: for an Apple ProRAW photo, ImageIO then
   renders it the way Photos shows it, with a fifth of the memory a full RAW decode takes
   (265 MB instead of 1.2 GB for a 20 MP photo).
   */
  static func transcodeToJpeg(data: Data, compressionQuality: Double) -> Data? {
    guard
      let source = CGImageSourceCreateWithData(data as CFData, nil),
      var properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let width = properties[kCGImagePropertyPixelWidth] as? Int,
      let height = properties[kCGImagePropertyPixelHeight] as? Int,
      let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: max(width, height)
      ] as CFDictionary)
    else {
      return nil
    }

    // The thumbnail is already upright
    properties[kCGImagePropertyOrientation] = CGImagePropertyOrientation.up.rawValue
    if var tiff = properties[kCGImagePropertyTIFFDictionary] as? [CFString: Any] {
      tiff[kCGImagePropertyTIFFOrientation] = CGImagePropertyOrientation.up.rawValue
      properties[kCGImagePropertyTIFFDictionary] = tiff
    }
    if var exif = properties[kCGImagePropertyExifDictionary] as? [CFString: Any] {
      exif[kCGImagePropertyExifPixelXDimension] = cgImage.width
      exif[kCGImagePropertyExifPixelYDimension] = cgImage.height
      properties[kCGImagePropertyExifDictionary] = exif
    }
    properties[kCGImageDestinationLossyCompressionQuality] = compressionQuality

    let output = NSMutableData()
    guard
      let destination = CGImageDestinationCreateWithData(
        output, UTType.jpeg.identifier as CFString, 1, nil)
    else {
      return nil
    }
    CGImageDestinationAddImage(destination, cgImage, properties as CFDictionary)
    guard CGImageDestinationFinalize(destination) else {
      return nil
    }
    return output as Data
  }

  static func write(imageData: Data?, to: URL) throws {
    do {
      try imageData?.write(to: to, options: [.atomic])
    } catch {
      throw FailedToWriteImageException()
        .causedBy(error)
    }
  }

  /**
   @returns `true` upon copying success and `false` otherwise
   */
  static func tryCopyingOriginalImageFrom(mediaInfo: MediaInfo, to: URL) -> Bool {
    guard let from = mediaInfo[.imageURL] as? URL else {
      return false
    }

    do {
      try FileManager.default.copyItem(atPath: from.path, toPath: to.path)
      return true
    } catch {
      return false
    }
  }

  /**
   Returns a base64-encoded JPEG representation of the image.
   When `tryReadingFile` is true, reads the file at `fileUrl`, decodes it into a `UIImage`,
   then re-encodes as JPEG so the result is always JPEG regardless of the source format.
   Otherwise uses the provided `UIImage` directly.
   */
  static func readJpegBase64From(
    image: UIImage,
    compressionQuality: Double,
    orFileUrl fileUrl: URL,
    tryReadingFile: Bool
  ) throws -> String? {
    if tryReadingFile {
      return try readJpegBase64From(fileUrl: fileUrl, compressionQuality: compressionQuality)
    }
    return try readJpegBase64From(image: image, compressionQuality: compressionQuality)
  }

  // Decodes the file at `fileUrl` and re-encodes it as JPEG, so base64 output is always JPEG
  // regardless of the source file's original format (e.g. HEIC, PNG).
  static func readJpegBase64From(fileUrl: URL, compressionQuality: Double) throws -> String? {
    let sourceImage: UIImage
    do {
      let data = try Data(contentsOf: fileUrl)
      guard let loaded = UIImage(data: data) else {
        throw FailedToReadImageDataException()
      }
      sourceImage = loaded
    } catch {
      throw FailedToReadImageDataException()
        .causedBy(error)
    }
    return try readJpegBase64From(image: sourceImage, compressionQuality: compressionQuality)
  }

  static func readJpegBase64From(image: UIImage, compressionQuality: Double) throws -> String? {
    guard let jpegData = image.jpegData(compressionQuality: compressionQuality) else {
      throw FailedToReadImageDataForBase64Exception()
    }
    return jpegData.base64EncodedString()
  }

  static func readExifFrom(mediaInfo: MediaInfo) async -> ExifInfo? {
    let metadata = mediaInfo[.mediaMetadata] as? [String: Any]

    if let metadata {
      return ImageUtils.readExifFrom(imageMetadata: metadata)
    }

    guard let imageUrl = mediaInfo[.referenceURL] as? URL else {
      log.error("Could not fetch metadata for image")
      return nil
    }

    let assets = PHAsset.fetchAssets(withALAssetURLs: [imageUrl], options: nil)

    guard let asset = assets.firstObject else {
      log.error("Could not fetch metadata for image '\(imageUrl.absoluteString)'.")
      return nil
    }

    let options = PHContentEditingInputRequestOptions()
    options.isNetworkAccessAllowed = true

    return await withCheckedContinuation { continuation in
      asset.requestContentEditingInput(with: options) { input, _ in
        guard let imageUrl = input?.fullSizeImageURL,
          let properties = CIImage(contentsOf: imageUrl)?.properties
        else {
          log.error("Could not fetch metadata for '\(imageUrl.absoluteString)'.")
          return continuation.resume(returning: nil)
        }
        let exif = ImageUtils.readExifFrom(imageMetadata: properties)
        return continuation.resume(returning: exif)
      }
    }
  }

  static func optionallyReadExifFrom(
    mediaInfo: MediaInfo,
    shouldReadExif: Bool,
    completion: @escaping (_ result: ExifInfo?) -> Void
  ) {
    if !shouldReadExif {
      return completion(nil)
    }

    let metadata = mediaInfo[.mediaMetadata] as? [String: Any]

    if let metadata {
      let exif = ImageUtils.readExifFrom(imageMetadata: metadata)
      return completion(exif)
    }

    guard let imageUrl = mediaInfo[.referenceURL] as? URL else {
      log.error("Could not fetch metadata for image")
      return completion(nil)
    }

    let assets = PHAsset.fetchAssets(withALAssetURLs: [imageUrl], options: nil)

    guard let asset = assets.firstObject else {
      log.error("Could not fetch metadata for image '\(imageUrl.absoluteString)'.")
      return completion(nil)
    }

    let options = PHContentEditingInputRequestOptions()
    options.isNetworkAccessAllowed = true
    asset.requestContentEditingInput(with: options) { input, _ in
      guard let imageUrl = input?.fullSizeImageURL,
        let properties = CIImage(contentsOf: imageUrl)?.properties
      else {
        log.error("Could not fetch metadata for '\(imageUrl.absoluteString)'.")
        return completion(nil)
      }
      let exif = ImageUtils.readExifFrom(imageMetadata: properties)
      return completion(exif)
    }
  }

  static func readExifFrom(data: Data) -> ExifInfo? {
    if let cgImageSource = CGImageSourceCreateWithData(data as CFData, nil) {
      if let properties = CGImageSourceCopyPropertiesAtIndex(cgImageSource, 0, nil)
        as? [String: Any] {
        return ImageUtils.readExifFrom(imageMetadata: properties)
      }
    }
    return nil
  }

  static func readExifFrom(imageMetadata: [String: Any]) -> ExifInfo {
    var exif: ExifInfo = imageMetadata[kCGImagePropertyExifDictionary as String] as? ExifInfo ?? [:]

    // Copy ["{GPS}"]["<tag>"] to ["GPS<tag>"]
    if let gps = imageMetadata[kCGImagePropertyGPSDictionary as String] as? [String: Any] {
      gps.forEach { key, value in
        exif["GPS\(key)"] = value
      }
    }

    if let tiff = imageMetadata[kCGImagePropertyTIFFDictionary as String] as? [String: Any] {
      // Inject tiff data (make, model, resolution...)
      exif.merge(tiff) { current, _ in current }
    }

    return exif
  }

  static func processGifData(
    inputData: Data?,
    compressionQuality: Double?,
    initialMetadata: [String: Any]?,
    cropRect: CGRect? = nil
  ) throws -> Data? {
    let quality = compressionQuality ?? MAXIMUM_QUALITY
    // for uncropped, maximum quality image we can just pass through the raw data
    if cropRect == nil && quality >= MAXIMUM_QUALITY {
      return inputData
    }

    guard let sourceData = inputData,
      let imageSource = CGImageSourceCreateWithData(sourceData as CFData, nil)
    else {
      throw FailedToReadImageException()
    }

    let gifProperties = CGImageSourceCopyProperties(imageSource, nil) as? [String: Any]
    let frameCount = CGImageSourceGetCount(imageSource)
    let destinationData = NSMutableData()

    guard let imageDestination = CGImageDestinationCreateWithData(destinationData, UTType.gif.identifier as CFString, frameCount, nil) else {
      throw FailedToCreateGifException()
    }

    let gifMetadata = initialMetadata ?? gifProperties
    CGImageDestinationSetProperties(imageDestination, gifMetadata as CFDictionary?)

    for frameIndex in 0..<frameCount {
      guard var cgImage = CGImageSourceCreateImageAtIndex(imageSource, frameIndex, nil) else {
        throw FailedToCreateGifException()
      }
      var frameProperties =
        CGImageSourceCopyPropertiesAtIndex(imageSource, frameIndex, nil) as? [String: Any] ?? [:]

      if let cropRect {
        cgImage = cgImage.cropping(to: cropRect) ?? cgImage
      }
      frameProperties[kCGImageDestinationLossyCompressionQuality as String] = quality
      CGImageDestinationAddImage(imageDestination, cgImage, frameProperties as CFDictionary)
    }

    if !CGImageDestinationFinalize(imageDestination) {
      throw FailedToExportGifException()
    }
    return destinationData as Data
  }

  /*
   * Extracts the visual dimensions from an image file, accounting for EXIF orientation.
   * This ensures portrait images return portrait dimensions (height > width).
   * @param url The file URL of the image to analyze
   * @return A CGSize containing the visual width and height, or nil if the dimensions cannot be determined
   */
  static func readVisualSizeFrom(url: URL) -> CGSize? {
    // Try to fetch the dimensions from the image metadata as this is the fastest way
    guard let imageSource = CGImageSourceCreateWithURL(url as CFURL, nil),
      let properties = CGImageSourceCopyPropertiesAtIndex(imageSource, 0, nil) as? [CFString: Any],
      let width = properties[kCGImagePropertyPixelWidth] as? CGFloat,
      let height = properties[kCGImagePropertyPixelHeight] as? CGFloat else {
      // Fallback: minimally decode the image using UIImage when metadata is not available
      if let img = UIImage(contentsOfFile: url.path) {
        return CGSize(width: img.size.width, height: img.size.height)
      }
      return nil
    }

    // Check EXIF orientation to determine if dimensions should be swapped
    let orientation = properties[kCGImagePropertyOrientation] as? Int ?? 1

    // Orientations 5,6,7,8 (left/right rotated) need dimension swapping
    if orientation >= 5 && orientation <= 8 {
      return CGSize(width: height, height: width) // Swap for portrait
    }

    // Keep as is for landscape
    return CGSize(width: width, height: height)
  }
}
