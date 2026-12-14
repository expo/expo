import Testing
import AVFoundation

@testable import ExpoAudio

@Suite("AudioPlaylist media services reset")
struct AudioPlaylistMediaServicesResetTests {
  @Test
  func `replaces the queue player and keeps the current track and settings`() {
    let playlist = makePlaylist(trackCount: 3, loopMode: .single)
    playlist.skipTo(index: 1)
    playlist.volume = 0.25
    playlist.ref.isMuted = true
    let oldPlayer = playlist.ref

    playlist.handleMediaServicesReset()

    #expect(playlist.ref !== oldPlayer)
    #expect(playlist.currentTrackIndex == 1)
    #expect(playlist.ref.items().count == 2)
    #expect(playlist.ref.actionAtItemEnd == .pause)
    #expect(playlist.volume == 0.25)
    #expect(playlist.ref.isMuted)
  }

  @Test
  func `keeps a playlist that played to its end without a current item`() {
    let playlist = makePlaylist(trackCount: 2, loopMode: .none)
    playlist.skipTo(index: 1)
    // `AVQueuePlayer` removes the last item when it plays to its end.
    playlist.ref.removeAllItems()

    playlist.handleMediaServicesReset()

    #expect(playlist.ref.items().isEmpty)
    #expect(playlist.currentTrackIndex == 1)
  }

  private func makePlaylist(trackCount: Int, loopMode: LoopMode) -> AudioPlaylist {
    let sources = (0..<trackCount).map { index in
      var source = AudioSource()
      source.uri = URL(string: "https://example.invalid/track-\(index).mp3")
      return source
    }
    let items = sources.map { AudioUtils.createAVPlayerItem(from: $0) }
    return AudioPlaylist(
      AVQueuePlayer(items: items.compactMap { $0 }),
      sources: sources,
      items: items,
      interval: 500,
      loopMode: loopMode
    )
  }
}
