import Foundation
import Testing
import UIKit

internal import SDWebImage

@testable import ExpoImage

private func makeImageFile(pixelSize: CGSize) throws -> URL {
  let format = UIGraphicsImageRendererFormat()
  format.scale = 1
  let data = UIGraphicsImageRenderer(size: pixelSize, format: format).pngData { context in
    UIColor.red.setFill()
    context.fill(CGRect(origin: .zero, size: pixelSize))
  }
  let url = FileManager.default.temporaryDirectory.appendingPathComponent("expo-image-test-\(UUID().uuidString).png")
  try data.write(to: url)
  return url
}

@MainActor
private func waitUntil(_ condition: () -> Bool) async throws {
  for _ in 0..<500 where !condition() {
    try await Task.sleep(for: .milliseconds(10))
  }
}

private func square(_ points: CGFloat) -> CGRect {
  return CGRect(x: 0, y: 0, width: points, height: points)
}

@MainActor
private struct LoadedView {
  let view: ImageView
  let url: URL
  let image: UIImage
  let operation: SDWebImageCombinedOperation?

  init(imageSize: CGSize, bounds: CGRect, contentFit: ContentFit = .cover) async throws {
    view = ImageView()
    url = try makeImageFile(pixelSize: imageSize * view.screenScale)
    var source = ImageSource()
    source.uri = url
    view.contentFit = contentFit
    view.sources = [source]
    view.bounds = bounds
    try await waitUntil { [view] in return view.sourceImage != nil }
    image = try #require(view.sourceImage)
    operation = view.pendingOperation
  }

  var keptImage: Bool {
    return view.pendingOperation === operation && view.sourceImage === image
  }

  func removeFile() {
    try? FileManager.default.removeItem(at: url)
  }
}

@MainActor
@Suite("ImageView resizing")
struct ImageViewResizeTests {
  @Test
  func `a resize invalidates the old bitmap while a different source loads`() async throws {
    let view = ImageView()
    let url = try makeImageFile(pixelSize: square(100).size)
    defer { try? FileManager.default.removeItem(at: url) }
    let small = ImageSource()
    small.uri = url
    small.width = 100 * view.screenScale
    small.height = small.width
    let large = ImageSource()
    let largeURL = try makeImageFile(pixelSize: square(200).size)
    defer { try? FileManager.default.removeItem(at: largeURL) }
    large.uri = largeURL
    large.width = 200 * view.screenScale
    large.height = large.width
    view.sources = [small, large]
    view.bounds = square(100)
    try await waitUntil { view.sourceImage != nil }
    try #require(view.sourceImage?.cgImage != nil)

    view.bounds = square(200)
    #expect(view.sourceImage == nil)
    try await waitUntil { view.sourceImage != nil }
    #expect(view.sourceImage?.cgImage?.width == 200)
  }

  @Test
  func `keeps the rendered image when the view shrinks`() async throws {
    let loaded = try await LoadedView(imageSize: square(200).size, bounds: square(100))
    defer { loaded.removeFile() }

    loaded.view.bounds = square(80)

    #expect(loaded.keptImage)
  }

  @Test
  func `keeps the full-size image when the view grows`() async throws {
    let loaded = try await LoadedView(imageSize: square(100).size, bounds: square(100))
    defer { loaded.removeFile() }

    loaded.view.bounds = square(150)

    #expect(loaded.keptImage)
  }

  @Test
  func `keeps a scale-down image when its size does not change`() async throws {
    let loaded = try await LoadedView(imageSize: square(200).size, bounds: square(100), contentFit: .scaleDown)
    defer { loaded.removeFile() }

    loaded.view.bounds = CGRect(x: 0, y: 0, width: 100, height: 150)

    #expect(loaded.keptImage)
  }

  @Test
  func `keeps a full-size scale-down image when the view grows`() async throws {
    let loaded = try await LoadedView(imageSize: square(100).size, bounds: square(150), contentFit: .scaleDown)
    defer { loaded.removeFile() }

    loaded.view.bounds = square(200)

    #expect(loaded.keptImage)
  }

  @Test
  func `keeps a none image when the view resizes`() async throws {
    let loaded = try await LoadedView(imageSize: square(200).size, bounds: square(100), contentFit: .none)
    defer { loaded.removeFile() }

    loaded.view.bounds = square(80)

    #expect(loaded.keptImage)
  }

