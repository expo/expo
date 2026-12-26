import Foundation
import Photos

class AssetMapper {
  func toDto(_ phAsset: PHAsset, temporaryDirectory: URL) async throws -> AssetInfo {
    return AssetInfo(
      id: "ph://\(phAsset.localIdentifier)",
      creationTime: mapCreationTime(phAsset.creationDate),
      duration: mapDuration(phAsset.duration),
      uri: try await mapUri(phAsset, version: .CURRENT, temporaryDirectory: temporaryDirectory),
      filename: try mapFilename(phAsset),
      height: phAsset.pixelHeight,
      width: phAsset.pixelWidth,
      mediaType: mapMediaType(phAsset.mediaType),
      modificationTime: mapModificationTime(phAsset.modificationDate),
      isFavorite: phAsset.isFavorite,
      mediaSubtypes: MediaSubtypeNext.from(phAsset.mediaSubtypes)
    )
  }

  func toMetadata(_ phAsset: PHAsset) -> AssetMetadata {
    return AssetMetadata(
      id: "ph://\(phAsset.localIdentifier)",
      creationTime: mapCreationTime(phAsset.creationDate),
      duration: mapDuration(phAsset.duration),
      filename: phAsset.value(forKey: "filename") as? String,
      height: phAsset.pixelHeight,
      width: phAsset.pixelWidth,
      mediaType: mapMediaType(phAsset.mediaType),
      modificationTime: mapModificationTime(phAsset.modificationDate),
      isFavorite: phAsset.isFavorite,
      mediaSubtypes: MediaSubtypeNext.from(phAsset.mediaSubtypes)
    )
  }

  func mapCreationTime(_ date: Date?) -> Int? {
    return date?.millisecondsSince1970
  }

  func mapDuration(_ duration: TimeInterval) -> Int? {
    return duration > 0 ? Int(duration * 1000) : nil
  }

  func mapUri(_ phAsset: PHAsset, version: AssetUriVersion, temporaryDirectory: URL) async throws -> String {
    return try await UriExtractor.extract(from: phAsset, version: version, temporaryDirectory: temporaryDirectory).absoluteString
  }

  func mapFilename(_ phAsset: PHAsset) throws -> String {
    guard let filename = phAsset.value(forKey: "filename") as? String else {
      throw FailedToGetPropertyException("filename")
    }
    return filename
  }

  func mapMediaType(_ mediaType: PHAssetMediaType) -> MediaTypeNext {
    return MediaTypeNext.from(mediaType)
  }

  func mapModificationTime(_ date: Date?) -> Int? {
    return date?.millisecondsSince1970
  }
}
