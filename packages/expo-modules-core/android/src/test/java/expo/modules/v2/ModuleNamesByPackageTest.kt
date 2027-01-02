package expo.modules.v2

import com.google.common.truth.Truth.assertThat
import io.github.expo.modules.v2.ExpoPackage
import io.github.expo.modules.v2.Module
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class ModuleNamesByPackageTest {
  private abstract class FontLoader : Module()
  private abstract class FontUtils : Module()
  private abstract class Haptics : Module()

  private val packages = mapOf(
    "expo-font" to ExpoPackage(listOf(FontLoader::class.java, FontUtils::class.java)),
    "expo-haptics" to ExpoPackage(listOf(Haptics::class.java))
  )
  private val registeredNames = mapOf(
    FontLoader::class.java to "ExpoFontLoader",
    FontUtils::class.java to "ExpoFontUtils",
    Haptics::class.java to "ExpoHaptics"
  )

  @Test
  fun `returns the registered names of the modules of each package`() {
    assertThat(moduleNamesByPackage(packages, registeredNames) { false }).isEqualTo(
      mapOf(
        "expo-font" to listOf("ExpoFontLoader", "ExpoFontUtils"),
        "expo-haptics" to listOf("ExpoHaptics")
      )
    )
  }

  @Test
  fun `leaves out a module that is not registered`() {
    val names = registeredNames - FontUtils::class.java

    assertThat(moduleNamesByPackage(packages, names) { false }).containsEntry("expo-font", listOf("ExpoFontLoader"))
  }

  @Test
  fun `leaves out a module with the name of a classic module`() {
    val result = moduleNamesByPackage(packages, registeredNames) { it == "ExpoFontLoader" }

    assertThat(result).containsEntry("expo-font", listOf("ExpoFontUtils"))
  }

  @Test
  fun `leaves out a package without other modules`() {
    val names = registeredNames - Haptics::class.java

    assertThat(moduleNamesByPackage(packages, names) { false }.keys).containsExactly("expo-font")
    assertThat(moduleNamesByPackage(packages, registeredNames) { it == "ExpoHaptics" }.keys).containsExactly("expo-font")
  }
}