  @Test
  func `keeps the aspect ratio of the source when it downscales`() async throws {
    let loaded = try await LoadedView(
      imageSize: CGSize(width: 400, height: 4),
      bounds: CGRect(x: 0, y: 0, width: 101, height: 1)
    )
    defer { loaded.removeFile() }

    let aspectRatio = loaded.image.size.width / loaded.image.size.height
    #expect(abs(aspectRatio - 100) < 2)
  }
}

@MainActor
@Suite("ImageView late images")
struct ImageViewLateImageTests {
  enum Change: CaseIterable {
    case none, clear, replace, recycle, imageRef
  }

  private func queueCompletion(on view: ImageView, cachedImage: UIImage?) async throws {
    // Queue a memory hit or an invalid URL error on the next main queue turn, even on the main thread.
    let queue = SDCallbackQueue(dispatchQueue: .main)
    queue.policy = .dispatch
    view.imageManager.optionsProcessor = SDWebImageOptionsProcessor { _, options, context in
      var context = context ?? [:]
      context[.callbackQueue] = queue
      return SDWebImageOptionsResult(options: options, context: context)
    }

    let source = ImageSource()
    let url = try #require(URL(string: "https://example.com/\(UUID().uuidString).png"))
    if let cachedImage {
      source.uri = url
      await SDImageCache.shared.store(cachedImage, forKey: url.absoluteString, toDisk: false)
    }
    defer { SDImageCache.shared.removeImageFromMemory(forKey: url.absoluteString) }

    view.cachePolicy = .memory
    view.allowDownscaling = false
    view.recyclingKey = "first"
    view.sources = [source]
    view.bounds = square(100)
  }

  @Test(arguments: Change.allCases, [true, false])
  func `only the current source can display an image or report a result`(change: Change, success: Bool) async throws {
    let view = ImageView()
    let renderer = UIGraphicsImageRenderer(size: square(10).size)
    let cached = success ? renderer.image { _ in } : nil
    var didLoad = false
    var didFail = false
    view.onLoad.onEventSent = { _ in didLoad = true }
    view.onError.onEventSent = { _ in didFail = true }
    try await queueCompletion(on: view, cachedImage: cached)
    try #require(!didLoad && !didFail && view.sourceImage == nil)

    view.lockResource = true
    var expected: UIImage?
    switch change {
    case .none:
      expected = cached
    case .clear:
      view.sources = nil
    case .replace:
      view.sources = [ImageSource()]
    case .recycle:
      view.recyclingKey = "second"
    case .imageRef:
      let ref = renderer.image { _ in }
      view.renderImageRef(ref)
      expected = ref
    }

    await withCheckedContinuation { done in
      DispatchQueue.main.async { done.resume() }
    }
    #expect(view.sourceImage === expected)
    #expect(didLoad == (change == .none && success))
    #expect(didFail == (change == .none && !success))
  }

  /// Starts to load an image that the view downscales off the main thread.
  private func startLoad(recyclingKey: String? = nil) throws -> (view: ImageView, url: URL) {
    let view = ImageView()
    let url = try makeImageFile(pixelSize: square(400).size * view.screenScale)
    var source = ImageSource()
    source.uri = url
    view.recyclingKey = recyclingKey
    view.sources = [source]
    view.bounds = square(100)
    return (view, url)
  }

  /// Gives the load and the resize up to 1 s to finish. Returns early when the late image shows.
  private func waitForLateImage(_ isShown: () -> Bool) async throws {
    for _ in 0..<100 where !isShown() {
      try await Task.sleep(for: .milliseconds(10))
    }
  }

  @Test
  func `drops the image of a load that ends after the source is removed`() async throws {
    let (view, url) = try startLoad()
    defer { try? FileManager.default.removeItem(at: url) }

    view.sources = nil
    view.reload()

    try await waitForLateImage { view.sourceImage != nil }
    #expect(view.sourceImage == nil)
  }

  @Test
  func `drops the image of a load that ends after a locked view gets a new recycling key`() async throws {
    let (view, url) = try startLoad(recyclingKey: "a")
    defer { try? FileManager.default.removeItem(at: url) }

    view.lockResource = true
    view.recyclingKey = "b"
    view.reload()

    try await waitForLateImage { view.sourceImage != nil }
    #expect(view.sourceImage == nil)
  }

  @Test
  func `keeps an image ref that a locked view gets while it loads`() async throws {
    let (view, url) = try startLoad()
    defer { try? FileManager.default.removeItem(at: url) }
    let ref = UIGraphicsImageRenderer(size: CGSize(width: 10, height: 10)).image { _ in }

    view.lockResource = true
    view.renderImageRef(ref)
    view.reload()

    try await waitForLateImage { view.sourceImage !== ref }
    #expect(view.sourceImage === ref)
  }
}
