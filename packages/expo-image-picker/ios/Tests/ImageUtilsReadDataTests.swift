import Foundation
import ImageIO
import Testing
import UIKit
import UniformTypeIdentifiers

@testable import ExpoImagePicker

// The type an Apple ProRAW photo (a DNG) is registered with by the photo picker.
private let rawImageTypeIdentifier = "com.adobe.raw-image"

private let gpsLatitude = 48.8566

// A 4x2 image with a GPS latitude, encoded as `type`. ImageIO can't write a DNG, so the tests label
// TIFF data with the RAW type: only the type identifier decides how the data is handled.
private func makeImageData(type: UTType, orientation: CGImagePropertyOrientation = .up) throws -> Data {
  let format = UIGraphicsImageRendererFormat()
  format.scale = 1
  let size = CGSize(width: 4, height: 2)
  let image = UIGraphicsImageRenderer(size: size, format: format).image { context in
    UIColor.red.setFill()
    context.fill(CGRect(origin: .zero, size: size))
  }
  let cgImage = try #require(image.cgImage)

  let output = NSMutableData()
  let destination = try #require(
    CGImageDestinationCreateWithData(output, type.identifier as CFString, 1, nil)
  )
  let properties: [CFString: Any] = [
    kCGImagePropertyOrientation: orientation.rawValue,
    kCGImagePropertyGPSDictionary: [
      kCGImagePropertyGPSLatitude: gpsLatitude,
      kCGImagePropertyGPSLatitudeRef: "N"
    ]
  ]
  CGImageDestinationAddImage(destination, cgImage, properties as CFDictionary)
  #expect(CGImageDestinationFinalize(destination))
  return output as Data
}

private func readProperties(_ data: Data) throws -> [CFString: Any] {
  let source = try #require(CGImageSourceCreateWithData(data as CFData, nil))
  return try #require(CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any])
}

private func readDataAndFileExtension(
  _ rawData: Data,
  typeIdentifier: String,
  options: ImagePickerOptions = ImagePickerOptions()
) throws -> (imageData: Data?, fileExtension: String) {
  let image = try #require(UIImage(data: rawData))
  return try ImageUtils.readDataAndFileExtension(
    image: image,
    rawData: rawData,
    typeIdentifier: typeIdentifier,
    options: options
  )
}

@Suite("ImageUtils readDataAndFileExtension")
struct ImageUtilsReadDataTests {
  @Test
  func `returns JPEG data as is`() throws {
    let jpegData = try makeImageData(type: .jpeg)
    var options = ImagePickerOptions()
    options.conversionQuality = 0.1

    let (imageData, fileExtension) = try readDataAndFileExtension(
      jpegData,
      typeIdentifier: UTType.jpeg.identifier,
      options: options
    )

    #expect(fileExtension == ".jpg")
    #expect(imageData == jpegData)
  }

  @Test
  func `converts an image of a type it can't return as is to JPEG`() throws {
    let rawData = try makeImageData(type: .tiff)

    let (imageData, fileExtension) = try readDataAndFileExtension(
      rawData,
      typeIdentifier: rawImageTypeIdentifier
    )

    #expect(fileExtension == ".jpg")
    let jpegData = try #require(imageData)
    let source = try #require(CGImageSourceCreateWithData(jpegData as CFData, nil))
    #expect(CGImageSourceGetType(source) as String? == UTType.jpeg.identifier)
    let properties = try readProperties(jpegData)
    #expect(properties[kCGImagePropertyPixelWidth] as? Int == 4)
    #expect(properties[kCGImagePropertyPixelHeight] as? Int == 2)
  }

  @Test
  func `applies the orientation and keeps the metadata when converting`() throws {
    let rawData = try makeImageData(type: .tiff, orientation: .right)

    let (imageData, _) = try readDataAndFileExtension(rawData, typeIdentifier: rawImageTypeIdentifier)

    let properties = try readProperties(try #require(imageData))
    #expect(properties[kCGImagePropertyPixelWidth] as? Int == 2)
    #expect(properties[kCGImagePropertyPixelHeight] as? Int == 4)
    #expect((properties[kCGImagePropertyOrientation] as? UInt32 ?? 1) == CGImagePropertyOrientation.up.rawValue)
    let gps = try #require(properties[kCGImagePropertyGPSDictionary] as? [CFString: Any])
    let latitude = try #require(gps[kCGImagePropertyGPSLatitude] as? Double)
    #expect(abs(latitude - gpsLatitude) < 0.0001)
  }

  @Test
  func `throws when the image can't be converted to JPEG`() throws {
    // Data ImageIO can't read, and an image without a bitmap, so both conversions return nil
    let rawData = Data("not an image".utf8)

    #expect(throws: FailedToConvertImageException.self) {
      try ImageUtils.readDataAndFileExtension(
        image: UIImage(),
        rawData: rawData,
        typeIdentifier: rawImageTypeIdentifier,
        options: ImagePickerOptions()
      )
    }
  }
}
