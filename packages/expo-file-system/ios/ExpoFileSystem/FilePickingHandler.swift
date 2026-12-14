// UIKit is unavailable on macOS, so platform checks are necessary.
// For macOS support, we should consider using NSOpenPanel: https://developer.apple.com/documentation/appkit/nsopenpanel
// UIDocumentPickerViewController is unavailable on tvOS
#if os(iOS)
import ExpoModulesCore
import UIKit

internal class FilePickingHandler: FilePickingResultHandler {
  private weak var module: FileSystemModule?
  internal var filePickingContext: FilePickingContext?

  init(module: FileSystemModule) {
    self.module = module
  }

  func presentDocumentPicker(
    picker: UIDocumentPickerViewController,
    isDirectory: Bool,
    initialUri: URL?,
    mimeTypes: [String],
    multipleDocuments: Bool,
    promise: Promise
  ) {
    guard let module = module else {
      promise.reject(MissingViewControllerException())
      return
    }

    if filePickingContext != nil {
      promise.reject(PickingInProgressException())
      return
    }

    guard let currentVc = module.appContext?.utilities?.currentViewController() else {
      promise.reject(MissingViewControllerException())
      return
    }

    let pickerDelegate = FilePickingDelegate(resultHandler: self, isDirectory: isDirectory)
    filePickingContext = FilePickingContext(
      promise: promise,
      initialUri: initialUri,
      mimeTypes: mimeTypes,
      isDirectory: isDirectory,
      multipleDocuments: multipleDocuments,
      delegate: pickerDelegate
    )

    picker.delegate = pickerDelegate
    picker.presentationController?.delegate = pickerDelegate
    picker.allowsMultipleSelection = multipleDocuments

    SceneGeometry.anchorPopover(of: picker, to: currentVc.view)
    picker.modalPresentationStyle = .pageSheet

    currentVc.present(picker, animated: true)
  }

  func didPickFilesAt(urls: [URL]) {
    handlePickingResult { context in
      do {
        let files = try urls.map { url in
          FileSystemFile(url: try scopedUrl(for: url))
        }
        context.promise.resolve(files)
      } catch {
        context.promise.reject(error)
      }
    }
  }

  func didPickFileAt(url: URL) {
    handlePickingResult { context in
      do {
        let file = FileSystemFile(url: try scopedUrl(for: url))
        context.promise.resolve(file)
      } catch {
        context.promise.reject(error)
      }
    }
  }

  func didPickDirectoryAt(url: URL) {
    handlePickingResult { context in
      let directory = FileSystemDirectory(url: url)
      context.promise.resolve(directory)
    }
  }

  func didCancelPicking() {
    handlePickingResult { context in
      context.promise.reject(FilePickingCancelledException())
    }
  }

  // The system puts the picked copy in the shared temporary directory, which a scoped app context can't read.
  private func scopedUrl(for url: URL) throws -> URL {
    guard let config = module?.appContext?.config, config.scoped else {
      return url
    }
    let directory = config.temporaryDirectory.appendingPathComponent("FilePicker/\(UUID().uuidString)", isDirectory: true)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    let destination = directory.appendingPathComponent(url.lastPathComponent)
    try FileManager.default.moveItem(at: url, to: destination)
    return destination
  }

  private func handlePickingResult(_ handler: (FilePickingContext) -> Void) {
    guard let context = filePickingContext else {
      return
    }
    filePickingContext = nil

    handler(context)
  }
}
#endif
