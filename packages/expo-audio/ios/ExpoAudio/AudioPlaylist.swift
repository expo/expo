import AVFoundation
import Combine
import ExpoMediaSession
import ExpoModulesCore

@SharedObject
public final class AudioPlaylist: SharedRef<AVQueuePlayer>, Playable, LockScreenPlayable, SessionCommandTarget {
  @JS
  let id: String = UUID().uuidString
  private let interval: Double
  private(set) var currentRate: Float = 1.0
  var isActiveForLockScreen = false
  var metadata: Metadata?
  var lockScreenOptions: LockScreenOptions?

  var loopMode: LoopMode = .none
  var continuesInBackground = false
  var canStartPlayback: () -> Bool = { true }
  let sessionUse: SessionUseSlot
  // Only touched on the session use queue.
  private var volumeBeforeDuck: Float?

  private(set) var sources: [AudioSource] = []

  private var playerItems: [AVPlayerItem?] = []
  private var previousTrackIndex = 0

  @JS("currentIndex")
  nonisolated var currentTrackIndex: Int {
    guard let current = ref.currentItem,
          let index = playerItems.firstIndex(where: { $0 === current }) else {
      return min(max(previousTrackIndex, 0), max(sources.count - 1, 0))
    }
    return index
  }

  func getSourceInfo() -> [AudioSource] {
    return sources
  }

  private var timeToken: Any?
  private var cancellables = Set<AnyCancellable>()
  private var endObserver: NSObjectProtocol?

  weak var owningRegistry: AudioComponentRegistry?

  @JS
  nonisolated var duration: Double {
    let d = ref.currentItem?.duration.seconds ?? 0.0
    return d.isNaN ? 0.0 : d
  }

  @JS
  nonisolated var currentTime: Double {
    ref.currentItem?.currentTime().seconds ?? 0.0
  }

  @JS
  nonisolated var isLoaded: Bool {
    ref.currentItem?.status == .readyToPlay
  }

  @JS("playing")
  nonisolated var isPlaying: Bool {
    ref.timeControlStatus == .playing
  }

  var isLive: Bool {
    ref.currentItem?.duration.isIndefinite ?? false
  }

  var lockScreenPlayer: AVPlayer {
    ref
  }

  var supportsNextTrack: Bool {
    true
  }

  var supportsPreviousTrack: Bool {
    true
  }

  @JS
  nonisolated var isBuffering: Bool {
    ref.isBuffering(isPlaying: isPlaying)
  }

  @JS
  nonisolated var trackCount: Int {
    sources.count
  }

  init(
    _ ref: AVQueuePlayer,
    sources: [AudioSource],
    items: [AVPlayerItem?],
    interval: Double,
    loopMode: LoopMode,
    session: any MediaSessionManaging = MediaSessionManager.shared
  ) {
    self.interval = interval
    self.loopMode = loopMode
    self.sources = sources
    self.playerItems = items
    self.sessionUse = SessionUseSlot(session: session, label: "playlist")
    super.init(ref)
    sessionUse.client = "expo-audio:playlist:\(id)"
    sessionUse.target = self

    ref.actionAtItemEnd = loopMode == .single ? .pause : .advance
    setupPublisher()
    addPlaybackEndNotification()
  }

  @Event("playlistStatusUpdate")
  var onPlaylistStatusUpdate: (AudioPlaylistStatus) -> Void

  @Event("trackChanged")
  var onTrackChanged: (TrackChangedEvent) -> Void

  @JS("sources")
  var sourcesFromJS: [AudioSource] {
    getSourceInfo()
  }

  @JS
  nonisolated var muted: Bool {
    get { ref.isMuted }
    set { ref.isMuted = newValue }
  }

  @JS
  nonisolated var playbackRate: Float {
    get { isPlaying ? ref.rate : currentRate }
    set { setPlaybackRate(newValue) }
  }

  @JS
  nonisolated var loop: LoopMode {
    get { loopMode }
    set { setLoopMode(newValue) }
  }

  @JS("currentStatus")
  var currentStatusFromJS: AudioPlaylistStatus {
    currentStatus()
  }

  @JS("isActiveForLockScreen")
  var isActiveForLockScreenFromJS: Bool {
    isActiveForLockScreen
  }

  @JS
  nonisolated func updateLockScreenMetadata(_ metadata: Metadata?) {
    if isActiveForLockScreen {
      self.metadata = metadata
      MediaController.shared.refreshActivePlayable(self, options: lockScreenOptions)
    }
  }

