import Foundation
import Photos

internal extension NSItemProvider {
  func loadObject(ofClass objectClass: any NSItemProviderReading.Type) async throws -> NSItemProviderReading? {
    return try await withCheckedThrowingContinuation { continuation in
      self.loadObject(ofClass: objectClass) { result, error in
        if let error {
          continuation.resume(throwing: error)
          return
        }
        continuation.resume(returning: result)
      }
    }
  }

  /**
   Loads the data of the first image type the provider has, and returns it with that type.
   */
  func loadImageDataRepresentation() async throws -> (data: Data, typeIdentifier: String) {
    return try await withCheckedThrowingContinuation { continuation in
      let preferredTypeIdentifier = self.registeredTypeIdentifiers()
        .compactMap { UTType($0) }
        .first { $0.conforms(to: .image) }?
        .identifier ?? UTType.image.identifier
      loadDataRepresentation(forTypeIdentifier: preferredTypeIdentifier) { data, error in
        if let data {
          continuation.resume(returning: (data, preferredTypeIdentifier))
        } else {
          continuation.resume(throwing: FailedToReadImageException().causedBy(error))
        }
      }
    }
  }
}
