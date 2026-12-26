package expo.modules.speech

import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.ArrayDeque
import java.util.IllformedLocaleException
import java.util.Locale
import java.util.Queue

const val speakingStartedEvent = "Exponent.speakingStarted"
const val speakingWillSayNextStringEvent = "Exponent.speakingWillSayNextString"
const val speakingDoneEvent = "Exponent.speakingDone"
const val speakingStoppedEvent = "Exponent.speakingStopped"
const val speakingErrorEvent = "Exponent.speakingError"

class SpeechModule : Module() {
  private val delayedUtterances: Queue<Utterance> = ArrayDeque()
  private val delayedGetVoices: Queue<Promise> = ArrayDeque()
  private var ttsState = TtsState.PENDING

  // Replaced in unit tests, which run without an Android context
  internal var ttsFactory: (onInit: (Int) -> Unit) -> TextToSpeech = { onInit ->
    TextToSpeech(appContext.reactContext, onInit)
  }

  override fun definition() = ModuleDefinition {
    Name("ExpoSpeech")

    Events(
      speakingStartedEvent,
      speakingWillSayNextStringEvent,
      speakingDoneEvent,
      speakingStoppedEvent,
      speakingErrorEvent
    )

    Constant("maxSpeechInputLength") {
      TextToSpeech.getMaxSpeechInputLength()
    }

    OnActivityDestroys {
      resetTextToSpeech()
    }

    AsyncFunction<Boolean>("isSpeaking") {
      synchronized(this@SpeechModule) { _textToSpeech }?.isSpeaking ?: false
    }

    AsyncFunction("getVoices") { promise: Promise ->
      getVoices(promise)
    }

    AsyncFunction<Unit>("stop") {
      stop()
    }

    AsyncFunction("speak") { id: String, text: String, options: SpeechOptions ->
      if (text.length > TextToSpeech.getMaxSpeechInputLength()) {
        throw SpeechInputIsToLongException()
      }
      speak(id, text, options)
    }
  }

  internal fun getVoices(promise: Promise) {
    val staleTts = synchronized(this) {
      if (ttsState == TtsState.READY) {
        // null means the engine died, so it gets a new instance like a failed speak
        readVoices()?.let {
          promise.resolve(it)
          return
        }
      }
      queueUntilInit { delayedGetVoices.add(promise) }
    }
    staleTts?.shutdown()
  }

  internal fun speak(id: String, text: String, options: SpeechOptions) {
    val staleTts = synchronized(this) {
      // ERROR usually means the engine process died, and TextToSpeech does not rebind after that
      if (ttsState == TtsState.READY && speakOut(id, text, options) != TextToSpeech.ERROR) {
        return
      }
      queueUntilInit { delayedUtterances.add(Utterance(id, text, options)) }
    }
    staleTts?.shutdown()
  }

  internal fun stop() {
    val (tts, dropped) = synchronized(this) {
      _textToSpeech to takeDelayedUtterances()
    }
    // Outside the lock, like shutdown(): an instance still in onInit holds its own lock while it waits for ours
    tts?.stop()
    // Android also sends onStop for each utterance stop() flushes from its queue
    sendStopped(dropped)
  }

  // Call with the lock held. Returns the replaced instance, for the caller to shut down after releasing the lock.
  private inline fun queueUntilInit(enqueue: () -> Unit): TextToSpeech? {
    // FAILED gets a new instance too: a bind can fail while the engine restarts
    val staleTts = if (ttsState == TtsState.PENDING) {
      null
    } else {
      detachTextToSpeech()
    }
    // Queue before creating the instance: when no engine is installed, onInit runs inside the constructor
    enqueue()
    textToSpeech
    return staleTts
  }

  // Returns null when the instance is no longer bound to the engine
  private fun readVoices(): List<VoiceRecord>? {
    val nativeVoices = try {
      textToSpeech.voices ?: return null
    } catch (err: Exception) {
      throw SpeechUnableToGetVoicesException(err)
    }

    return nativeVoices.map {
      val quality = if (it.quality > Voice.QUALITY_NORMAL) {
        VoiceQuality.ENHANCED
      } else {
        VoiceQuality.DEFAULT
      }

      VoiceRecord(
        identifier = it.name,
        name = it.name,
        quality = quality,
        language = LanguageUtils.getISOCode(it.locale)
      )
    }
  }

  private fun speakOut(id: String, text: String, options: SpeechOptions): Int {
    val tts = textToSpeech
    options.pitch?.let(tts::setPitch)
    options.rate?.let(tts::setSpeechRate)

    tts.language = options.language?.let {
      try {
        val locale = Locale.Builder().setLanguage(it).build()
        val languageAvailable = tts.isLanguageAvailable(locale)

        return@let if (
          languageAvailable != TextToSpeech.LANG_MISSING_DATA &&
          languageAvailable != TextToSpeech.LANG_NOT_SUPPORTED
        ) {
          locale
        } else {
          Locale.getDefault()
        }
      } catch (_: IllformedLocaleException) {
        Locale.getDefault()
      }
    } ?: Locale.getDefault()

    options.voice?.let { voiceName ->
      tts.voices
        ?.firstOrNull { it.name == voiceName }
        ?.let(tts::setVoice)
    }

    val params = Bundle().apply {
      options.volume?.let {
        val volume = it.coerceAtLeast(0.0f).coerceAtMost(1.0f)
        putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume)
      }
    }

