// Copyright 2022-present 650 Industries. All rights reserved.

import UIKit
import PhotosUI
import ExpoModulesCore

typealias MediaInfo = [UIImagePickerController.InfoKey: Any]

/**
 Helper struct storing single picking operation context variables that have their own non-sharable state.
 */
struct PickingContext {
  let promise: Promise
  let options: ImagePickerOptions
  let imagePickerHandler: ImagePickerHandler
}

enum OperationType {
  case ask
  case get
}

public class ImagePickerModule: Module, OnMediaPickingResultHandler {
  public func definition() -> ModuleDefinition {
    // TODO: (@bbarthec) change to "ExpoImagePicker" and propagate to other platforms
    Name("ExponentImagePicker")

    OnCreate {
      self.appContext?.permissions?.register([
        CameraPermissionRequester(),
        MediaLibraryPermissionRequester(),
        MediaLibraryWriteOnlyPermissionRequester()
      ])
    }

    AsyncFunction("getCameraPermissionsAsync", { (promise: Promise) in
      self.handlePermissionRequest(requesterClass: CameraPermissionRequester.self, operationType: .get, promise: promise)
    })

    AsyncFunction("getMediaLibraryPermissionsAsync", { (writeOnly: Bool, promise: Promise) in
      self.handlePermissionRequest(requesterClass: self.getMediaLibraryPermissionRequester(writeOnly), operationType: .get, promise: promise)
    })

    AsyncFunction("requestCameraPermissionsAsync", { (promise: Promise) in
      self.handlePermissionRequest(requesterClass: CameraPermissionRequester.self, operationType: .ask, promise: promise)
    })

    AsyncFunction("requestMediaLibraryPermissionsAsync", { (writeOnly: Bool, promise: Promise) in
      self.handlePermissionRequest(requesterClass: self.getMediaLibraryPermissionRequester(writeOnly), operationType: .ask, promise: promise)
    })

    AsyncFunction("launchCameraAsync", { (options: ImagePickerOptions, promise: Promise) in
      guard let permissions = self.appContext?.permissions else {
        return promise.reject(PermissionsModuleNotFoundException())
      }

      guard permissions.hasGrantedPermission(usingRequesterClass: CameraPermissionRequester.self) else {
        return promise.reject(MissingCameraPermissionException())
      }

      self.launchImagePicker(sourceType: .camera, options: options, promise: promise)
    })
    .runOnQueue(DispatchQueue.main)

    AsyncFunction("launchImageLibraryAsync", { (options: ImagePickerOptions, promise: Promise) in
      self.launchImagePicker(sourceType: .photoLibrary, options: options, promise: promise)
    })
    .runOnQueue(DispatchQueue.main)
  }

  // `internal` (rather than `private`) so tests can seed a picking session directly, without going
  // through the full `presentPickerUI` flow (which needs a real presented view controller).
  internal var currentPickingContext: PickingContext?

  /// Promise and handler for the multi-selection fetch currently in flight. Kept separately from
  /// `currentPickingContext` (which is cleared as soon as the fetch starts) so that if the user picks
  /// a different item while the previous one is still loading, we can cancel that fetch and start a
  /// new one for the same promise instead of losing track of it.
  private struct PendingMultiSelection {
    let promise: Promise
    let mediaHandler: MediaHandler
  }
  private var pendingMultiSelection: PendingMultiSelection?
  private var pendingMultiSelectionTask: Task<Void, Never>?

  private func handlePermissionRequest(requesterClass: AnyClass, operationType: OperationType, promise: Promise) {
    guard let permissions = self.appContext?.permissions else {
      return promise.reject(PermissionsModuleNotFoundException())
    }
    switch operationType {
    case .get: permissions.getPermissionUsingRequesterClass(requesterClass, resolve: promise.legacyResolver, reject: promise.legacyRejecter)
    case .ask: permissions.askForPermission(usingRequesterClass: requesterClass, resolve: promise.legacyResolver, reject: promise.legacyRejecter)
    }
  }

