// Copyright 2024-present 650 Industries. All rights reserved.

import ExpoModulesCore
import PhotosUI

@ViewProps
public struct LivePhotoViewProps {
  var source: LivePhotoAsset?
  var isMuted = true
  var contentFit: ContentFit = .contain
  var useDefaultGestureRecognizer = true
  var onLoadStart: () -> Void
  var onPreviewPhotoLoad: () -> Void
  var onLoadComplete: () -> Void
  var onLoadError: (LivePhotoLoadError) -> Void
  var onPlaybackStart: () -> Void
  var onPlaybackStop: () -> Void
}

@ExpoView<LivePhotoViewProps>
public final class LivePhotoView: ExpoNativeView, PHLivePhotoViewDelegate {
  let livePhotoView: PHLivePhotoView
  var gestureRecognizer: UIGestureRecognizer

  public override init(frame: CGRect) {
    livePhotoView = PHLivePhotoView()
    gestureRecognizer = livePhotoView.playbackGestureRecognizer

    super.init(frame: frame)
    livePhotoView.delegate = self

    livePhotoView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    livePhotoView.backgroundColor = self.backgroundColor ?? .clear

    self.addSubview(livePhotoView)
  }

  // Explicit, because Swift writes the implicit `deinit` of a public subclass of `ExpoNativeView` without `isolated`
  // in the module interface, and then can't verify the interface of the prebuilt framework.
  isolated deinit {}

  public func didUpdateProps(_ diff: LivePhotoViewProps.Diff) {
    if diff.changed(.isMuted) {
      livePhotoView.isMuted = props.isMuted
    }
    if diff.changed(.useDefaultGestureRecognizer) {
      if !props.useDefaultGestureRecognizer {
        gestureRecognizer = livePhotoView.playbackGestureRecognizer
        livePhotoView.removeGestureRecognizer(livePhotoView.playbackGestureRecognizer)
      } else {
        livePhotoView.addGestureRecognizer(gestureRecognizer)
      }
    }
    if diff.changed([.source, .contentFit]) {
      Task {
        await loadLivePhoto()
      }
    }
  }

  @JS func startPlayback(_ playbackStyle: PlaybackStyle) {
    livePhotoView.startPlayback(with: playbackStyle.toLivePhotoViewPlaybackStyle())
  }

  @JS func stopPlayback() {
    livePhotoView.stopPlayback()
  }

  private func loadLivePhoto() async {
    guard let source = props.source else {
      livePhotoView.livePhoto = nil
      return
    }

    do {
      props.onLoadStart()
      let livePhotoStream = try source.toLivePhotoStream(targetSize: self.frame.size, contentFit: props.contentFit)

      for try await (isLowQuality, livePhoto) in livePhotoStream {
        if isLowQuality {
          props.onPreviewPhotoLoad()
        }
        livePhotoView.livePhoto = livePhoto
      }
      props.onLoadComplete()
    } catch {
      props.onLoadError(LivePhotoLoadError(message: "\(error)"))
    }
  }

  // MARK: - PHLivePhotoViewDelegate

  public func livePhotoView(
    _ livePhotoView: PHLivePhotoView,
    willBeginPlaybackWith playbackStyle: PHLivePhotoViewPlaybackStyle
  ) {
    props.onPlaybackStart()
  }

  public func livePhotoView(
    _ livePhotoView: PHLivePhotoView,
    didEndPlaybackWith playbackStyle: PHLivePhotoViewPlaybackStyle
  ) {
    props.onPlaybackStop()
  }
}
