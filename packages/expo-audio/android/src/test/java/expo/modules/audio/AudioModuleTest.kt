package expo.modules.audio

import org.junit.Assert.assertEquals
import org.junit.Test

class AudioModuleTest {
  // `ExpoModulesV2Host` lists the declared fields of each module class. On Android 7 that throws
  // when the type of a field doesn't exist there.
  @Test
  fun hasNoFieldsOfTypesMissingOnAndroid7() {
    val fields = AudioModule::class.java.declaredFields
      .filter { it.type.name == "android.media.AudioFocusRequest" }
      .map { it.name }

    assertEquals(emptyList<String>(), fields)
  }
}