  private func getMediaLibraryPermissionRequester(_ writeOnly: Bool) -> AnyClass {
    return writeOnly ? MediaLibraryWriteOnlyPermissionRequester.self : MediaLibraryPermissionRequester.self
  }

  private func launchImagePicker(sourceType: UIImagePickerController.SourceType, options: ImagePickerOptions, promise: Promise) {
    let imagePickerDelegate = ImagePickerHandler(onMediaPickingResultHandler: self)

    let pickingContext = PickingContext(promise: promise,
                                        options: options,
                                        imagePickerHandler: imagePickerDelegate)

    if !options.allowsEditing && sourceType != .camera {
      self.launchMultiSelectPicker(pickingContext: pickingContext)
    } else {
      self.launchLegacyImagePicker(sourceType: sourceType, pickingContext: pickingContext)
    }
  }

  private func launchLegacyImagePicker(sourceType: UIImagePickerController.SourceType, pickingContext: PickingContext) {
    let options = pickingContext.options

    // Setting a source type that is not available throws an Objective-C exception.
    guard UIImagePickerController.isSourceTypeAvailable(sourceType) else {
      return pickingContext.promise.reject(SourceTypeUnavailableException(sourceType))
    }

    let picker = UIImagePickerController()

    // Only the camera flow's edit screen needs this workaround. The library
    // picker hosts its editor in a separate system process via `_UISceneHostingView`,
    // so the fix is not applicable.
    if sourceType == .camera && options.allowsEditing {
      picker.fixCannotMoveEditingBox()
    }

    if sourceType == .camera {
      picker.sourceType = .camera
      picker.cameraDevice = options.cameraType == .front ? .front : .rear
    }

    if sourceType == .photoLibrary {
      picker.sourceType = .photoLibrary
    }

    picker.mediaTypes = options.toMediaTypesArray()

    if options.requiresMicrophonePermission() && sourceType == .camera {
      do {
        try checkMicrophonePermissions()
      } catch {
        pickingContext.promise.reject(error)
        return
      }
    }

    picker.videoExportPreset = options.videoExportPreset.toAVAssetExportPreset()
    picker.videoQuality = options.videoQuality.toQualityType()
    picker.videoMaximumDuration = options.videoMaxDuration

    if options.allowsEditing {
      picker.allowsEditing = options.allowsEditing
      if options.videoMaxDuration > 600 {
        return pickingContext.promise.reject(MaxDurationWhileEditingExceededException())
      }
      if options.videoMaxDuration == 0 {
        picker.videoMaximumDuration = 600.0
      }
    }

    presentPickerUI(picker, pickingContext: pickingContext)
  }

  private func checkMicrophonePermissions() throws {
    guard Bundle.main.object(forInfoDictionaryKey: "NSMicrophoneUsageDescription") != nil else {
      throw MissingMicrophonePermissionException()
    }
  }

  private func launchMultiSelectPicker(pickingContext: PickingContext) {
    var configuration = PHPickerConfiguration(photoLibrary: PHPhotoLibrary.shared())
    let options = pickingContext.options

    // selection limit = 1 --> single selection, reflects the old picker behavior
    configuration.selectionLimit = options.allowsMultipleSelection ? options.selectionLimit : SINGLE_SELECTION
    configuration.filter = options.toPickerFilter()
    configuration.preferredAssetRepresentationMode = options.preferredAssetRepresentationMode.toAssetRepresentationMode()
    configuration.selection = options.orderedSelection ? .ordered : .default

    let picker = PHPickerViewController(configuration: configuration)

    presentPickerUI(picker, pickingContext: pickingContext)
  }

