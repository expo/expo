package expo.modules.kotlin.jni

import com.google.common.truth.Truth
import org.junit.Test

class ExpoPackagesTest {
  private inline fun withPackages(crossinline block: JSIContext.() -> Unit) = withJSIInterop(
    inlineModule { Name("FontLoader") },
    inlineModule { Name("FontUtils") },
    inlineModule { Name("Ui") }
  ) {
    installExpoPackages(
      arrayOf("expo-font", "@expo/ui"),
      arrayOf(arrayOf("FontLoader", "FontUtils"), arrayOf("Ui"))
    )
    block()
  }

  @Test
  fun packages_should_expose_modules_by_package_name() = withPackages {
    Truth.assertThat(evaluateScript("Object.keys(expo.packages).join()").getString())
      .isEqualTo("expo-font,@expo/ui")
    Truth.assertThat(evaluateScript("Object.keys(expo.packages['expo-font']).join()").getString())
      .isEqualTo("FontLoader,FontUtils")
    Truth.assertThat(evaluateScript("expo.packages['expo-font'].FontLoader === expo.modules.FontLoader").getBool())
      .isTrue()
    Truth.assertThat(evaluateScript("expo.packages['@expo/ui'].Ui === expo.modules.Ui").getBool())
      .isTrue()
    Truth.assertThat(evaluateScript("expo.packages['expo-image']").isUndefined()).isTrue()
  }

  @Test
  fun packages_and_modules_should_be_created_on_first_read() = withPackages {
    val isGetter = { objectRef: String, name: String ->
      evaluateScript("typeof Object.getOwnPropertyDescriptor($objectRef, '$name').get === 'function'").getBool()
    }

    Truth.assertThat(isGetter("expo.packages", "expo-font")).isTrue()
    evaluateScript("globalThis.font = expo.packages['expo-font']")
    Truth.assertThat(isGetter("expo.packages", "expo-font")).isFalse()
    Truth.assertThat(evaluateScript("expo.packages['expo-font'] === font").getBool()).isTrue()

    Truth.assertThat(isGetter("font", "FontLoader")).isTrue()
    evaluateScript("font.FontLoader")
    Truth.assertThat(isGetter("font", "FontLoader")).isFalse()
    Truth.assertThat(isGetter("font", "FontUtils")).isTrue()
  }

  @Test
  fun packages_should_be_read_only() = withPackages {
    val assignmentError = { assignment: String ->
      evaluateScript(
        "(() => { 'use strict'; try { $assignment; return 'assigned'; } catch (e) { return e.name; } })()"
      ).getString()
    }

    Truth.assertThat(assignmentError("expo.packages = {}")).isEqualTo("TypeError")
    Truth.assertThat(assignmentError("expo.packages['expo-font'] = {}")).isEqualTo("TypeError")
    evaluateScript("expo.packages['expo-font']")
    Truth.assertThat(assignmentError("expo.packages['expo-font'] = {}")).isEqualTo("TypeError")
    Truth.assertThat(assignmentError("expo.packages['expo-font'].FontLoader = {}")).isEqualTo("TypeError")
  }
}