    return tts.speak(
      text,
      TextToSpeech.QUEUE_ADD,
      params,
      id
    )
  }

  // TextToSpeech object related code

  private val textToSpeech: TextToSpeech
    get() = synchronized(this) { _textToSpeech ?: createTextToSpeech() }

  internal fun resetTextToSpeech() {
    val (staleTts, dropped) = synchronized(this) {
      val dropped = takeDelayedUtterances()
      val staleTts = detachTextToSpeech()
      // A pending getVoices does not belong to the activity, so a new instance answers it
      if (delayedGetVoices.isNotEmpty()) {
        textToSpeech
      }
      staleTts to dropped
    }
    staleTts?.shutdown()
    // shutdown() stops the current utterance, so the ones still waiting for the engine stop too
    sendStopped(dropped)
  }

  // Call with the lock held
  private fun takeDelayedUtterances(): List<Utterance> =
    delayedUtterances.toList().also { delayedUtterances.clear() }

  private fun sendStopped(utterances: List<Utterance>) {
    utterances.forEach { sendEvent(speakingStoppedEvent, idToMap(it.id)) }
  }

  // Shut the returned instance down outside the lock: onInit holds that instance's lock while it waits for ours
  private fun detachTextToSpeech(): TextToSpeech? = synchronized(this) {
    ttsState = TtsState.PENDING
    ttsGeneration++
    _textToSpeech.also { _textToSpeech = null }
  }

  private fun createTextToSpeech(): TextToSpeech {
    val generation = ttsGeneration
    val newTtsInstance = ttsFactory { status: Int ->
      if (status == TextToSpeech.SUCCESS) {
        // synchronize because in some cases this runs on another thread and _textToSpeech is null
        synchronized(this@SpeechModule) {
          // Ignore a late callback from an instance that was already reset
          if (generation != ttsGeneration) {
            return@synchronized
          }
          ttsState = TtsState.READY
          _textToSpeech!!.setOnUtteranceProgressListener(object : UtteranceProgressListener() {

            override fun onStart(utteranceId: String) {
              sendEvent(speakingStartedEvent, idToMap(utteranceId))
            }

            override fun onRangeStart(utteranceId: String, start: Int, end: Int, frame: Int) {
              val map = Bundle().apply {
                putString("id", utteranceId)
                putInt("charIndex", start)
                putInt("charLength", end - start)
              }
              sendEvent(speakingWillSayNextStringEvent, map)
            }

            override fun onDone(utteranceId: String) {
              sendEvent(speakingDoneEvent, idToMap(utteranceId))
            }

            override fun onStop(utteranceId: String, interrupted: Boolean) {
              sendEvent(speakingStoppedEvent, idToMap(utteranceId))
            }

            override fun onError(utteranceId: String) {
              sendEvent(speakingErrorEvent, idToMap(utteranceId))
            }
          })
          for ((id, text, options) in delayedUtterances) {
            if (speakOut(id, text, options) == TextToSpeech.ERROR) {
              sendEvent(speakingErrorEvent, idToMap(id))
            }
          }
          for (promise in delayedGetVoices) {
            // Rejects instead of throwing on the main thread, and does not rebuild the instance a second time
            try {
              promise.resolve(readVoices() ?: throw SpeechUnableToGetVoicesException())
            } catch (err: SpeechUnableToGetVoicesException) {
              promise.reject(err)
            }
          }
          delayedUtterances.clear()
          delayedGetVoices.clear()
        }
      } else {
        synchronized(this@SpeechModule) {
          if (generation != ttsGeneration) {
            return@synchronized
          }
          ttsState = TtsState.FAILED
          delayedGetVoices.forEach { it.resolve(emptyList<VoiceRecord>()) }
          delayedUtterances.forEach { sendEvent(speakingErrorEvent, idToMap(it.id)) }
          delayedUtterances.clear()
          delayedGetVoices.clear()
        }
      }
    }
    _textToSpeech = newTtsInstance
    return newTtsInstance
  }

  // Helpers
  private fun idToMap(id: String) = Bundle().apply {
    putString("id", id)
  }

  private data class Utterance(
    val id: String,
    val text: String,
    val options: SpeechOptions
  )

  private enum class TtsState {
    PENDING,
    READY,
    FAILED
  }

  // use the `textToSpeech` getter instead, it creates the instance when needed
  private var _textToSpeech: TextToSpeech? = null
  private var ttsGeneration = 0
}