  @JS
  nonisolated func clearLockScreenControls() {
    if isActiveForLockScreen {
      metadata = nil
      lockScreenOptions = nil
      isActiveForLockScreen = false
      MediaController.shared.setActivePlayable(nil)
    }
  }

  func play(at rate: Float) {
    registerTimeObserver()
    ref.playImmediately(atRate: rate)

    if isActiveForLockScreen {
      MediaController.shared.updateNowPlayingInfo(for: self)
    }
  }

  @JS
  nonisolated func pause() {
    sessionUse.sync {
      pausePlayback()
      endUseOnQueue()
    }
  }

  func play() {
    guard canStartPlayback() else {
      return
    }
    sessionUse.sync {
      sessionUse.begin(sessionRequirements)
      restoreVolumeAfterDuck()
      play(at: currentRate)
    }
  }

  func endSessionUse() {
    sessionUse.sync {
      endUseOnQueue()
    }
  }

  func setContinuesInBackground(_ continuesInBackground: Bool) {
    sessionUse.sync {
      self.continuesInBackground = continuesInBackground
      sessionUse.update(sessionRequirements)
    }
  }

  private func endUseOnQueue() {
    sessionUse.end()
    restoreVolumeAfterDuck()
  }

  private var sessionRequirements: SessionRequirements {
    SessionRequirements(continuesInBackground: continuesInBackground)
  }

  private func pausePlayback() {
    ref.pause()

    if isActiveForLockScreen {
      MediaController.shared.updateNowPlayingInfo(for: self)
    }
  }

  private func restoreVolumeAfterDuck() {
    if let volumeBeforeDuck {
      ref.volume = volumeBeforeDuck
      self.volumeBeforeDuck = nil
    }
  }

  @JS
  nonisolated func next() {
    if currentTrackIndex < sources.count - 1 {
      ref.advanceToNextItem()
    } else if loopMode == .all && !sources.isEmpty {
      skipTo(index: 0)
    }
  }

  @JS
  nonisolated func previous() {
    if currentTrackIndex > 0 {
      let wasPlaying = isPlaying
      rebuildPlaylist(startingAt: currentTrackIndex - 1)
      if wasPlaying {
        play(at: currentRate)
      }
    } else if loopMode == .all && !sources.isEmpty {
      skipTo(index: sources.count - 1)
    }
  }

  func nextTrack() {
    next()
  }

  func previousTrack() {
    previous()
  }

  @JS
  nonisolated func skipTo(index: Int) {
    guard validIndex(index) else {
      return
    }

    let wasPlaying = isPlaying
    rebuildPlaylist(startingAt: index)

    if wasPlaying {
      play(at: currentRate)
    }
  }

