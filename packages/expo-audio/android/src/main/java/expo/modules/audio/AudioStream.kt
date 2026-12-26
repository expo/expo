package expo.modules.audio

import android.Manifest
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import androidx.annotation.RequiresPermission
import expo.modules.kotlin.AppContext
import expo.modules.v2.legacyAppContextOrNull
import io.github.expo.modules.v2.Event
import io.github.expo.modules.v2.ExpoSharedObject
import io.github.expo.modules.v2.JS
import io.github.expo.modules.v2.SharedObject
import io.github.expo.modules.v2.module
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.UUID

private const val DEFAULT_BUFFER_DURATION_MS = 100
private val FALLBACK_SAMPLE_RATES = intArrayOf(48000, 44100, 16000, 22050, 8000)

private data class ResolvedAudioConfig(
  val sampleRate: Int,
  val channelCount: Int,
  val channelConfig: Int,
  val audioEncoding: Int,
  val bytesPerSample: Int,
  val bufferSize: Int,
  val readSize: Int
)

internal fun trimToRecordedBytes(byteBuffer: ByteBuffer, bytesRead: Int): ByteBuffer {
  byteBuffer.limit(bytesRead)
  return byteBuffer.slice()
}

@ExpoSharedObject
class AudioStream @JS constructor(
  private val options: AudioStreamOptions
) : SharedObject() {

  @JS
  val id: String = java.util.UUID.randomUUID().toString()

  private val appContext: AppContext?
    get() = legacyAppContextOrNull

  private val module: AudioModule
    get() = context.module<AudioModule>() ?: throw AudioModuleNotFoundException()

  @Event(name = "audioStreamStatus")
  private val onAudioStreamStatus = event<Map<String, Any?>>()

  @Event(name = "audioStreamBuffer")
  private val onAudioStreamBuffer = event<Map<String, Any?>>()

  private var audioRecord: AudioRecord? = null
  private var captureJob: Job? = null
  private val coroutineScope = CoroutineScope(Dispatchers.IO)

  var sampleRate: Int = 0
    private set
  var channels: Int = 0
    private set

  @Volatile
  var isStreaming: Boolean = false
    private set

  // Incremented by each start(). A queued buffer event compares it to drop audio from a stopped session.
  @Volatile
  private var session: Int = 0

  private var startTimeNanos: Long = 0

  private var fileWriter: AudioStreamFileWriter? = null
  private val fileWriterLock = Any()

  // Guards `isStreaming`, `audioRecord` and `captureJob`. JS calls `stop()` on the JS thread,
  // `start()` runs on a coroutine and the capture loop calls `stop()` from Dispatchers.IO.
  // Taken before `fileWriterLock`, never after it.
  private val stateLock = Any()

  @JS("sampleRate")
  val sampleRateFromJS: Int
    get() = sampleRate

  @JS("channels")
  val channelsFromJS: Int
    get() = channels

  @JS("isStreaming")
  val isStreamingFromJS: Boolean
    get() = isStreaming

  @JS("start")
  suspend fun startFromJS(): Unit = module.background {
    module.checkRecordingPermission()
    start()
  }

  @JS("stop")
  fun stopFromJS() {
    stop()
  }

  @JS("startFileRecordingAsync")
  suspend fun startFileRecordingAsync(options: AudioStreamFileRecordingOptions?): AudioStreamFileRecordingStartResult =
    module.background {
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
        val appContext = module.appContext
        val parentDir = when (opts.directory ?: RecordingDirectory.CACHE) {
          RecordingDirectory.CACHE -> appContext.cacheDirectory
          RecordingDirectory.DOCUMENT -> appContext.persistentFilesDirectory
        }
        val dir = File(parentDir, "AudioStream")
        dir.mkdirs()
        File(dir, "stream-${UUID.randomUUID()}.${format.fileExtension}")
      }
      AudioStreamFileRecordingStartResult(uri = startFileRecording(file, format))
    }

  @JS("stopFileRecordingAsync")
  suspend fun stopFileRecordingAsync(): AudioStreamFileRecordingResult = module.background {
    stopFileRecording()
  }

  @RequiresPermission(Manifest.permission.RECORD_AUDIO)
  fun start() = synchronized(stateLock) {
    if (isStreaming) {
      return
    }

    val config = resolveAudioConfig()
    val recorder = createAudioRecord(config)

    try {
      recorder.startRecording()
    } catch (e: IllegalStateException) {
      recorder.release()
      throw AudioStreamInitializationException(
        "Failed to start the audio stream. The microphone is likely held by another app or by the system"
      )
    }

    sampleRate = config.sampleRate
    channels = config.channelCount
    audioRecord = recorder
    startTimeNanos = System.nanoTime()
    session += 1
    isStreaming = true
    emitStatus()

    startCaptureLoop(recorder, config)
  }

  fun stop() {
    synchronized(stateLock) {
      if (!isStreaming) {
        return
      }
      isStreaming = false
      captureJob?.cancel()
      captureJob = null
      val recorder = audioRecord
      audioRecord = null
      try {
        recorder?.stop()
      } catch (e: IllegalStateException) {
        // The recorder is not initialized, so there is nothing to stop. It still has to be released.
        appContext?.jsLogger?.warn("AudioStream: failed to stop the AudioRecord", e)
      } finally {
        recorder?.release()
      }
      emitStatus()
    }

    // Auto-finalize any in-progress file recording.
    // isStreaming = false causes the capture loop to exit; the lock guarantees any
    // in-flight append has completed before we close the writer.
    synchronized(fileWriterLock) {
      fileWriter?.let { writer ->
        try {
          writer.finish()
        } catch (e: Exception) {
          appContext?.jsLogger?.warn("AudioStream: failed to auto-finalize file recording on stream stop", e)
        }
        fileWriter = null
      }
    }
  }

  fun startFileRecording(file: File, format: AudioStreamFileFormat): java.net.URL = synchronized(fileWriterLock) {
    if (fileWriter != null) {
      throw AudioStreamFileException(
        "A file recording is already in progress. Each stream supports one file recording at a time. Call stopFileRecordingAsync() before starting another."
      )
    }
    if (!isStreaming) {
      throw AudioStreamFileException(
        "The stream must be running to start file recording. Call start() before startFileRecordingAsync()."
      )
    }
    fileWriter = AudioStreamFileWriter(file, format, sampleRate, channels, options.encoding)
    file.toURI().toURL()
  }

  fun stopFileRecording(): AudioStreamFileRecordingResult = synchronized(fileWriterLock) {
    val writer = fileWriter
      ?: throw AudioStreamFileException(
        "No file recording is in progress. Call startFileRecordingAsync() before stopFileRecordingAsync()."
      )
    val (totalSize, frames) = writer.finish()
    fileWriter = null
    val currentSampleRate = sampleRate
    val currentChannels = channels
    AudioStreamFileRecordingResult(
      uri = writer.file.toURI().toURL(),
      duration = if (currentSampleRate > 0) {
        frames.toDouble() / currentSampleRate
      } else {
        0.0
      },
      size = totalSize,
      sampleRate = currentSampleRate,
      channels = currentChannels,
      encoding = options.encoding
    )
  }

  private fun resolveAudioConfig(): ResolvedAudioConfig {
    val channelConfig = if (options.channels == 2) {
      AudioFormat.CHANNEL_IN_STEREO
    } else {
      AudioFormat.CHANNEL_IN_MONO
    }

    val isInt16 = options.encoding == AudioStreamEncoding.INT16
    val audioEncoding = if (isInt16) {
      AudioFormat.ENCODING_PCM_16BIT
    } else {
      AudioFormat.ENCODING_PCM_FLOAT
    }

    val minBufferSize = AudioRecord.getMinBufferSize(options.sampleRate, channelConfig, audioEncoding)

    val sampleRate = if (minBufferSize == AudioRecord.ERROR_BAD_VALUE || minBufferSize == AudioRecord.ERROR) {
      FALLBACK_SAMPLE_RATES.firstOrNull { rate ->
        AudioRecord.getMinBufferSize(rate, channelConfig, audioEncoding) > 0
      } ?: throw AudioStreamUnsupportedConfigException(
        "No supported audio configuration found for this device. " +
          "The requested sample rate (${options.sampleRate} Hz), channel count (${options.channels}), " +
          "and encoding (${options.encoding}) are not supported by the hardware. " +
          "Try reducing channels to 1 or changing the encoding to 'int16'."
      )
    } else {
      options.sampleRate
    }

    val resolvedMinBuffer = AudioRecord.getMinBufferSize(sampleRate, channelConfig, audioEncoding)
    val bytesPerSample = if (isInt16) {
      2
    } else {
      4
    }
    val channelCount = if (options.channels == 2) {
      2
    } else {
      1
    }
    val desiredBufferSize = sampleRate * channelCount * bytesPerSample * DEFAULT_BUFFER_DURATION_MS / 1000
    val bufferSize = maxOf(resolvedMinBuffer, desiredBufferSize)

    return ResolvedAudioConfig(
      sampleRate = sampleRate,
      channelCount = channelCount,
      channelConfig = channelConfig,
      audioEncoding = audioEncoding,
      bytesPerSample = bytesPerSample,
      bufferSize = bufferSize,
      readSize = desiredBufferSize
    )
  }

  @RequiresPermission(Manifest.permission.RECORD_AUDIO)
  private fun createAudioRecord(config: ResolvedAudioConfig): AudioRecord {
    val recorder = AudioRecord(
      MediaRecorder.AudioSource.MIC,
      config.sampleRate,
      config.channelConfig,
      config.audioEncoding,
      config.bufferSize
    )

    if (recorder.state != AudioRecord.STATE_INITIALIZED) {
      recorder.release()
      throw AudioStreamInitializationException(
        "Failed to initialize AudioRecord. " +
          "Ensure microphone permission is granted by calling requestRecordingPermissionsAsync() before starting the stream. " +
          "If the permission is already granted, another app or AudioRecorder may be holding the microphone."
      )
    }

    return recorder
  }

  private fun startCaptureLoop(recorder: AudioRecord, config: ResolvedAudioConfig) {
    val captureSession = session
    captureJob = coroutineScope.launch {
      val readSizeBytes = config.readSize

      while (isActive && isStreaming) {
        val bytesRead = readAndEmit(recorder, readSizeBytes, config.channelCount, config.sampleRate, captureSession)
        if (bytesRead < 0) {
          synchronized(stateLock) {
            // A loop whose recorder was already replaced or released by `stop()` just leaves.
            if (!isActive || audioRecord !== recorder) {
              return@launch
            }
            appContext?.jsLogger?.warn(
              "AudioStream: AudioRecord.read() failed with error code: ${describeReadError(bytesRead)}, stopping the stream"
            )
            try {
              stop()
            } catch (e: Exception) {
              appContext?.jsLogger?.warn("AudioStream: failed to stop after a read error", e)
            }
          }
          return@launch
        }
      }
    }
  }

  private fun readAndEmit(
    recorder: AudioRecord,
    readSizeBytes: Int,
    channels: Int,
    sampleRate: Int,
    captureSession: Int
  ): Int {
    val byteBuffer = ByteBuffer.allocateDirect(readSizeBytes).order(ByteOrder.nativeOrder())
    val bytesRead = recorder.read(byteBuffer, readSizeBytes, AudioRecord.READ_BLOCKING)
    if (bytesRead > 0) {
      val recorded = trimToRecordedBytes(byteBuffer, bytesRead)
      // Copy PCM bytes before acquiring the lock so the lock covers only the file write,
      // not the allocation+copy.
      val pcmBytes = ByteArray(bytesRead).also { buf ->
        recorded.duplicate().apply {
          position(0)
          get(buf)
        }
      }
      synchronized(fileWriterLock) {
        fileWriter?.append(pcmBytes)
      }
      emitBufferEvent(pcmBytes, channels, sampleRate, captureSession)
    }
    return bytesRead
  }

  private fun describeReadError(code: Int): String {
    val name = when (code) {
      AudioRecord.ERROR_BAD_VALUE -> "ERROR_BAD_VALUE"
      AudioRecord.ERROR_INVALID_OPERATION -> "ERROR_INVALID_OPERATION"
      AudioRecord.ERROR_DEAD_OBJECT -> "ERROR_DEAD_OBJECT"
      else -> return code.toString()
    }
    return "$code ($name)"
  }

  private fun emitStatus() {
    val streaming = isStreaming
    appContext?.mainQueue?.launch {
      onAudioStreamStatus(mapOf("isStreaming" to streaming))
    }
  }

  private fun emitBufferEvent(data: ByteArray, channels: Int, sampleRate: Int, bufferSession: Int) {
    val timestamp = (System.nanoTime() - startTimeNanos) / 1_000_000_000.0

    appContext?.mainQueue?.launch {
      if (!isStreaming || bufferSession != session) {
        return@launch
      }
      onAudioStreamBuffer(
        mapOf(
          "data" to data,
          "sampleRate" to sampleRate,
          "channels" to channels,
          "timestamp" to timestamp
        )
      )
    }
  }

  override fun sharedObjectDidRelease() {
    super.sharedObjectDidRelease()
    stop()
    synchronized(fileWriterLock) {
      try {
        fileWriter?.finish()
      } catch (e: Exception) {
        appContext?.jsLogger?.warn("AudioStream: Failed to finalise file recording during cleanup", e)
      }
      fileWriter = null
    }
  }
}
