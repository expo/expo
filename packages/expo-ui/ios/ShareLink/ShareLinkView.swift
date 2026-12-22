// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesCore
import SwiftUI
import UniformTypeIdentifiers

@Record
internal struct ShareLinkPreview {
  var title: String
  var image: String
}

@ViewProps(extending: ExpoUIViewProps.self)
public struct ShareLinkViewProps {
  var item: String?
  var subject: String?
  var message: String?
  var preview: ShareLinkPreview?
  var onAsyncItemRequest: () -> Void
}

private enum ShareError: Error {
  case failed
}

@ViewState
public final class ShareLinkState: ViewState<ShareLinkViewProps> {
  private var continuation: CheckedContinuation<URL, Error>?

  isolated deinit {
    rejectContinuation()
  }

  @JS
  func setItem(_ url: String?) {
    guard let url, let validURL = URL(string: url) else {
      rejectContinuation()
      return
    }
    resolveContinuation(validURL)
  }

  func requestAsyncItem() async throws -> URL {
    return try await withCheckedThrowingContinuation { continuation in
      // Reject any previous continuation before storing the new one.
      rejectContinuation()
      self.continuation = continuation
      props.onAsyncItemRequest()
    }
  }

  func resolveContinuation(_ url: URL) {
    continuation?.resume(returning: url)
    continuation = nil
  }

  func rejectContinuation() {
    continuation?.resume(throwing: ShareError.failed)
    continuation = nil
  }
}

@available(iOS 16.0, tvOS 16.0, macOS 13.0, *)
private struct AsyncShareData: Transferable, @unchecked Sendable {
  private weak var state: ShareLinkState?

  init(state: ShareLinkState) {
    self.state = state
  }

  static var transferRepresentation: some TransferRepresentation {
    DataRepresentation(exportedContentType: .url) { shareData in
      do {
        let url = try await shareData.getURL()
        return url.absoluteString.data(using: .utf8) ?? Data()
      } catch {
        throw Exception(name: "Failed to get URL", description: error.localizedDescription)
      }
    }
  }

  func getURL() async throws -> URL {
    guard let state else {
      throw ShareError.failed
    }
    return try await state.requestAsyncItem()
  }
}

@ExpoView<ShareLinkViewProps, ShareLinkState>
public struct ShareLinkView: View {
  @ViewBuilder
  private var shareLink: some View {
#if !os(tvOS)
    if #available(iOS 16.0, *) {
      let hasChildren = !children.isEmpty
      let subject = props.subject.map { Text($0) }
      let message = props.message.map { Text($0) }
      let preview = props.preview.map { preview in
        SharePreview(preview.title, image: Image(preview.image))
      }

      if let item = props.item {
        if let preview {
          SwiftUI.ShareLink(
            item: item,
            subject: subject,
            message: message,
            preview: preview,
            label: { children }
          )
        } else if hasChildren {
          SwiftUI.ShareLink(
            item: item,
            subject: subject,
            message: message,
            label: { children }
          )
        } else {
          SwiftUI.ShareLink(
            item: item,
            subject: subject,
            message: message
          )
        }
      } else if let preview {
        let asyncData = AsyncShareData(state: state)
        if hasChildren {
          SwiftUI.ShareLink(
            item: asyncData,
            subject: subject,
            message: message,
            preview: preview,
            label: { children }
          )
        } else {
          SwiftUI.ShareLink(
            item: asyncData,
            subject: subject,
            message: message,
            preview: preview
          )
        }
      }
    }
#else
    EmptyView()
#endif
  }

  public var body: some View {
#if !os(tvOS)
    shareLink
      .onDisappear {
        // Reject any pending async item request if the view unmounts mid-request.
        state.rejectContinuation()
      }
      .applyExpoUIViewProps(props.base, appContext: appContext)
#else
    EmptyView()
#endif
  }
}
