import Combine
import ExpoMediaSession
import ExpoModulesCore

// SwiftPM compiles ExpoAudio and ExpoAudioObjC as separate modules; CocoaPods builds them
// as one pod target where Swift sees the Objective-C source implicitly.
#if canImport(ExpoAudioObjC)
import ExpoAudioObjC
#endif

@SharedObject
public final class AudioPlayer: SharedRef<AVPlayer>, Playable, LockScreenPlayable, SessionCommandTarget {
  @JS
  let id: String = UUID().uuidString
  var shouldCorrectPitch = true
  var pitchCorrectionQuality: AVAudioTimePitchAlgorithm = .timeDomain
  var isActiveForLockScreen = false
  var metadata: Metadata?
  var lockScreenOptions: LockScreenOptions?
  var currentRate: Float = 1.0 {
    didSet {
      currentRate = max(0, currentRate)
    }
  }
  let interval: Double
  var wasPlaying = false
  @JS("paused")
  nonisolated var isPaused: Bool {
    ref.rate == 0.0
  }
  var samplingEnabled = false
  var keepAudioSessionActive = false
  /// Forward-buffer preference. `AVPlayerItem.preferredForwardBufferDuration` is per item and
  /// resets to the default when the item is replaced (source swap, reconnect, media-services
  /// reset), so the value is stored and re-applied to every new item.
  var preferredForwardBufferDuration: TimeInterval = 0 {
    didSet {
      applyPreferredForwardBufferDuration()
    }
  }
  var continuesInBackground = false
  var canStartPlayback: () -> Bool = { true }
  let sessionUse: SessionUseSlot
  // Only touched on the session use queue.
  private var hold: (any SessionHold)?
  // Taken by a pause that hands the session to another module. Only touched on the session use queue.
  private var keptSession: (any SessionHold)?
  private var volumeBeforeDuck: Float?

  var isLooping = false {
    didSet {
      guard isLooping != oldValue else {
        return
      }
      if isLooping {
        ref.actionAtItemEnd = .advance
        enqueueNextLoopItem()
      } else {
        removeQueuedLoopItems()
        ref.actionAtItemEnd = .pause
      }
      updateStatus()
    }
  }

  private var source: AudioSource?

  // MARK: Observers
  private var timeToken: Any?
  private var cancellables = Set<AnyCancellable>()
  private var endObserver: NSObjectProtocol?

  private var audioProcessor: AudioTapProcessor?
  private var tapInstalled = false
  private var shouldInstallAudioTap = false
  weak var owningRegistry: AudioComponentRegistry?

  var duration: Double {
    let seconds = ref.currentItem?.duration.seconds ?? 0.0
    return seconds.isNaN ? 0.0 : seconds
  }

  @JS
  nonisolated var currentTime: Double {
    let seconds = ref.currentItem?.currentTime().seconds ?? 0.0
    return seconds.isNaN ? 0.0 : seconds
  }

  var isLive: Bool {
    ref.currentItem?.duration.isIndefinite ?? false
  }

  var lockScreenPlayer: AVPlayer {
    ref
  }

  var currentOffsetFromLive: Double? {
    // currentDate() blocks until the item has loaded, and a still-loading item looks live too.
    guard let item = ref.currentItem, item.status == .readyToPlay, item.duration.isIndefinite,
      let currentDate = item.currentDate()
    else {
      return nil
    }
    return Date().timeIntervalSince1970 - currentDate.timeIntervalSince1970
  }

  init(
    _ ref: AVPlayer,
    interval: Double,
    source: AudioSource? = nil,
    session: any MediaSessionManaging = MediaSessionManager.shared
  ) {
    self.interval = interval
    self.source = source
    self.sessionUse = SessionUseSlot(session: session, label: "player")
    super.init(ref)
    sessionUse.client = "expo-audio:player:\(id)"
    sessionUse.target = self

    setupPublisher()
  }

  @Event("playbackStatusUpdate")
  var onPlaybackStatusUpdate: (AudioPlayerStatus) -> Void

  @Event("audioSampleUpdate")
  var onAudioSampleUpdate: (AudioSampleEvent) -> Void

