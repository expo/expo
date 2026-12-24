import AVFoundation
import Testing

@testable import ExpoVideo

@Suite("ResourceLoaderDelegate")
struct ResourceLoaderDelegateTests {
  @Test
  func `is released with its player item`() async throws {
    weak var delegate: AVAssetResourceLoaderDelegate?

    try autoreleasepool {
      let source = VideoSource()
      source.uri = URL(string: "https://example.com/video.mp4")
      source.useCaching = true
      let item = try #require(VideoPlayerItem(videoSource: source))
      delegate = item.urlAsset.resourceLoader.delegate
      #expect(delegate is ResourceLoaderDelegate)
    }

    // The session releases its delegate asynchronously.
    for _ in 0..<50 where delegate != nil {
      try await Task.sleep(nanoseconds: 100_000_000)
    }
    #expect(delegate == nil)
  }
}