  private func presentPickerUI(_ picker: PickerUIController, pickingContext context: PickingContext) {
    guard let currentViewController = self.appContext?.utilities?.currentViewController() else {
      return context.promise.reject(MissingCurrentViewControllerException())
    }

    picker.modalPresentationStyle = context.options.presentationStyle.toPresentationStyle()

    SceneGeometry.anchorPopover(of: picker, to: currentViewController.view)

    picker.setResultHandler(context.imagePickerHandler)

    // Store picking context as we're navigating to the different view controller (starting asynchronous flow)
    self.currentPickingContext = context
    currentViewController.present(picker, animated: true, completion: nil)
  }

  // MARK: - OnMediaPickingResultHandler

  func didCancelPicking() {
    self.currentPickingContext?.promise.resolve(ImagePickerResponse(assets: nil, canceled: true))
    self.currentPickingContext = nil
  }

  func didPickMultipleMedia(selection: [PHPickerResult], dismissPicker: @escaping (@escaping () -> Void) -> Void) -> () -> Void {
    let pending: PendingMultiSelection

    if let existingPending = pendingMultiSelection {
      // The user picked a different item while the previous selection was still loading: abandon
      // that fetch (best-effort) and reuse the same promise for the new one, rather than treating
      // this as a brand new picking session.
      pendingMultiSelectionTask?.cancel()
      pending = existingPending
    } else {
      guard let options = self.currentPickingContext?.options,
            let promise = self.currentPickingContext?.promise else {
        log.error("Picking operation context has been lost.")
        dismissPicker({})
        return {}
      }
      guard let fileSystem = self.appContext?.fileSystem else {
        dismissPicker { promise.reject(FileSystemModuleNotFoundException()) }
        return {}
      }

      pending = PendingMultiSelection(promise: promise, mediaHandler: MediaHandler(fileSystem: fileSystem, options: options))
      pendingMultiSelection = pending

      // Ownership of the promise/options has moved to `pendingMultiSelection` above.
      self.currentPickingContext = nil
    }

    // Load (and, for iCloud-only photos, download) while the picker is still on screen, then
    // dismiss it and settle the promise once it is gone.
    let task = Task {
      do {
        let assets = try await pending.mediaHandler.handleMultipleMedia(selection)
        guard !Task.isCancelled else {
          return
        }
        dismissPicker {
          self.pendingMultiSelection = nil
          self.pendingMultiSelectionTask = nil
          pending.promise.resolve(ImagePickerResponse(assets: assets, canceled: false))
        }
      } catch {
        guard !Task.isCancelled else {
          return
        }
        dismissPicker {
          self.pendingMultiSelection = nil
          self.pendingMultiSelectionTask = nil
          pending.promise.reject(error)
        }
      }
    }
    pendingMultiSelectionTask = task

    // `task.cancel()` is best-effort: it only stops the loop over remaining items in the selection,
    // since the underlying iCloud download/export APIs for the item already in flight don't observe
    // Swift concurrency cancellation. The user still gets their picker back immediately either way.
    return {
      task.cancel()
      dismissPicker {
        self.pendingMultiSelection = nil
        self.pendingMultiSelectionTask = nil
        pending.promise.resolve(ImagePickerResponse(assets: nil, canceled: true))
      }
    }
  }

  func didPickMedia(mediaInfo: MediaInfo) {
    guard let options = self.currentPickingContext?.options,
          let promise = self.currentPickingContext?.promise else {
      log.error("Picking operation context has been lost.")
      return
    }
    guard let fileSystem = self.appContext?.fileSystem else {
      return promise.reject(FileSystemModuleNotFoundException())
    }

    // Clean up the currently stored picking context
    self.currentPickingContext = nil

    let mediaHandler = MediaHandler(fileSystem: fileSystem,
                                    options: options)
    Task {
      do {
        let asset = try await mediaHandler.handleMedia(mediaInfo)
        promise.resolve(ImagePickerResponse(assets: [asset], canceled: false))
      } catch {
        promise.reject(error)
      }
    }
  }
}