  @JS
  nonisolated var isAudioSamplingSupported: Bool {
    true
  }

  @JS
  nonisolated var loop: Bool {
    get { isLooping }
    set { isLooping = newValue }
  }

  @JS
  nonisolated var muted: Bool {
    get { ref.isMuted }
    set { ref.isMuted = newValue }
  }

  @JS("shouldCorrectPitch")
  var shouldCorrectPitchFromJS: Bool {
    get { shouldCorrectPitch }
    set { shouldCorrectPitch = newValue }
  }

  @JS("duration")
  var durationFromJS: Double {
    ref.status == .readyToPlay ? duration : 0.0
  }

  @JS
  nonisolated var playbackRate: Float {
    get { isPlaying ? ref.rate : currentRate }
    set { setPlaybackRate(Double(newValue), pitchCorrectionQuality: pitchCorrectionQuality) }
  }

  @JS("currentStatus")
  var currentStatusFromJS: AudioPlayerStatus {
    currentStatus()
  }

  @JS("isActiveForLockScreen")
  var isActiveForLockScreenFromJS: Bool {
    isActiveForLockScreen
  }

  @JS
  nonisolated func setPlaybackRate(_ rate: Double, _ pitchCorrectionQuality: PitchCorrectionQuality?) {
    setPlaybackRate(rate, pitchCorrectionQuality: pitchCorrectionQuality?.toPitchAlgorithm() ?? .timeDomain)
  }

