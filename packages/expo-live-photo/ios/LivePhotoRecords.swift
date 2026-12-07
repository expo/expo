// Copyright 2024-present 650 Industries. All rights reserved.

import ExpoModulesCore
import Photos

@Record
internal struct LivePhotoAsset {
  var photoUri: URL?
  var pairedVideoUri: URL?

  func toLivePhotoStream(targetSize: CGSize, contentFit: ContentFit = .contain) throws -> AsyncThrowingStream<
    (Bool, PHLivePhoto), Error
  > {
    guard let photoUri, let pairedVideoUri else {
      throw InvalidSourceException("the `photoUri` and `pairedVideoUri` have to be provided")
    }

    // When placeholder is nil it will be the default image by default
    return PHLivePhoto.requestSequence(
      withResourceFileURLs: [photoUri, pairedVideoUri],
      placeholderImage: nil,
      targetSize: targetSize,
      contentMode: contentFit.toContentMode()
    )
  }
}

@Record
struct LivePhotoLoadError {
  var message: String = "Unknown error"
}
