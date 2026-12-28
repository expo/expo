// Copyright 2018-present 650 Industries. All rights reserved.

import ExpoModulesCore
import UniformTypeIdentifiers

@ExpoModule("ExpoClipboard")
public class ClipboardModule: Module {
  // Pasteboard calls can block, for example until the user answers the paste prompt, so the async functions run
  // their work on this queue. It is serial, so the work of two calls runs one at a time, in the order of the calls.
  private let queue = DispatchQueue(label: "expo.modules.clipboard", qos: .userInitiated)

  // MARK: - Strings

  @JS
  func getStringAsync(options: GetStringOptions) async throws -> String {
    return try await runOnQueue {
      switch options.preferredFormat {
      case .plainText:
        return UIPasteboard.general.string ?? ""
      case .html:
        return UIPasteboard.general.html ?? ""
      }
    }
  }

  @JS
  func setStringAsync(content: String?, options: SetStringOptions) async throws -> Bool {
    return try await runOnQueue {
      #if !os(macOS)
      if let content, options.localOnly || options.expiresAt != nil {
        var pasteboardOptions: [UIPasteboard.OptionsKey: Any] = [:]
        if options.localOnly {
          pasteboardOptions[.localOnly] = true
        }
        if let expiresAt = options.expiresAt {
          pasteboardOptions[.expirationDate] = Date(timeIntervalSince1970: expiresAt / 1000)
        }
        let item: [String: Any]
        switch options.inputFormat {
        case .plainText:
          item = [UTType.utf8PlainText.identifier: content]
        case .html:
          item = UIPasteboard.htmlItem(content) ?? [UTType.utf8PlainText.identifier: ""]
        }
        UIPasteboard.general.setItems([item], options: pasteboardOptions)
        return true
      }
      #endif
      switch options.inputFormat {
      case .plainText:
        UIPasteboard.general.string = content
      case .html:
        UIPasteboard.general.html = content
      }

      return true
    }
  }

  @JS
  func hasStringAsync() async throws -> Bool {
    return try await runOnQueue {
      return UIPasteboard.general.hasStrings || UIPasteboard.general.hasHTML
    }
  }

  // MARK: - URLs

  @JS
  func getUrlAsync() async throws -> String? {
    return try await runOnQueue {
      return UIPasteboard.general.url?.absoluteString
    }
  }

  @JS
  func setUrlAsync(url: URL) async throws {
    try await runOnQueue {
      UIPasteboard.general.url = url
    }
  }

  @JS
  func hasUrlAsync() async throws -> Bool {
    return try await runOnQueue {
      return UIPasteboard.general.hasURLs
    }
  }

  // MARK: - Images

  @JS
  func setImageAsync(content: String, options _: SetImageOptions) async throws {
    try await runOnQueue {
      guard let data = Data(base64Encoded: content),
            let image = UIImage(data: data) else {
        throw InvalidImageException(content)
      }
      UIPasteboard.general.image = image
    }
  }

  @JS
  func hasImageAsync() async throws -> Bool {
    return try await runOnQueue {
      return UIPasteboard.general.hasImages
    }
  }

  @JS
  func getImageAsync(options: GetImageOptions) async throws -> [String: Any]? {
    return try await runOnQueue {
      guard let image = UIPasteboard.general.image else {
        return nil
      }
      guard let data = imageToData(image, options: options) else {
        throw PasteFailureException()
      }

      let imgData = "data:\(options.format.getMimeType());base64,\(data.base64EncodedString())"
      return [
        "data": imgData,
        // TODO (barthap): Use CGSize when returning Records is possible
        "size": [
          "width": image.size.width,
          "height": image.size.height
        ]
      ]
    }
  }

  @JS
  var isPasteButtonAvailable: Bool {
    #if !os(macOS)
    if #available(iOS 16.0, *) {
      return true
    }
    #endif
    return false
  }

  // MARK: - Events

  // The explicit name keeps the event name of the JS API. Without it, the event would be `clipboardChanged`.
  @Event("onClipboardChanged")
  var onClipboardChanged: (ClipboardChangedEvent) -> Void

  #if !os(macOS)
  // Core calls these for every event name that gets listeners, also for names that the module doesn't declare.
  public override func didStartListening(event: String) {
    guard event == "onClipboardChanged" else {
      return
    }
    NotificationCenter.default.removeObserver(self, name: UIPasteboard.changedNotification, object: nil)
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(self.clipboardChangedListener),
      name: UIPasteboard.changedNotification,
      object: nil
    )
  }

  public override func didStopListening(event: String) {
    guard event == "onClipboardChanged" else {
      return
    }
    NotificationCenter.default.removeObserver(self, name: UIPasteboard.changedNotification, object: nil)
  }

  @objc
  func clipboardChangedListener() {
    onClipboardChanged(ClipboardChangedEvent(contentTypes: availableContentTypes()))
  }
  #endif

  // MARK: - Helpers

  /// Runs the work on the serial queue and returns its result. It queues the work on the JavaScript thread, before the
  /// function suspends, so the work of two calls runs in the order in which the calls started.
  @JavaScriptActor
  private func runOnQueue<Result>(_ work: @escaping @Sendable () throws -> Result) async throws -> Result {
    return try await withCheckedThrowingContinuation { continuation in
      queue.async {
        continuation.resume(with: Swift.Result(catching: work))
      }
    }
  }
}

@Record
internal struct ClipboardChangedEvent {
  var contentTypes: [String]
}

private func imageToData(_ image: UIImage, options: GetImageOptions) -> Data? {
  switch options.format {
    case .jpeg: return image.jpegData(compressionQuality: options.jpegQuality)
    case .png: return image.pngData()
  }
}

private func availableContentTypes() -> [String] {
  let predicateDict: [ContentType: Bool] = [
    // if it has HTML, it can be converted to plain text too
    .plainText: UIPasteboard.general.hasStrings || UIPasteboard.general.hasHTML,
    .html: UIPasteboard.general.hasHTML,
    .image: UIPasteboard.general.hasImages,
    .url: UIPasteboard.general.hasURLs
  ]
  let availableTypes = predicateDict.filter { $0.value }.keys.map { $0.rawValue }
  return Array(availableTypes)
}

private enum ContentType: String {
  case plainText = "plain-text"
  case html = "html"
  case image = "image"
  case url = "url"
}