  @JS
  nonisolated func setAudioSamplingEnabled(_ enabled: Bool) {
    if samplingEnabled != enabled {
      setSamplingEnabled(enabled: enabled)
    }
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

  @JS
  nonisolated var isLoaded: Bool {
    ref.currentItem?.status == .readyToPlay
  }

  @JS("playing")
  nonisolated var isPlaying: Bool {
    ref.timeControlStatus == .playing
  }

  @JS
  nonisolated var isBuffering: Bool {
    ref.isBuffering(isPlaying: isPlaying)
  }

  private var effectiveRate: Float {
    currentRate > 0 ? currentRate : 1.0
  }

  func play(at rate: Float) {
    ref.actionAtItemEnd = isLooping ? .advance : .pause
    if isLooping {
      enqueueNextLoopItem()
    }
    addPlaybackEndNotification()
    registerTimeObserver()
    ref.playImmediately(atRate: rate)

    if isActiveForLockScreen {
      MediaController.shared.updateNowPlayingInfo(for: self)
    }
  }

  func setPlaybackRate(_ rate: Double, pitchCorrectionQuality: AVAudioTimePitchAlgorithm) {
    let playerRate = rate < 0 ? 0.0 : Float(min(rate, 2.0))
    currentRate = playerRate

    if isPlaying {
      ref.rate = playerRate
    }

    if shouldCorrectPitch {
      self.pitchCorrectionQuality = pitchCorrectionQuality
      ref.currentItem?.audioTimePitchAlgorithm = pitchCorrectionQuality
    } else {
      ref.currentItem?.audioTimePitchAlgorithm = .varispeed
    }
  }

  func setSamplingEnabled(enabled: Bool) {
    if samplingEnabled == enabled {
      return
    }
    samplingEnabled = enabled
    if enabled {
      if isLoaded {
        installTap()
      } else {
        shouldInstallAudioTap = true
      }
    } else {
      uninstallTap()
      shouldInstallAudioTap = false
    }
  }

  func currentStatus(knownCurrentTime: Double? = nil) -> AudioPlayerStatus {
    let currentDuration = ref.status == .readyToPlay ? duration : 0.0
    let rate = isPlaying ? ref.rate : currentRate
    return AudioPlayerStatus(
      id: id,
      currentTime: knownCurrentTime ?? currentTime,
      playbackState: statusToString(status: ref.status),
      timeControlStatus: timeControlStatusString(status: ref.timeControlStatus),
      reasonForWaitingToPlay: reasonForWaitingToPlayString(status: ref.reasonForWaitingToPlay),
      mute: ref.isMuted,
      duration: currentDuration,
      playing: isPlaying,
      loop: isLooping,
      didJustFinish: false,
      isLoaded: isLoaded,
      playbackRate: rate,
      shouldCorrectPitch: shouldCorrectPitch,
      isBuffering: isBuffering,
      isLive: isLive,
      currentOffsetFromLive: currentOffsetFromLive,
      error: nil,
      mediaServicesDidReset: false
    )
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

  func updateStatus(currentTime knownCurrentTime: Double? = nil, _ modify: (inout AudioPlayerStatus) -> Void = { _ in }) {
    // Reading currentTime waits on the player's lock while a source swap pauses it.
    var status = currentStatus(knownCurrentTime: knownCurrentTime)
    modify(&status)
    onPlaybackStatusUpdate(status)

    if isActiveForLockScreen {
      MediaController.shared.updateNowPlayingInfo(for: self)
    }
  }

  @JS
  func seekTo(
    seconds: Double,
    toleranceMillisBefore: Double? = nil,
    toleranceMillisAfter: Double? = nil
  ) async {
    let time = CMTime(seconds: seconds, preferredTimescale: CMTimeScale(NSEC_PER_SEC))
    let toleranceBefore = toleranceMillisBefore.map {
      CMTime(seconds: $0 / 1000.0, preferredTimescale: CMTimeScale(NSEC_PER_SEC))
    } ?? CMTime.positiveInfinity
    let toleranceAfter = toleranceMillisAfter.map {
      CMTime(seconds: $0 / 1000.0, preferredTimescale: CMTimeScale(NSEC_PER_SEC))
    } ?? CMTime.positiveInfinity

    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      ref.seek(to: time, toleranceBefore: toleranceBefore, toleranceAfter: toleranceAfter) { [weak self] _ in
        if let self {
          self.updateStatus(currentTime: self.currentTime)
        }
        continuation.resume()
      }
    }
  }

  private func applyPreferredForwardBufferDuration() {
    guard preferredForwardBufferDuration > 0 else {
      return
    }
    ref.currentItem?.preferredForwardBufferDuration = preferredForwardBufferDuration
  }

  private func setupPublisher() {
    ref.publisher(for: \.currentItem?.status)
      .sink { [weak self] status in
        guard let self, let status else {
          return
        }
        if status == .readyToPlay {
          self.updateStatus { $0.isLoaded = true }
          if self.isLooping {
            self.enqueueNextLoopItem()
          }
          if shouldInstallAudioTap || samplingEnabled {
            installTap()
            shouldInstallAudioTap = false
          }
        }
        if status == .failed {
          let error = self.ref.currentItem?.error?.localizedDescription ?? "Unknown error"
          self.updateStatus { $0.error = error }
        }
      }
      .store(in: &cancellables)

    ref.publisher(for: \.currentItem)
      .sink { [weak self] _ in
        guard let self else {
          return
        }
        self.applyPreferredForwardBufferDuration()
        if self.isLooping {
          self.enqueueNextLoopItem()
          self.addPlaybackEndNotification()
        }
        if self.samplingEnabled && self.isLoaded {
          self.uninstallTap()
          self.installTap()
        }
      }
      .store(in: &cancellables)
  }

  func replaceWithPreloadedItem(_ item: AVPlayerItem?) {
    let wasPlaying = ref.timeControlStatus == .playing
    let wasSamplingEnabled = samplingEnabled
    removeQueuedLoopItems()
    ref.pause()

    if samplingEnabled {
      uninstallTap()
    }
    replacePlayerItem(with: item)

    if wasSamplingEnabled {
      shouldInstallAudioTap = true
    }

    if wasPlaying {
      play(at: effectiveRate)
    }
  }

  func replaceCurrentSource(source: AudioSource?) {
    self.source = source
    let wasPlaying = ref.timeControlStatus == .playing
    let wasSamplingEnabled = samplingEnabled
    removeQueuedLoopItems()
    ref.pause()

    if samplingEnabled {
      uninstallTap()
    }
    let item = AudioUtils.createAVPlayerItem(from: source)
    replacePlayerItem(with: item)

    if wasSamplingEnabled {
      shouldInstallAudioTap = true
    }

    if wasPlaying {
      onReady { [weak self] in
        guard let self else { return }
        self.play(at: self.effectiveRate)
      }
    }
  }

  func handleMediaServicesReset() {
    guard let source else {
      updateStatus { $0.mediaServicesDidReset = true }
      return
    }

    // Store these before we reset
    let shouldResume = wasPlaying
    let savedTime = currentTime
    let savedRate = currentRate > 0 ? currentRate : 1.0
    let wasSamplingEnabled = samplingEnabled

    replacePlayer(with: source, restoreSampling: wasSamplingEnabled)

    onReady { [weak self] in
      guard let self else { return }
      self.restorePlaybackState(time: savedTime, shouldResume: shouldResume, rate: savedRate)
      self.wasPlaying = false
      self.updateStatus { $0.mediaServicesDidReset = true }
    }
  }

  private func replacePlayer(with source: AudioSource, restoreSampling: Bool) {
    teardownPlayer()

    ref = AudioUtils.createAVPlayer(from: source)
    setupPublisher()

    if restoreSampling {
      shouldInstallAudioTap = true
    }
  }

  private func teardownPlayer() {
    removeQueuedLoopItems()
    if samplingEnabled {
      uninstallTap()
    }
    if let timeToken {
      ref.removeTimeObserver(timeToken)
      self.timeToken = nil
    }
    if let endObserver {
      NotificationCenter.default.removeObserver(endObserver)
      self.endObserver = nil
    }
    cancellables.removeAll()
    ref.pause()
  }

  private func onReady(_ completion: @escaping () -> Void) {
    ref.publisher(for: \.currentItem?.status)
      .compactMap { $0 }
      .filter { $0 == .readyToPlay }
      .first()
      .sink { _ in completion() }
      .store(in: &cancellables)
  }

  private func restorePlaybackState(time: Double, shouldResume: Bool, rate: Float) {
    let cmTime = CMTime(seconds: time, preferredTimescale: CMTimeScale(NSEC_PER_SEC))
    ref.seek(to: cmTime) { [weak self] _ in
      guard let self, shouldResume else { return }
      self.play(at: rate)
    }
  }

  private func installTap() {
    guard isLoaded else {
      shouldInstallAudioTap = true
      return
    }

    guard audioProcessor?.isTapInstalled != true else {
      tapInstalled = true
      return
    }

    if let audioProcessor {
      audioProcessor.invalidate()
    }

    audioProcessor = AudioTapProcessor(player: ref)
    let success = audioProcessor?.installTap() ?? false
    tapInstalled = success

    if success {
      audioProcessor?.sampleBufferCallback = { [weak self] buffer, frameCount, timestamp in
        guard let self = self,
          let audioBuffer = buffer?.pointee,
          let data = audioBuffer.mData,
          self.samplingEnabled else {
          return
        }

        let channelCount = Int(audioBuffer.mNumberChannels)
        let dataPointer = data.assumingMemoryBound(to: Float.self)

        let channels = (0..<channelCount).map { channelIndex in
          let channelData = stride(from: channelIndex, to: Int(frameCount), by: channelCount).map { frameIndex in
            dataPointer[frameIndex]
          }
          return AudioSampleChannel(frames: channelData)
        }

        self.onAudioSampleUpdate(AudioSampleEvent(channels: channels, timestamp: timestamp))
      }
    }
  }

  private func uninstallTap() {
    tapInstalled = false
    audioProcessor?.uninstallTap()
    audioProcessor?.sampleBufferCallback = nil
  }

  private func replacePlayerItem(with item: AVPlayerItem?) {
    if let queuePlayer = ref as? AVQueuePlayer {
      queuePlayer.removeAllItems()
      if let item {
        queuePlayer.insert(item, after: nil)
      }
    } else {
      ref.replaceCurrentItem(with: item)
    }
  }

  private func enqueueNextLoopItem() {
    guard let queuePlayer = ref as? AVQueuePlayer,
      let currentItem = queuePlayer.currentItem else {
      return
    }

    guard queuePlayer.items().count <= 1 else {
      return
    }
    let nextItem = AVPlayerItem(asset: currentItem.asset)
    nextItem.audioTimePitchAlgorithm = currentItem.audioTimePitchAlgorithm
    nextItem.preferredForwardBufferDuration = currentItem.preferredForwardBufferDuration
    queuePlayer.insert(nextItem, after: currentItem)
  }

  private func removeQueuedLoopItems() {
    guard let queuePlayer = ref as? AVQueuePlayer else {
      return
    }

    for item in queuePlayer.items() where item != queuePlayer.currentItem {
      queuePlayer.remove(item)
    }
  }

  private func addPlaybackEndNotification() {
    if let endObserver {
      NotificationCenter.default.removeObserver(endObserver)
    }

    endObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemDidPlayToEndTime,
      object: nil,
      queue: nil
    ) { [weak self] notification in
      guard let self,
        let finishedItem = notification.object as? AVPlayerItem else {
        return
      }

      guard let queuePlayer = self.ref as? AVQueuePlayer,
        finishedItem == queuePlayer.currentItem || queuePlayer.items().contains(finishedItem) else {
        return
      }

      if !self.isLooping {
        let currentTime = finishedItem.duration.seconds
        self.updateStatus(currentTime: currentTime.isNaN ? 0.0 : currentTime) {
          $0.playing = false
          $0.didJustFinish = true
        }
        self.endSessionUse()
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

      self.updateStatus(currentTime: time.seconds)
    }
  }

  @JS
  nonisolated var volume: Float {
    get { ref.volume }
    set { ref.volume = newValue }
  }

  func play() {
    guard canStartPlayback() else {
      return
    }
    sessionUse.sync {
      sessionUse.begin(sessionRequirements)
      releaseKeptSessionOnQueue()
      restoreVolumeAfterDuck()
      if keepAudioSessionActive && hold == nil {
        hold = sessionUse.session.hold(client: sessionUse.client)
      }
      play(at: effectiveRate)
    }
  }

  func pause() {
    pause(deactivatingSession: true)
  }

  func pause(deactivatingSession: Bool) {
    sessionUse.sync {
      ref.pause()
      if deactivatingSession {
        releaseKeptSessionOnQueue()
      } else if sessionUse.hasUse && !keepAudioSessionActive {
        // Taken before the use ends, so the session never has zero uses and is not released.
        keptSession = sessionUse.session.hold(client: sessionUse.client)
      }
      endUseOnQueue()
    }
  }

  func endSessionUse() {
    sessionUse.sync {
      endUseOnQueue()
    }
  }

  func releaseHold() {
    sessionUse.sync {
      hold?.release()
      hold = nil
      releaseKeptSessionOnQueue()
    }
  }

  func releaseKeptSession() {
    sessionUse.sync {
      releaseKeptSessionOnQueue()
    }
  }

  private func releaseKeptSessionOnQueue() {
    keptSession?.release()
    keptSession = nil
  }

  func setContinuesInBackground(_ continuesInBackground: Bool) {
    sessionUse.sync {
      self.continuesInBackground = continuesInBackground
      sessionUse.update(sessionRequirements)
    }
  }

  private var sessionRequirements: SessionRequirements {
    SessionRequirements(continuesInBackground: continuesInBackground)
  }

  private func endUseOnQueue() {
    sessionUse.end()
    restoreVolumeAfterDuck()
  }

  private func restoreVolumeAfterDuck() {
    if let volumeBeforeDuck {
      ref.volume = volumeBeforeDuck
      self.volumeBeforeDuck = nil
    }
  }

  public override func sharedObjectWillRelease() {
    endSessionUse()
    releaseHold()
    ref.currentItem?.cancelPendingSeeks()
    owningRegistry?.remove(self)

    if isActiveForLockScreen {
      MediaController.shared.setActivePlayable(nil)
    }

    teardownPlayer()

    audioProcessor?.invalidate()
    audioProcessor = nil
  }

  func sessionPause(reason: SessionPauseReason) {
    ref.pause()
  }

  func sessionResume() {
    play(at: effectiveRate)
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
    ref.pause()
    appContext?.jsLogger.warn(
      "[expo-audio] Playback was paused because the audio session could not be activated: \(error.localizedDescription). Another app may hold a higher-priority session (for example, a phone call), or the app tried to activate a non-mixable session in the background. Call `play()` again later."
    )
  }

  func sessionDidEnd() {}
}
