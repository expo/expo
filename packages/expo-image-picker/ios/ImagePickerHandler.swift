// Copyright 2022-present 650 Industries. All rights reserved.

import PhotosUI

/**
 Protocol that describes scenarios we care about while the user is picking media.
 */
protocol OnMediaPickingResultHandler {
  func didPickMultipleMedia(selection: [PHPickerResult], dismissPicker: @escaping (@escaping () -> Void) -> Void) -> () -> Void
  func didPickMedia(mediaInfo: MediaInfo)
  func didCancelPicking()
}

/**
 This class is responsible for responding to any events that are happening in `UIImagePickerController`.
 It then forwards them back in unified way via `OnMediaPickingResultHandler`.

 The functionality of this delegate is separated from the main module class for two reasons:
 1) main module cannot inherit from `NSObject` (and that's required by three protocols we must conform to),
 because it already inherits from `Module` class and Swift language does not allow multiple inheritance,
 2) it separates some logic from the main module class and hopefully makes it cleaner.
 */
internal class ImagePickerHandler: NSObject,
                                   PHPickerViewControllerDelegate,
                                   UINavigationControllerDelegate,
                                   UIImagePickerControllerDelegate,
                                   UIAdaptivePresentationControllerDelegate {
  private let onMediaPickingResultHandler: OnMediaPickingResultHandler

  internal var cancelPendingLoad: (() -> Void)?
  private var selfRetainDuringLoad: ImagePickerHandler?

  init(onMediaPickingResultHandler: OnMediaPickingResultHandler) {
    self.onMediaPickingResultHandler = onMediaPickingResultHandler
  }

  private func handlePickedMedia(mediaInfo: MediaInfo) {
    onMediaPickingResultHandler.didPickMedia(mediaInfo: mediaInfo)
  }

  private func handlePickedMedia(selection: [PHPickerResult], picker: PHPickerViewController) {
    selfRetainDuringLoad = self
    cancelPendingLoad = onMediaPickingResultHandler.didPickMultipleMedia(selection: selection) { [weak self] completion in
      DispatchQueue.main.async {
        picker.dismiss(animated: true, completion: completion)
        self?.selfRetainDuringLoad = nil
      }
    }
  }

  private func handlePickingCancellation() {
    onMediaPickingResultHandler.didCancelPicking()
  }

  // MARK: - UIImagePickerControllerDelegate

  func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: MediaInfo) {
    handlePickedMedia(mediaInfo: info)
    picker.dismiss(animated: true)
  }

  func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
    handlePickingCancellation()
    picker.dismiss(animated: true)
  }

  // MARK: - PHPickerViewControllerDelegate

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    // The PHPickerViewController returns empty collection when canceled
    if results.isEmpty {
      if let cancelPendingLoad {
        self.cancelPendingLoad = nil
        cancelPendingLoad()
        return
      }
      handlePickingCancellation()
      picker.dismiss(animated: true)
      return
    }
    // The picker stays open (showing its own per-item download progress, e.g. for iCloud-only
    // photos) until the selection has loaded; the handler dismisses it, and the promise is settled
    // only after the dismissal, so the app never presents over a closing picker.
    handlePickedMedia(selection: results, picker: picker)
  }

  // MARK: - UIAdaptivePresentationControllerDelegate

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    if let cancelPendingLoad {
      self.cancelPendingLoad = nil
      cancelPendingLoad()
      return
    }
    handlePickingCancellation()
  }
}

/**
 Protocol that is a common type for supported picker controllers.
 */
internal protocol PickerUIController: UIViewController {
  func setResultHandler(_ handler: ImagePickerHandler)
}

extension UIImagePickerController: PickerUIController {
  func setResultHandler(_ handler: ImagePickerHandler) {
    self.delegate = handler
    self.presentationController?.delegate = handler
  }
}

extension PHPickerViewController: PickerUIController {
  func setResultHandler(_ handler: ImagePickerHandler) {
    self.delegate = handler
    self.presentationController?.delegate = handler
  }
}
