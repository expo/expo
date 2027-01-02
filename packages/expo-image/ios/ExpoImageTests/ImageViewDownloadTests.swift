import ExpoModulesCore
import Foundation
import Testing
import UIKit

internal import SDWebImage

@testable import ExpoImage

/// Sends the first half of the response, and never finishes.
private final class UnfinishedURLProtocol: URLProtocol, @unchecked Sendable {
  override class func canInit(with request: URLRequest) -> Bool {
    return true
  }

  override class func canonicalRequest(for request: URLRequest) -> URLRequest {
    return request
  }

  override func startLoading() {
    guard let url = request.url,
      let response = HTTPURLResponse(
        url: url,
        statusCode: 200,
        httpVersion: nil,
        headerFields: ["Content-Length": "2000"]
      )
    else {
      return
    }
    client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
    // `URLSession` does not report a response with less than 512 bytes until it finishes.
    client?.urlProtocol(self, didLoad: Data(count: 1000))
  }

  override func stopLoading() {}
}

@MainActor
private func waitUntil(_ condition: () -> Bool) async throws {
  for _ in 0..<500 where !condition() {
    try await Task.sleep(for: .milliseconds(10))
  }
}

@MainActor
@Suite("ImageView downloads")
struct ImageViewDownloadTests {
  @Test
  func `cancels the download when the view is released`() async throws {
    let config = SDWebImageDownloaderConfig()
    let sessionConfiguration = URLSessionConfiguration.ephemeral
    sessionConfiguration.protocolClasses = [UnfinishedURLProtocol.self]
    config.sessionConfiguration = sessionConfiguration
    let downloader = SDWebImageDownloader(config: config)
    let loader = NetworkReportingImageLoader(downloader: downloader)
    defer {
      downloader.invalidateSessionAndCancel(true)
    }

    let source = ImageSource()
    source.uri = URL(string: "https://example.com/\(UUID().uuidString).png")
    let progressEvents = Mutex(0)
    var view: ImageView? = ImageView()
    // Only this view uses the loader, so other tests are not affected.
    view?.imageManager.optionsProcessor = SDWebImageOptionsProcessor { _, options, context in
      var context = context ?? [:]
      context[.imageLoader] = loader
      return SDWebImageOptionsResult(options: options, context: context)
    }
    view?.onProgress.onEventSent = { _ in
      progressEvents.withLock { $0 += 1 }
    }
    view?.sources = [source]
    view?.bounds = CGRect(x: 0, y: 0, width: 100, height: 100)
    try await waitUntil { progressEvents.withLock { $0 } > 0 }
    #expect(progressEvents.withLock { $0 } > 0)
    #expect(downloader.currentDownloadCount == 1)

    view = nil

    try await waitUntil { downloader.currentDownloadCount == 0 }
    #expect(downloader.currentDownloadCount == 0)
  }
}