  @JS
  func seekTo(seconds: Double) async {
    let time = CMTime(seconds: seconds, preferredTimescale: CMTimeScale(NSEC_PER_SEC))
    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      ref.seek(to: time) { [weak self] _ in
        if let self {
          let currentTime = self.currentTime
          self.updateStatus { $0.currentTime = currentTime }
        }
        continuation.resume()
      }
    }
  }

  @JS
  nonisolated func add(source: AudioSource) {
    sources.append(source)
    let item = AudioUtils.createAVPlayerItem(from: source)
    if let item {
      ref.insert(item, after: nil)
    }
    playerItems.append(item)
    updateStatus()
  }

  @JS
  nonisolated func insert(source: AudioSource, at index: Int) {
    guard index >= 0 && index <= sources.count else {
      return
    }

    let wasPlaying = isPlaying
    let resumeIndex: Int
    if ref.currentItem != nil {
      resumeIndex = index <= currentTrackIndex ? currentTrackIndex + 1 : currentTrackIndex
    } else {
      resumeIndex = index
    }
    sources.insert(source, at: index)

    previousTrackIndex = resumeIndex
    rebuildPlaylist(startingAt: resumeIndex)
    if wasPlaying {
      play(at: currentRate)
    }
    updateStatus()
  }

  @JS
  nonisolated func remove(at index: Int) {
    guard validIndex(index) else {
      return
    }

    let wasPlaying = isPlaying
    let current = currentTrackIndex
    sources.remove(at: index)

    if index == current {
      let resumeIndex = min(current, max(0, sources.count - 1))
      previousTrackIndex = resumeIndex
      rebuildPlaylist(startingAt: resumeIndex)
      if wasPlaying && !sources.isEmpty {
        play(at: currentRate)
      }
    } else if index < current {
      let resumeIndex = current - 1
      previousTrackIndex = resumeIndex
      rebuildPlaylist(startingAt: resumeIndex)
      if wasPlaying {
        play(at: currentRate)
      }
    } else if index < playerItems.count {
      if let item = playerItems[index] {
        ref.remove(item)
      }
      playerItems.remove(at: index)
    }

    updateStatus()
  }

  @JS
  nonisolated func clear() {
    ref.pause()
    ref.removeAllItems()
    sources.removeAll()
    playerItems.removeAll()
    previousTrackIndex = 0

    updateStatus {
      $0.trackCount = 0
      $0.currentIndex = 0
      $0.playing = false
    }
  }

  func setLoopMode(_ mode: LoopMode) {
    loopMode = mode
    ref.actionAtItemEnd = mode == .single ? .pause : .advance
    updateStatus()
  }

  func setPlaybackRate(_ rate: Float) {
    let boundedRate = max(0.1, min(rate, 2.0))
    currentRate = boundedRate
    if isPlaying {
      ref.rate = boundedRate
    }
  }

  @JS
  nonisolated func setActiveForLockScreen(
    _ active: Bool = true,
    metadata: Metadata? = nil,
    options: LockScreenOptions?
  ) {
    self.metadata = metadata
    self.isActiveForLockScreen = active
    self.lockScreenOptions = active ? options : nil
    if active {
      MediaController.shared.setActivePlayable(self, options: options)
    } else {
      MediaController.shared.setActivePlayable(nil)
    }
  }

  func currentStatus() -> AudioPlaylistStatus {
    return AudioPlaylistStatus(
      id: id,
      currentIndex: currentTrackIndex,
      trackCount: trackCount,
      currentTime: currentTime,
      duration: duration,
      playing: isPlaying,
      isBuffering: isBuffering,
      isLoaded: isLoaded,
      playbackRate: isPlaying ? ref.rate : currentRate,
      muted: ref.isMuted,
      volume: ref.volume,
      loop: loopMode,
      didJustFinish: false,
      error: nil
    )
  }

  func updateStatus(_ modify: (inout AudioPlaylistStatus) -> Void = { _ in }) {
    var status = currentStatus()
    modify(&status)
    onPlaylistStatusUpdate(status)

    if isActiveForLockScreen {
      MediaController.shared.updateNowPlayingInfo(for: self)
    }
  }

  private func validIndex(_ index: Int) -> Bool {
    return index >= 0 && index < sources.count
  }

  private func emitTrackChanged(previousIndex: Int, currentIndex: Int) {
    onTrackChanged(TrackChangedEvent(previousIndex: previousIndex, currentIndex: currentIndex))
    updateStatus()
  }

  private func rebuildPlaylist(startingAt index: Int) {
    var items = [AVPlayerItem?](repeating: nil, count: sources.count)
    for i in index..<sources.count {
      items[i] = AudioUtils.createAVPlayerItem(from: sources[i])
    }
    playerItems = items

    ref.removeAllItems()
    for i in index..<sources.count {
      if let item = items[i] {
        ref.insert(item, after: nil)
      }
    }
  }

  private func setupPublisher() {
    ref.publisher(for: \.currentItem?.status)
      .sink { [weak self] status in
        guard let self, let status else {
          return
        }
        if status == .readyToPlay {
          self.updateStatus { $0.isLoaded = true }
        }
        if status == .failed, let error = self.ref.currentItem?.error as NSError? {
          self.updateStatus { $0.error = AudioPlaylistError(message: error.localizedDescription, code: error.code) }
        }
      }
      .store(in: &cancellables)

    ref.publisher(for: \.currentItem)
      .sink { [weak self] _ in
        guard let self else {
          return
        }
        let index = self.currentTrackIndex
        if index != self.previousTrackIndex {
          self.emitTrackChanged(previousIndex: self.previousTrackIndex, currentIndex: index)
          self.previousTrackIndex = index
        } else {
          self.updateStatus()
        }
      }
      .store(in: &cancellables)
  }

  private func addPlaybackEndNotification() {
    endObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemDidPlayToEndTime,
      object: nil,
      queue: nil
    ) { [weak self] notification in
      guard let self,
            let item = notification.object as? AVPlayerItem,
            let finishedIndex = self.playerItems.firstIndex(where: { $0 === item }) else {
        return
      }

      let isLastTrack = finishedIndex >= self.sources.count - 1

      switch self.loopMode {
      case .single:
        self.ref.seek(to: .zero)
        self.play(at: self.currentRate)

      case .all:
        if isLastTrack {
          self.skipTo(index: 0)
          self.play(at: self.currentRate)
        }

      case .none:
        if isLastTrack {
          self.updateStatus {
            $0.playing = false
            $0.didJustFinish = true
          }
          self.endSessionUse()
        }
      }
    }
  }

  private func registerTimeObserver() {
    if let timeToken {
      ref.removeTimeObserver(timeToken)
    }

    let updateInterval = interval / 1000
    let interval = CMTime(seconds: updateInterval, preferredTimescale: CMTimeScale(NSEC_PER_SEC))

    timeToken = ref.addPeriodicTimeObserver(forInterval: interval, queue: nil) { [weak self] time in
      guard let self else {
        return
      }
      self.updateStatus { $0.currentTime = time.seconds }
    }
  }

  @JS
  nonisolated var volume: Float {
    get { ref.volume }
    set { ref.volume = newValue }
  }

  func handleMediaServicesReset() {
    // Do not use `isPlaying`. It is false while the player waits to play, for example
    // while it buffers or moves to the next track, and that playlist must resume too.
    let shouldResume = ref.timeControlStatus != .paused
    let index = currentTrackIndex
    let savedTime = currentTime
    let hadCurrentItem = ref.currentItem != nil
    let hadTimeObserver = timeToken != nil
    let volume = ref.volume
    let isMuted = ref.isMuted

    teardownPlayer()

    ref = AVQueuePlayer()
    ref.volume = volume
    ref.isMuted = isMuted
    ref.actionAtItemEnd = loopMode == .single ? .pause : .advance
    setupPublisher()
    if hadTimeObserver {
      registerTimeObserver()
    }

    // A playlist that played to its end has no current item. Do not load its last track again.
    guard hadCurrentItem else {
      playerItems = [AVPlayerItem?](repeating: nil, count: sources.count)
      return
    }

    rebuildPlaylist(startingAt: index)
    let restoredItem = ref.currentItem

    // Wait for the current item, not the rebuilt one: `next()` or `skipTo()` can replace it first.
    ref.publisher(for: \.currentItem?.status)
      .compactMap { $0 }
      .filter { $0 == .readyToPlay }
      .first()
      .sink { [weak self, weak restoredItem] _ in
        guard let self else {
          return
        }
        let time = self.ref.currentItem === restoredItem ? savedTime : 0
        self.restorePlaybackState(time: time, shouldResume: shouldResume)
      }
      .store(in: &cancellables)
  }

  private func teardownPlayer() {
    ref.currentItem?.cancelPendingSeeks()
    if let timeToken {
      ref.removeTimeObserver(timeToken)
      self.timeToken = nil
    }
    cancellables.removeAll()
    ref.pause()
  }

  private func restorePlaybackState(time: Double, shouldResume: Bool) {
    let canSeek = time > 0 && time.isFinite && (duration <= 0 || time < duration)
    guard canSeek else {
      if shouldResume {
        play(at: currentRate)
      }
      return
    }
    let cmTime = CMTime(seconds: time, preferredTimescale: CMTimeScale(NSEC_PER_SEC))
    ref.seek(to: cmTime) { [weak self] _ in
      guard let self, shouldResume else {
        return
      }
      self.play(at: self.currentRate)
    }
  }

  public override func sharedObjectWillRelease() {
    endSessionUse()
    ref.currentItem?.cancelPendingSeeks()
    owningRegistry?.remove(self)
    cancellables.removeAll()

    if let timeToken {
      ref.removeTimeObserver(timeToken)
    }

    if let endObserver {
      NotificationCenter.default.removeObserver(endObserver)
    }

    if isActiveForLockScreen {
      MediaController.shared.setActivePlayable(nil)
    }

    ref.pause()
    ref.removeAllItems()
  }

  func sessionPause(reason: SessionPauseReason) {
    pausePlayback()
  }

  func sessionResume() {
    play(at: currentRate)
  }

  func sessionDuck(_ isDucked: Bool) {
    if isDucked {
      guard volumeBeforeDuck == nil else {
        return
      }
      volumeBeforeDuck = ref.volume
      ref.volume *= 0.5
    } else {
      restoreVolumeAfterDuck()
    }
  }

  func sessionDidFail(_ error: Error) {
    pausePlayback()
    appContext?.jsLogger.warn(
      "[expo-audio] Playback was paused because the audio session could not be activated: \(error.localizedDescription). Another app may hold a higher-priority session (for example, a phone call), or the app tried to activate a non-mixable session in the background. Call `play()` again later."
    )
  }

  func sessionDidEnd() {}
}
