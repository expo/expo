import AVFoundation

/// A resource loader that answers no request, so an asset that uses it stays loading.
private final class NeverAnsweringResourceLoader: NSObject, AVAssetResourceLoaderDelegate, @unchecked Sendable {
  static let shared = NeverAnsweringResourceLoader()

  let queue = DispatchQueue(label: "expo.audio.tests.resource-loader")

  // Keeps the requests open. Used only on `queue`.
  private var requests: [AVAssetResourceLoadingRequest] = []

  func resourceLoader(
    _ resourceLoader: AVAssetResourceLoader,
    shouldWaitForLoadingOfRequestedResource loadingRequest: AVAssetResourceLoadingRequest
  ) -> Bool {
    requests.append(loadingRequest)
    return true
  }
}

/// Makes an asset that stays loading and needs no network. Don't use an unreachable URL instead:
/// its load fails soon, and then `AVQueuePlayer` removes the item from the queue.
func makeLoadingAsset() -> AVURLAsset {
  let asset = AVURLAsset(url: URL(string: "expo-audio-test://track.mp3")!)
  let loader = NeverAnsweringResourceLoader.shared
  asset.resourceLoader.setDelegate(loader, queue: loader.queue)
  return asset
}
