// Copyright 2021-present 650 Industries. All rights reserved.

import CoreGraphics
import ExpoModulesCore
import Photos
internal import SDWebImageWebPCoder
import UIKit

@ExpoModule("ExpoImageManipulator", classes: [ImageManipulatorContext.self, ImageRef.self])
public class ImageManipulatorModule: Module {
  @JS
  func manipulate(source: ImageSource, options: ImageLoadOptions?) -> ImageManipulatorContext {
    return ImageManipulatorContext { [weak appContext] in
      guard let appContext else {
        throw Exceptions.AppContextLost()
      }
      let image: UIImage
      switch source {
      case .url(let url):
        image = try await loadImage(atUrl: url, appContext: appContext, options: options)
      case .image(let sourceImage):
        image = downscaledIfExceedsBounds(
          sourceImage.ref,
          maxWidth: options?.maxWidth.map(Double.init),
          maxHeight: options?.maxHeight.map(Double.init)
        )
      }
      // `reset()` runs only the loader again, so the loader must fix the orientation.
      return try await ImageFixOrientationTransformer().transform(image: image)
    }
  }
}
