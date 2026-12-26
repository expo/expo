package expo.modules.speech

import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import expo.modules.kotlin.Promise
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkConstructor
import io.mockk.slot
import io.mockk.spyk
import io.mockk.unmockkAll
import io.mockk.verify
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import java.util.Locale

class SpeechModuleTest {
  private val module = spyk(SpeechModule())
  private val engines = mutableListOf<TextToSpeech>()
  private val initCallbacks = mutableListOf<(Int) -> Unit>()
  private val events = mutableListOf<Pair<String, String?>>()
  private val options = SpeechOptions(null, null, null, null, null)

  @Before
  fun setUp() {
    // Bundle methods throw in a plain JVM test, so the event id is read from putString
    var lastId: String? = null
    mockkConstructor(Bundle::class)
    every { anyConstructed<Bundle>().putString("id", any()) } answers { lastId = secondArg() }
    every { module.sendEvent(any<String>(), any<Bundle>()) } answers { events.add(firstArg<String>() to lastId) }
    module.ttsFactory = { onInit ->
      initCallbacks.add(onInit)
      mockk<TextToSpeech>(relaxed = true).also(engines::add)
    }
  }

  @After
  fun tearDown() {
    unmockkAll()
  }

  @Test
  fun malformedLanguageFallsBackToDefaultLocale() {
    val module = SpeechModule()
    val textToSpeech = mockk<TextToSpeech>(relaxed = true)

    setTextToSpeech(module, textToSpeech)

    speakOut(module, SpeechOptions("malformed", null, null, null, null))

    verify { textToSpeech.language = Locale.getDefault() }
  }

  @Test
  fun speaksWithVoiceWhenEngineReturnsNoVoices() {
    val module = SpeechModule()
    val textToSpeech = mockk<TextToSpeech>(relaxed = true)
    every { textToSpeech.voices } returns null

    setTextToSpeech(module, textToSpeech)

    speakOut(module, SpeechOptions(null, null, null, "voice", null))

    verify { textToSpeech.speak("text", TextToSpeech.QUEUE_ADD, any(), "id") }
  }

  @Test
  fun speaksWithNewEngineAfterEngineDies() {
    val deadEngine = readyEngine()
    every { deadEngine.speak(any(), any(), any(), any()) } returns TextToSpeech.ERROR

    module.speak("retry", "text", options)

    verify { deadEngine.shutdown() }
    initCallbacks[1](TextToSpeech.SUCCESS)
    verify { engines[1].speak("text", TextToSpeech.QUEUE_ADD, any(), "retry") }
    assertEquals(emptyList<Pair<String, String?>>(), events)
  }

  @Test
  fun sendsSpeakingErrorWhenNewEngineFailsToo() {
    val deadEngine = readyEngine()
    every { deadEngine.speak(any(), any(), any(), any()) } returns TextToSpeech.ERROR
    module.speak("retry", "text", options)
    every { engines[1].speak(any(), any(), any(), any()) } returns TextToSpeech.ERROR

    initCallbacks[1](TextToSpeech.SUCCESS)

    assertEquals(listOf(speakingErrorEvent to "retry"), events)
    assertEquals(2, engines.size)
  }

  @Test
  fun ignoresInitFromReplacedEngine() {
    module.speak("first", "text", options)
    module.resetTextToSpeech()
    module.speak("second", "text", options)

    initCallbacks[0](TextToSpeech.SUCCESS)

    verify(exactly = 0) { engines[1].speak(any(), any(), any(), any()) }
    initCallbacks[1](TextToSpeech.SUCCESS)
    verify { engines[1].speak("text", TextToSpeech.QUEUE_ADD, any(), "second") }
  }

  @Test
  fun resetStopsUtterancesWaitingForEngine() {
    module.speak("first", "text", options)

    module.resetTextToSpeech()

    verify { engines[0].shutdown() }
    assertEquals(listOf(speakingStoppedEvent to "first"), events)
    assertEquals(1, engines.size)
  }

  @Test
  fun resetKeepsPendingVoicesRequest() {
    val promise = mockk<Promise>(relaxed = true)
    module.getVoices(promise)

    module.resetTextToSpeech()

    every { engines[1].voices } returns setOf(voice("en-us-x-sfg"))
    initCallbacks[1](TextToSpeech.SUCCESS)
    verify { promise.resolve(any<Collection<Any?>>()) }
  }

  @Test
  fun retriesBindAfterInitFails() {
    module.speak("first", "text", options)
    initCallbacks[0](TextToSpeech.ERROR)

    module.speak("second", "text", options)

    verify { engines[0].shutdown() }
    initCallbacks[1](TextToSpeech.SUCCESS)
    verify { engines[1].speak("text", TextToSpeech.QUEUE_ADD, any(), "second") }
    assertEquals(listOf(speakingErrorEvent to "first"), events)
  }

  @Test
  fun listsVoicesWithNewEngineAfterEngineDies() {
    val deadEngine = readyEngine()
    every { deadEngine.voices } returns null
    val promise = mockk<Promise>(relaxed = true)

    module.getVoices(promise)

    verify { deadEngine.shutdown() }
    every { engines[1].voices } returns setOf(voice("en-us-x-sfg"))
    initCallbacks[1](TextToSpeech.SUCCESS)
    val voices = slot<Collection<Any?>>()
    verify { promise.resolve(capture(voices)) }
    assertEquals(listOf("en-us-x-sfg"), voices.captured.map { (it as VoiceRecord).identifier })
  }

  @Test
  fun rejectsVoicesWhenNewEngineHasNoneEither() {
    val deadEngine = readyEngine()
    every { deadEngine.voices } returns null
    val promise = mockk<Promise>(relaxed = true)
    module.getVoices(promise)
    every { engines[1].voices } returns null

    initCallbacks[1](TextToSpeech.SUCCESS)

    verify { promise.reject(any<SpeechUnableToGetVoicesException>()) }
    assertEquals(2, engines.size)
  }

  @Test
  fun stopDropsUtterancesWaitingForEngine() {
    module.speak("first", "text", options)

    module.stop()
    initCallbacks[0](TextToSpeech.SUCCESS)

    verify { engines[0].stop() }
    verify(exactly = 0) { engines[0].speak(any(), any(), any(), any()) }
    assertEquals(listOf(speakingStoppedEvent to "first"), events)
  }

  @Test
  fun stopDoesNotStartEngine() {
    module.stop()

    assertEquals(0, engines.size)
  }

  private fun readyEngine(): TextToSpeech {
    module.speak("first", "text", options)
    initCallbacks[0](TextToSpeech.SUCCESS)
    return engines[0]
  }

  private fun voice(name: String) = mockk<Voice> {
    every { this@mockk.name } returns name
    every { quality } returns Voice.QUALITY_NORMAL
    every { locale } returns Locale.US
  }

  private fun speakOut(module: SpeechModule, options: SpeechOptions) {
    SpeechModule::class.java.getDeclaredMethod(
      "speakOut",
      String::class.java,
      String::class.java,
      SpeechOptions::class.java
    ).apply { isAccessible = true }
      .invoke(module, "id", "text", options)
  }

  private fun setTextToSpeech(module: SpeechModule, textToSpeech: TextToSpeech) {
    SpeechModule::class.java.getDeclaredField("_textToSpeech")
      .apply { isAccessible = true }
      .set(module, textToSpeech)
  }
}
