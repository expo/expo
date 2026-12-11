package expo.modules.audio

import android.Manifest
import android.content.ContentResolver
import android.content.Context
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import androidx.media3.common.C.CONTENT_TYPE_DASH
import androidx.media3.common.C.CONTENT_TYPE_HLS
import androidx.media3.common.C.CONTENT_TYPE_OTHER
import androidx.media3.common.C.CONTENT_TYPE_SS
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.Player
import androidx.media3.common.util.Util
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.dash.DashMediaSource
import androidx.media3.exoplayer.hls.HlsMediaSource
import androidx.media3.exoplayer.smoothstreaming.SsMediaSource
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.mp3.Mp3Extractor
import androidx.media3.extractor.ts.AdtsExtractor
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.DelicateCoroutinesApi
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.GlobalScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class AudioModule : Module() {
  private lateinit var audioManager: AudioManager
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val httpClient = OkHttpClient()

  private val players = ConcurrentHashMap<String, AudioPlayer>()
  private val recorders = ConcurrentHashMap<String, AudioRecorder>()
  private val playlists = ConcurrentHashMap<String, AudioPlaylist>()
  private var shouldPlayInBackground = false
  private var audioEnabled = true
  private var shouldRouteThroughEarpiece = false
  private var focusAcquired = false
  private var interruptionMode: InterruptionMode? = null
  private var allowsBackgroundRecording = false
  private var playsInSilentMode = true

  private val allPlayables: Sequence<Playable>
    get() = players.values.asSequence() + playlists.values.asSequence()

  private val allLockScreenPlayables: Sequence<LockScreenPlayable>
    get() = sequence {
      yieldAll(players.values)
      yieldAll(playlists.values)
    }

  private val ringerModeReceiver = RingerModeReceiver {
    if (playsInSilentMode) {
      return@RingerModeReceiver
    }
    appContext.mainQueue.launch {
      allPlayables.forEach { playable ->
        if (playable.isPlaying) {
          playable.pause()
        }
      }
    }
  }

  private var audioFocusRequest: AudioFocusRequest? = null
  private var focusRequestRegistered = false
  private var registeredAudioFocusGain: Int? = null
  private var shouldRefreshFocusOnGain = false
  private val audioSessionActivityKeepers = mutableSetOf<String>()
  private val audioFocusChangeListener = AudioManager.OnAudioFocusChangeListener { focusChange ->
    appContext.mainQueue.launch {
      if (!focusRequestRegistered) {
        return@launch
      }
      when (focusChange) {
        AudioManager.AUDIOFOCUS_LOSS -> {
          releaseAudioFocus()
          allPlayables.forEach { playable ->
            playable.isPaused = false
            playable.pause()
          }
        }

        AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
          focusAcquired = false
          allPlayables.forEach { playable ->
            if (playable.isPlaying) {
              playable.isPaused = true
              playable.pause()
            }
          }
        }

        AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
          if (interruptionMode == InterruptionMode.DUCK_OTHERS) {
            allPlayables.forEach { playable ->
              playable.setVolume(playable.previousVolume * 0.5f, rememberVolume = false)
            }
          } else {
            focusAcquired = false
            allPlayables.forEach { playable ->
              if (playable.isPlaying) {
                playable.isPaused = true
                playable.pause()
              }
            }
          }
        }

        AudioManager.AUDIOFOCUS_GAIN -> {
          focusAcquired = true

          if (shouldRefreshFocusOnGain) {
            val playablesToResume = allPlayables.filter { it.shouldResumeAfterFocus() }.toList()
            shouldRefreshFocusOnGain = false
            releaseAudioFocus()
            allPlayables.forEach { playable ->
              playable.setVolume(playable.previousVolume)
            }

            if (playablesToResume.isEmpty() && audioSessionActivityKeepers.isEmpty()) {
              return@launch
            }

            if (!audioEnabled || !shouldPlayInSilentMode()) {
              playablesToResume.forEach { playable ->
                playable.isPaused = false
                playable.pause()
              }
              return@launch
            }

            when (requestAudioFocus()) {
              AudioFocusResult.GRANTED,
              AudioFocusResult.NOT_REQUESTED -> resumeInterruptedPlayables(playablesToResume)
              AudioFocusResult.DELAYED -> playablesToResume.forEach { playable ->
                playable.isPaused = true
                playable.pause()
              }
              AudioFocusResult.FAILED -> playablesToResume.forEach { playable ->
                playable.isPaused = false
                playable.pause()
              }
            }
            return@launch
          }

          if (!audioEnabled || !shouldPlayInSilentMode()) {
            return@launch
          }

          allPlayables.forEach { playable ->
            playable.setVolume(playable.previousVolume)
            if (playable.isPaused) {
              playable.isPaused = false
              playable.play()
            }
          }
        }
      }
    }
  }

  private fun releaseAudioFocusIfUnused() {
    if (!focusRequestRegistered || audioSessionActivityKeepers.isNotEmpty()) {
      return
    }

    val focusIsStillNeeded = if (focusAcquired) {
      allPlayables.any { it.isPlaying || it.hasActivePlaybackIntent() }
    } else {
      allPlayables.any { it.shouldResumeAfterFocus() }
    }
    if (!focusIsStillNeeded) {
      releaseAudioFocus()
    }
  }

  private fun Playable.hasActivePlaybackIntent(): Boolean {
    return player.playWhenReady &&
      player.playerError == null &&
      (player.playbackState == Player.STATE_BUFFERING || player.playbackState == Player.STATE_READY)
  }

  private fun Playable.shouldResumeAfterFocus(): Boolean {
    return isPaused || hasActivePlaybackIntent()
  }

  private fun shouldPlayInSilentMode(): Boolean {
    return playsInSilentMode || audioManager.ringerMode == AudioManager.RINGER_MODE_NORMAL
  }

  private enum class AudioFocusResult { GRANTED, DELAYED, FAILED, NOT_REQUESTED }

  private fun audioFocusGainForMode(mode: InterruptionMode?): Int? = mode?.toAudioFocusGain()

  private fun requestAudioFocus(): AudioFocusResult {
    if (focusAcquired) {
      return AudioFocusResult.GRANTED
    }
    if (!audioEnabled) {
      return AudioFocusResult.NOT_REQUESTED
    }

    val requestType = audioFocusGainForMode(interruptionMode) ?: return AudioFocusResult.NOT_REQUESTED

    val result = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      audioFocusRequest = AudioFocusRequest.Builder(requestType).run {
        setAudioAttributes(
          AudioAttributes.Builder()
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build()
        )
        setAcceptsDelayedFocusGain(true)
        setOnAudioFocusChangeListener(audioFocusChangeListener)
        build()
      }
      audioFocusRequest?.let {
        audioManager.requestAudioFocus(it)
      } ?: AudioManager.AUDIOFOCUS_REQUEST_FAILED
    } else {
      @Suppress("DEPRECATION")
      audioManager.requestAudioFocus(audioFocusChangeListener, AudioManager.STREAM_MUSIC, requestType)
    }

    return when (result) {
      AudioManager.AUDIOFOCUS_REQUEST_GRANTED -> {
        shouldRefreshFocusOnGain = false
        focusRequestRegistered = true
        registeredAudioFocusGain = requestType
        focusAcquired = true
        AudioFocusResult.GRANTED
      }
      // The system can grant focus later through the listener, so this is not a failure.
      AudioManager.AUDIOFOCUS_REQUEST_DELAYED -> {
        shouldRefreshFocusOnGain = false
        focusRequestRegistered = true
        registeredAudioFocusGain = requestType
        focusAcquired = false
        AudioFocusResult.DELAYED
      }
      else -> {
        appContext.jsLogger?.warn(
          "expo-audio couldn't acquire audio focus, so playback won't start. On Android an app can't " +
            "play in the background without an active media playback foreground service. Call " +
            "setActiveForLockScreen(true) on the player to keep playback alive in the background."
        )
        AudioFocusResult.FAILED
      }
    }
  }

  private fun releaseAudioFocus() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      audioFocusRequest?.let {
        audioManager.abandonAudioFocusRequest(it)
      }
      audioFocusRequest = null
    } else {
      if (focusRequestRegistered) {
        @Suppress("DEPRECATION")
        audioManager.abandonAudioFocus(audioFocusChangeListener)
      }
    }
    focusRequestRegistered = false
    registeredAudioFocusGain = null
    shouldRefreshFocusOnGain = false
    focusAcquired = false
  }

  // Called on the main thread, from JS and from outside it (see `Playable.onPlayRequest`).
  private fun playWithAudioFocus(playable: Playable) {
    if (!audioEnabled) {
      Log.e(TAG, "Audio has been disabled. Re-enable to start playing")
      return
    }
    if (!shouldPlayInSilentMode()) {
      return
    }
    val focusResult = requestAudioFocus()
    if (focusResult == AudioFocusResult.FAILED) {
      return
    }
    (playable as? AudioPlayer)?.let { registerAudioSessionActivityKeeper(it) }
    if (focusResult == AudioFocusResult.DELAYED) {
      // The AUDIOFOCUS_GAIN branch starts it once the system grants focus.
      playable.isPaused = true
      return
    }
    playable.play()
  }

  private fun registerAudioSessionActivityKeeper(player: AudioPlayer) {
    if (player.keepAudioSessionActive) {
      audioSessionActivityKeepers.add(player.id)
    }
  }

  private fun removePlayer(playerId: String) {
    players.remove(playerId)
    audioSessionActivityKeepers.remove(playerId)
    releaseAudioFocusIfUnused()
  }

  private fun updateAudioFocusForModeChange(previousMode: InterruptionMode?) {
    if (audioFocusGainForMode(previousMode) == audioFocusGainForMode(interruptionMode)) {
      return
    }

    runOnMain {
      if (focusRequestRegistered && !focusAcquired) {
        val hasPlaybackIntent = audioSessionActivityKeepers.isNotEmpty() || allPlayables.any { it.shouldResumeAfterFocus() }
        if (!hasPlaybackIntent) {
          releaseAudioFocus()
          return@runOnMain
        }
        shouldRefreshFocusOnGain = registeredAudioFocusGain != audioFocusGainForMode(interruptionMode)
        return@runOnMain
      }

      val playablesWithPlaybackIntent = allPlayables.filter { it.hasActivePlaybackIntent() }.toList()
      if (playablesWithPlaybackIntent.isEmpty() && audioSessionActivityKeepers.isEmpty() && !focusAcquired) {
        return@runOnMain
      }
      releaseAudioFocus()

      if (playablesWithPlaybackIntent.isNotEmpty() || audioSessionActivityKeepers.isNotEmpty()) {
        val focusResult = requestAudioFocus()
        allPlayables.forEach { playable ->
          playable.setVolume(playable.previousVolume)
        }
        when (focusResult) {
          AudioFocusResult.GRANTED,
          AudioFocusResult.NOT_REQUESTED -> Unit
          AudioFocusResult.DELAYED -> {
            playablesWithPlaybackIntent.forEach { playable ->
              playable.isPaused = true
              playable.pause()
            }
          }
          AudioFocusResult.FAILED -> {
            playablesWithPlaybackIntent.forEach { playable ->
              playable.isPaused = false
              playable.pause()
            }
          }
        }
      }
    }
  }

  private fun resumeInterruptedPlayables(playables: List<Playable>) {
    val canResume = audioEnabled && shouldPlayInSilentMode()
    playables.forEach { playable ->
      playable.setVolume(playable.previousVolume)
      playable.isPaused = false
      if (canResume) {
        playable.play()
      }
    }
  }

  @OptIn(DelicateCoroutinesApi::class)
  override fun definition() = ModuleDefinition {
    Name("ExpoAudio")

    OnCreate {
      audioManager = appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      context.registerReceiver(ringerModeReceiver, IntentFilter(AudioManager.RINGER_MODE_CHANGED_ACTION))
    }

    AsyncFunction("setAudioModeAsync") { mode: AudioMode ->
      val previousInterruptionMode = interruptionMode
      shouldPlayInBackground = mode.shouldPlayInBackground ?: shouldPlayInBackground
      interruptionMode = mode.interruptionMode ?: previousInterruptionMode
      playsInSilentMode = mode.playsInSilentMode ?: playsInSilentMode
      mode.shouldRouteThroughEarpiece?.let { updatePlaySoundThroughEarpiece(it) }
      allowsBackgroundRecording = mode.allowsBackgroundRecording ?: allowsBackgroundRecording

      recorders.values.forEach { recorder ->
        recorder.useForegroundService = allowsBackgroundRecording
      }

      allLockScreenPlayables.forEach { playable ->
        playable.serviceConnection.playsInSilentMode = playsInSilentMode
        playable.serviceConnection.playbackServiceBinder?.service?.playsInSilentMode = playsInSilentMode
      }

      if (!shouldPlayInSilentMode()) {
        runOnMain {
          allPlayables.forEach { playable ->
            if (playable.isPlaying) {
              playable.pause()
            }
          }
        }
      }

      updateAudioFocusForModeChange(previousInterruptionMode)
    }

    AsyncFunction("setIsAudioActiveAsync") { enabled: Boolean ->
      audioEnabled = enabled
      if (!enabled) {
        runOnMain {
          audioSessionActivityKeepers.clear()
          releaseAudioFocus()
          allPlayables.forEach {
            it.isPaused = false
            if (it.isPlaying) {
              it.pause()
            }
          }
        }
      }
    }

    AsyncFunction("requestRecordingPermissionsAsync") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.RECORD_AUDIO)
    }

    AsyncFunction("requestNotificationPermissionsAsync") { promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.POST_NOTIFICATIONS)
    }

    AsyncFunction("getRecordingPermissionsAsync") { promise: Promise ->
      Permissions.getPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.RECORD_AUDIO)
    }

    AsyncFunction("preload") Coroutine { source: AudioSource, _: Double ->
      val uriString = source.uri ?: return@Coroutine
      val uri = resolveSourceUri(uriString)
      val factory = when (uri.scheme) {
        "http", "https" -> httpDataSourceFactory(source.headers)
        else -> DefaultDataSource.Factory(context)
      }
      AudioPreloadManager.preload(uriString, uri, factory)
    }

    AsyncFunction("clearPreloadedSource") Coroutine { source: AudioSource ->
      val uri = source.uri ?: return@Coroutine
      AudioPreloadManager.clearSource(uri)
    }

    AsyncFunction("clearAllPreloadedSources") Coroutine { ->
      AudioPreloadManager.clearAll()
    }

    AsyncFunction("getPreloadedSources") {
      AudioPreloadManager.getPreloadedSources()
    }

    OnActivityEntersBackground {
      if (!shouldPlayInBackground) {
        if (audioSessionActivityKeepers.isEmpty()) {
          releaseAudioFocus()
        }
        allPlayables.forEach { playable ->
          if (playable.isPlaying) {
            playable.isPaused = true
            playable.pause()
          }
        }
      }
      if (!allowsBackgroundRecording) {
        recorders.values.forEach { recorder ->
          recorder.pauseForSystem()
        }
      }
    }

    OnActivityEntersForeground {
      if (!shouldPlayInBackground) {
        if (!shouldPlayInSilentMode()) {
          return@OnActivityEntersForeground
        }

        val interruptedPlayables = allPlayables.filter { it.isPaused }.toList()
        if (interruptedPlayables.isNotEmpty()) {
          when (requestAudioFocus()) {
            AudioFocusResult.GRANTED,
            AudioFocusResult.NOT_REQUESTED -> resumeInterruptedPlayables(interruptedPlayables)
            AudioFocusResult.DELAYED -> Unit
            AudioFocusResult.FAILED -> interruptedPlayables.forEach { it.isPaused = false }
          }
        }
      }
      if (!allowsBackgroundRecording) {
        recorders.values.forEach { recorder ->
          recorder.resumeAfterSystemPause()
        }
      }
      if (shouldRouteThroughEarpiece) {
        updatePlaySoundThroughEarpiece(true)
      }
    }

    OnDestroy {
      context.unregisterReceiver(ringerModeReceiver)
      GlobalScope.launch(Dispatchers.Main) {
        audioSessionActivityKeepers.clear()
        releaseAudioFocus()
        players.values.forEach {
          it.ref.stop()
        }

        playlists.values.forEach {
          it.ref.stop()
        }

        recorders.values.forEach {
          it.stopRecording()
        }
        AudioPreloadManager.clearAll()
      }
    }

    Class(AudioPlayer::class) {
      Constructor { source: AudioSource?, updateInterval: Double, keepAudioSessionActive: Boolean, preferredForwardBufferDuration: Double, /* allowsExternalPlayback - iOS only */ _: Boolean?, enableConstantBitrateSeeking: Boolean? ->
        val constantBitrateSeeking = enableConstantBitrateSeeking ?: false
        val mediaSource = createMediaItem(source, constantBitrateSeeking)
        val bufferDurationMs = (preferredForwardBufferDuration * 1000).toLong()
        runOnMain {
          val player = AudioPlayer(
            context,
            appContext,
            mediaSource,
            updateInterval,
            bufferDurationMs,
            constantBitrateSeeking
          )
          player.keepAudioSessionActive = keepAudioSessionActive

          val playerId = player.id
          player.onRelease = {
            // The app context's main queue is cancelled during reload, so release bookkeeping must
            // use the same reload-safe scope as BaseAudioPlayer.sharedObjectDidRelease().
            GlobalScope.launch(Dispatchers.Main) {
              removePlayer(playerId)
            }
          }
          player.onPlaybackStateChange = { isPlaying ->
            if (!isPlaying) {
              releaseAudioFocusIfUnused()
            }
          }
          player.onPlayRequest = { playWithAudioFocus(player) }
          players[player.id] = player
          player
        }
      }

      Property("id") { player ->
        player.id
      }

      Property("isBuffering") { player ->
        runOnMain {
          player.ref.playbackState == Player.STATE_BUFFERING
        }
      }

      Property("currentStatus") { player ->
        runOnMain {
          player.currentStatus()
        }
      }

      Property("isAudioSamplingSupported") { _ ->
        true
      }

      Property("loop") { player ->
        runOnMain {
          player.ref.repeatMode == Player.REPEAT_MODE_ONE
        }
      }.set { player, isLooping: Boolean ->
        runOnMain {
          player.ref.repeatMode = if (isLooping) {
            Player.REPEAT_MODE_ONE
          } else {
            Player.REPEAT_MODE_OFF
          }
        }
      }

      Property("isLoaded") { player ->
        runOnMain {
          player.ref.playbackState == Player.STATE_READY
        }
      }

      Property("playing") { player ->
        runOnMain {
          player.ref.isPlaying
        }
      }

      Property("paused") { player ->
        runOnMain {
          !player.ref.isPlaying
        }
      }

      Property("muted") { player ->
        player.isMuted
      }.set { player, muted: Boolean? ->
        val newMuted = muted ?: false
        player.isMuted = newMuted
        player.setVolume(
          if (newMuted) {
            0f
          } else {
            player.previousVolume
          }
        )
      }

      Property("shouldCorrectPitch") { player ->
        player.preservesPitch
      }.set { player, preservesPitch: Boolean ->
        player.preservesPitch = preservesPitch
      }

      Property("currentTime") { player ->
        runOnMain {
          player.currentTime
        }
      }

      Property("duration") { player ->
        runOnMain {
          player.duration
        }
      }

      Property("playbackRate") { player ->
        runOnMain {
          player.ref.playbackParameters.speed
        }
      }.set { player: AudioPlayer, rate: Float ->
        appContext.mainQueue.launch {
          player.setPlaybackRate(rate)
        }
      }

      Property("volume") { player ->
        runOnMain {
          player.ref.volume
        }
      }.set { ref, volume: Float? ->
        ref.setVolume(volume)
      }

      Property("isActiveForLockScreen") { player ->
        runOnMain {
          player.isActiveForLockScreen
        }
      }

      Function("play") { player: AudioPlayer ->
        runOnMain {
          playWithAudioFocus(player)
        }
      }

      Function("pause") { player: AudioPlayer ->
        runOnMain {
          player.isPaused = false
          player.ref.pause()
          releaseAudioFocusIfUnused()
        }
      }

      Function("replace") { player: AudioPlayer, source: AudioSource? ->
        runOnMain {
          if (player.ref.availableCommands.contains(Player.COMMAND_CHANGE_MEDIA_ITEMS)) {
            if (source == null) {
              player.clearMediaSource()
              player.isPaused = false
              releaseAudioFocusIfUnused()
              return@runOnMain
            }
            val mediaSource = createMediaItem(source, player.enableConstantBitrateSeeking)
            val wasPlaying = player.ref.isPlaying
            mediaSource?.let {
              player.setMediaSource(it)
              if (wasPlaying) {
                if (!shouldPlayInSilentMode()) {
                  return@runOnMain
                }
                if (!focusAcquired && requestAudioFocus() == AudioFocusResult.FAILED) {
                  return@runOnMain
                }
                player.ref.play()
              }
            }
          }
        }
      }

      Function("setActiveForLockScreen") { ref: AudioPlayer, active: Boolean, metadata: Metadata?, options: AudioLockScreenOptions? ->
        runOnMain {
          ref.setActiveForLockScreen(active, metadata, options)
        }
      }

      Function("updateLockScreenMetadata") { ref: AudioPlayer, metadata: Metadata ->
        runOnMain {
          ref.updateLockScreenMetadata(metadata)
        }
      }

      Function("clearLockScreenControls") { ref: AudioPlayer ->
        runOnMain {
          ref.clearLockScreenControls()
        }
      }

      Function("setAudioSamplingEnabled") { player: AudioPlayer, enabled: Boolean ->
        runOnMain {
          player.setSamplingEnabled(enabled)
        }
      }

      AsyncFunction("seekTo") { player: AudioPlayer, seekTime: Double, _: Double?, _: Double? ->
        player.seekTo(seekTime)
      }.runOnQueue(Queues.MAIN)

      Function("setPlaybackRate") { player: AudioPlayer, rate: Float ->
        appContext.mainQueue.launch {
          player.setPlaybackRate(rate)
        }
      }

      Function("remove") { player: AudioPlayer ->
        runOnMain {
          removePlayer(player.id)
        }
      }
    }

    Class(AudioRecorder::class) {
      Constructor { options: RecordingOptions ->
        val recorder = AudioRecorder(
          appContext.throwingActivity.applicationContext,
          appContext,
          options
        )
        recorder.useForegroundService = allowsBackgroundRecording
        recorders[recorder.id] = recorder
        recorder
      }

      Property("id") { recorder ->
        recorder.id
      }

      Property("uri") { recorder ->
        recorder.filePath?.let {
          Uri.fromFile(File(it)).toString()
        } ?: ""
      }

      Property("isRecording") { recorder ->
        recorder.isRecording
      }

      Property("currentTime") { recorder ->
        recorder.getCurrentTimeSeconds()
      }

      AsyncFunction("prepareToRecordAsync") Coroutine { recorder: AudioRecorder, options: RecordingOptions? ->
        checkRecordingPermission()
        recorder.prepareRecording(options)
      }

      Function("record") { recorder: AudioRecorder, options: RecordOptions? ->
        checkRecordingPermission()
        if (recorder.isPrepared) {
          recorder.recordWithOptions(options?.atTime, options?.forDuration)
        }
      }

      Function("recordForDuration") { recorder: AudioRecorder, seconds: Double ->
        checkRecordingPermission()
        if (recorder.isPrepared) {
          recorder.recordForDuration(seconds)
        }
      }

      Function("pause") { recorder: AudioRecorder ->
        checkRecordingPermission()
        recorder.pauseRecording()
      }

      AsyncFunction("stop") { recorder: AudioRecorder ->
        checkRecordingPermission()
        recorder.stopRecording()
      }

      Function("getStatus") { recorder: AudioRecorder ->
        recorder.getAudioRecorderStatus()
      }

      AsyncFunction("getCurrentInput") { recorder: AudioRecorder ->
        recorder.getCurrentInput(audioManager)
      }

      Function("getAvailableInputs") { recorder: AudioRecorder ->
        return@Function recorder.getAvailableInputs(audioManager)
      }

      Function("setInput") { recorder: AudioRecorder, input: String ->
        recorder.setInput(input, audioManager)
      }

      Function("startRecordingAtTime") { recorder: AudioRecorder, seconds: Double ->
        checkRecordingPermission()
        if (recorder.isPrepared) {
          recorder.startRecordingAtTime(seconds)
        }
      }
    }

    Class(AudioStream::class) {
      Constructor { options: AudioStreamOptions ->
        AudioStream(appContext, options)
      }

      Property("id") { stream: AudioStream ->
        stream.id
      }

      Property("sampleRate") { stream: AudioStream ->
        stream.sampleRate
      }

      Property("channels") { stream: AudioStream ->
        stream.channels
      }

      Property("isStreaming") { stream: AudioStream ->
        stream.isStreaming
      }

      AsyncFunction("start") Coroutine { stream: AudioStream ->
        checkRecordingPermission()
        stream.start()
      }

      Function("stop") { stream: AudioStream ->
        stream.stop()
      }

      AsyncFunction("startFileRecordingAsync") Coroutine { stream: AudioStream, options: AudioStreamFileRecordingOptions? ->
        val opts = options ?: AudioStreamFileRecordingOptions()
        val format = opts.format
        val file = opts.uri?.let { uri ->
          val ext = File(uri.toURI()).extension.lowercase()
          if (ext != format.fileExtension) {
            throw AudioStreamFileException(
              "The URI '${File(uri.toURI()).name}' has extension '.$ext' but the chosen format is '${format.value}'. Change the URI extension or the format to match."
            )
          }
          File(uri.toURI())
        } ?: run {
          val parentDir = when (opts.directory ?: RecordingDirectory.CACHE) {
            RecordingDirectory.CACHE -> appContext.cacheDirectory
            RecordingDirectory.DOCUMENT -> appContext.persistentFilesDirectory
          }
          val dir = File(parentDir, "AudioStream")
          dir.mkdirs()
          File(dir, "stream-${UUID.randomUUID()}.${format.fileExtension}")
        }
        AudioStreamFileRecordingStartResult().apply {
          uri = stream.startFileRecording(file, format)
        }
      }

      AsyncFunction("stopFileRecordingAsync") Coroutine { stream: AudioStream ->
        stream.stopFileRecording()
      }
    }

    Class(AudioPlaylist::class) {
      Constructor { sources: List<AudioSource>, updateInterval: Double, loop: LoopMode, enableConstantBitrateSeeking: Boolean? ->
        val constantBitrateSeeking = enableConstantBitrateSeeking ?: false
        runOnMain {
          val playlist = AudioPlaylist(
            context,
            appContext,
            sources,
            updateInterval
          )
          playlist.loopMode = loop
          playlist.setMediaSourceCreator { source ->
            createMediaItem(source, constantBitrateSeeking)
          }
          playlist.loadInitialPlaylist()
          playlist.onPlaybackStateChange = { isPlaying ->
            if (!isPlaying) {
              releaseAudioFocusIfUnused()
            }
          }
          playlist.onPlayRequest = { playWithAudioFocus(playlist) }
          playlists[playlist.id] = playlist
          playlist
        }
      }

      Property("id") { playlist ->
        playlist.id
      }

      Property("currentIndex") { playlist ->
        runOnMain {
          playlist.currentTrackIndex
        }
      }

      Property("trackCount") { playlist ->
        runOnMain {
          playlist.trackCount
        }
      }

      Property("sources") { playlist ->
        playlist.getSources()
      }

      Property("playing") { playlist ->
        runOnMain {
          playlist.ref.isPlaying
        }
      }

      Property("muted") { playlist ->
        playlist.isMuted
      }.set { playlist, muted: Boolean? ->
        val newMuted = muted ?: false
        playlist.isMuted = newMuted
        playlist.setVolume(
          if (newMuted) {
            0f
          } else {
            playlist.previousVolume
          }
        )
      }

      Property("isLoaded") { playlist ->
        runOnMain {
          playlist.ref.playbackState == Player.STATE_READY
        }
      }

      Property("isBuffering") { playlist ->
        runOnMain {
          playlist.ref.playbackState == Player.STATE_BUFFERING
        }
      }

      Property("currentTime") { playlist ->
        runOnMain {
          playlist.currentTime
        }
      }

      Property("duration") { playlist ->
        runOnMain {
          playlist.duration
        }
      }

      Property("volume") { playlist ->
        runOnMain {
          playlist.ref.volume
        }
      }.set { playlist, volume: Float? ->
        playlist.setVolume(volume)
      }

      Property("playbackRate") { playlist ->
        runOnMain {
          playlist.ref.playbackParameters.speed
        }
      }.set { playlist, rate: Float ->
        appContext.mainQueue.launch {
          playlist.setPlaybackRate(rate)
        }
      }

      Property("loop") { playlist ->
        runOnMain {
          playlist.loopMode.value
        }
      }.set { playlist, mode: LoopMode ->
        runOnMain {
          playlist.loopMode = mode
        }
      }

      Property("currentStatus") { playlist ->
        runOnMain {
          playlist.currentStatus()
        }
      }

      Property("isActiveForLockScreen") { playlist ->
        runOnMain {
          playlist.isActiveForLockScreen
        }
      }

      Function("play") { playlist: AudioPlaylist ->
        runOnMain {
          playWithAudioFocus(playlist)
        }
      }

      Function("pause") { playlist: AudioPlaylist ->
        runOnMain {
          playlist.isPaused = false
          playlist.ref.pause()
          releaseAudioFocusIfUnused()
        }
      }

      Function("next") { playlist: AudioPlaylist ->
        runOnMain {
          playlist.next()
        }
      }

      Function("previous") { playlist: AudioPlaylist ->
        runOnMain {
          playlist.previous()
        }
      }

      Function("skipTo") { playlist: AudioPlaylist, index: Int ->
        runOnMain {
          playlist.skipTo(index)
        }
      }

      AsyncFunction("seekTo") { playlist: AudioPlaylist, seconds: Double ->
        playlist.seekTo(seconds)
      }.runOnQueue(Queues.MAIN)

      Function("add") { playlist: AudioPlaylist, source: AudioSource ->
        runOnMain {
          playlist.add(source)
        }
      }

      Function("insert") { playlist: AudioPlaylist, source: AudioSource, index: Int ->
        runOnMain {
          playlist.insert(source, index)
        }
      }

      Function("remove") { playlist: AudioPlaylist, index: Int ->
        runOnMain {
          playlist.remove(index)
          if (playlist.trackCount == 0) {
            playlist.isPaused = false
            releaseAudioFocusIfUnused()
          }
        }
      }

      Function("clear") { playlist: AudioPlaylist ->
        runOnMain {
          playlist.clear()
          playlist.isPaused = false
          releaseAudioFocusIfUnused()
        }
      }

      Function("setActiveForLockScreen") { ref: AudioPlaylist, active: Boolean, metadata: Metadata?, options: AudioLockScreenOptions? ->
        runOnMain {
          ref.setActiveForLockScreen(active, metadata, options)
        }
      }

      Function("updateLockScreenMetadata") { ref: AudioPlaylist, metadata: Metadata ->
        runOnMain {
          ref.updateLockScreenMetadata(metadata)
        }
      }

      Function("clearLockScreenControls") { ref: AudioPlaylist ->
        runOnMain {
          ref.clearLockScreenControls()
        }
      }

      Function("destroy") { playlist: AudioPlaylist ->
        runOnMain {
          playlist.clearLockScreenControls()
          playlists.remove(playlist.id)
          releaseAudioFocusIfUnused()
        }
      }
    }
  }

  private fun createMediaItem(
    source: AudioSource?,
    enableConstantBitrateSeeking: Boolean = false
  ): MediaSource? = source?.uri?.let { uriString ->
    val uri = uriString.toUri()
    val mimeType = source.mimeType
      ?.substringBefore(';')
      ?.trim()
      ?.takeIf { it.isNotEmpty() }
      ?.let(MimeTypes::normalizeMimeType)
      ?.let { type ->
        when (type) {
          "application/vnd.apple.mpegurl",
          "audio/mpegurl",
          "audio/x-mpegurl" -> MimeTypes.APPLICATION_M3U8
          else -> type
        }
      }
    val mediaItem = MediaItem.Builder()
      .setUri(resolveSourceUri(uriString))
      .setMimeType(mimeType)
      .build()

    val preloadedBytes = AudioPreloadManager.get(uriString)
    val factory: DataSource.Factory = if (preloadedBytes != null) {
      InMemoryDataSourceFactory(preloadedBytes)
    } else {
      when (uri.scheme) {
        "http", "https" -> httpDataSourceFactory(source.headers)
        else -> DefaultDataSource.Factory(context)
      }
    }
    return buildMediaSourceFactory(factory, mediaItem, enableConstantBitrateSeeking)
  }

  private fun httpDataSourceFactory(headers: Map<String, String>?): DataSource.Factory {
    return OkHttpDataSource.Factory(httpClient).apply {
      headers?.let { headers ->
        setDefaultRequestProperties(headers)
      }
    }
  }

  // Bundled assets arrive as a bare resource name (embedded bundle) or as
  // `file:///android_res/raw/...` (expo-updates). Neither can be opened as a file.
  private fun resolveSourceUri(uriString: String): Uri {
    val uri = uriString.toUri()
    return if (isRawResource(uri)) {
      getRawResourceURI(getResourceName(uri, uriString))
    } else {
      uri
    }
  }

  private fun isRawResource(uri: Uri): Boolean =
    uri.scheme == null || (uri.scheme == "file" && uri.path?.startsWith("/android_res/raw/") == true)

  private fun getResourceName(uri: Uri, fallback: String): String =
    if (uri.scheme == null) {
      fallback
    } else {
      uri.path?.substringAfterLast("/")?.substringBeforeLast(".") ?: fallback
    }

  private fun getRawResourceURI(file: String): Uri {
    val resId = context.resources.getIdentifier(file, "raw", context.packageName)

    return when {
      resId == 0 ->
        Uri.fromFile(File(file))
      else ->
        Uri.Builder()
          .scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
          .authority(context.packageName)
          .appendPath("raw")
          .appendPath(file)
          .build()
    }
  }

  @Suppress("DEPRECATION")
  private fun updatePlaySoundThroughEarpiece(playThroughEarpiece: Boolean) {
    audioManager.mode = if (playThroughEarpiece) {
      AudioManager.MODE_IN_COMMUNICATION
    } else {
      AudioManager.MODE_NORMAL
    }
    audioManager.setSpeakerphoneOn(!playThroughEarpiece)
  }

  private fun buildMediaSourceFactory(
    factory: DataSource.Factory,
    mediaItem: MediaItem,
    enableConstantBitrateSeeking: Boolean
  ): MediaSource {
    val config = requireNotNull(mediaItem.localConfiguration)
    return when (val type = Util.inferContentTypeForUriAndMimeType(config.uri, config.mimeType)) {
      CONTENT_TYPE_SS -> SsMediaSource.Factory(factory)
      CONTENT_TYPE_DASH -> DashMediaSource.Factory(factory)
      CONTENT_TYPE_HLS -> HlsMediaSource.Factory(factory)
      CONTENT_TYPE_OTHER -> if (enableConstantBitrateSeeking) {
        ProgressiveMediaSource.Factory(
          factory,
          DefaultExtractorsFactory()
            .setAdtsExtractorFlags(AdtsExtractor.FLAG_ENABLE_CONSTANT_BITRATE_SEEKING_ALWAYS)
            .setMp3ExtractorFlags(Mp3Extractor.FLAG_ENABLE_CONSTANT_BITRATE_SEEKING_ALWAYS)
        )
      } else {
        ProgressiveMediaSource.Factory(factory)
      }
      else -> throw IllegalStateException("Unsupported type: $type")
    }.createMediaSource(mediaItem)
  }

  private fun <T> runOnMain(block: () -> T): T =
    runBlocking(appContext.mainQueue.coroutineContext) { block() }

  private fun checkRecordingPermission() {
    val permission = ContextCompat.checkSelfPermission(appContext.throwingActivity.applicationContext, Manifest.permission.RECORD_AUDIO)
    if (permission != PackageManager.PERMISSION_GRANTED) {
      throw AudioPermissionsException()
    }
  }

  companion object {
    val TAG: String = AudioModule::class.java.simpleName
  }
}
