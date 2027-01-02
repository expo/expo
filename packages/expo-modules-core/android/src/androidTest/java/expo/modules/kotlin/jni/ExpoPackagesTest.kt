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
      .isEqualTo("@expo/ui,expo-font")
    Truth.assertThat(evaluateScript("Object.keys(expo.packages['expo-font']).join()").getString())
      .isEqualTo("FontLoader,FontUtils")
    Truth.assertThat(evaluateScript("expo.packages['expo-font'].FontLoader === expo.modules.FontLoader").getBool())
      .isTrue()
    Truth.assertThat(evaluateScript("expo.packages['@expo/ui'].Ui === expo.modules.Ui").getBool())
      .isTrue()
    Truth.assertThat(evaluateScript("expo.packages['expo-image']").isUndefined()).isTrue()
  }

  @Test
  fun packages_should_not_have_properties_of_object_prototype() = withPackages {
    Truth.assertThat(evaluateScript("expo.packages.constructor").isUndefined()).isTrue()
    Truth.assertThat(evaluateScript("expo.packages.toString").isUndefined()).isTrue()
  }

  @Test
  fun package_should_be_the_same_object_on_each_read() = withPackages {
    Truth.assertThat(evaluateScript("expo.packages['expo-font'] === expo.packages['expo-font']").getBool()).isTrue()
  }

  @Test
  fun modules_should_be_created_on_first_read() = withPackages {
    val isGetter = { name: String ->
      evaluateScript(
        "typeof Object.getOwnPropertyDescriptor(expo.packages['expo-font'], '$name').get === 'function'"
      ).getBool()
    }

    Truth.assertThat(isGetter("FontLoader")).isTrue()
    evaluateScript("expo.packages['expo-font'].FontLoader")
    Truth.assertThat(isGetter("FontLoader")).isFalse()
    Truth.assertThat(isGetter("FontUtils")).isTrue()
  }

  @Test
  fun modules_should_be_readable_from_a_frozen_package() = withPackages {
    evaluateScript("Object.freeze(expo.packages['expo-font'])")

    repeat(2) {
      Truth.assertThat(evaluateScript("expo.packages['expo-font'].FontLoader === expo.modules.FontLoader").getBool())
        .isTrue()
    }
  }

  @Test
  fun packages_should_be_read_only() = withPackages {
    val assignmentError = { assignment: String ->
      evaluateScript(
        "(() => { 'use strict'; try { $assignment; return 'assigned'; } catch (e) { return e.message; } })()"
      ).getString()
    }

    Truth.assertThat(assignmentError("expo.packages = {}")).contains("read-only property 'packages'")
    Truth.assertThat(assignmentError("expo.packages['expo-font'] = {}"))
      .contains("Cannot assign to 'expo.packages[\"expo-font\"]'")
    Truth.assertThat(assignmentError("expo.packages['expo-image'] = {}"))
      .contains("Cannot assign to 'expo.packages[\"expo-image\"]'")
    evaluateScript("delete expo.packages['expo-font']")
    Truth.assertThat(evaluateScript("typeof expo.packages['expo-font']").getString()).isEqualTo("object")
  }

  @Test
  fun modules_of_a_package_should_be_read_only() = withPackages {
    val assign = {
      evaluateScript(
        "(() => { 'use strict'; try { expo.packages['expo-font'].FontLoader = {}; return 'assigned'; } " +
          "catch (e) { return e.name; } })()"
      ).getString()
    }

    Truth.assertThat(assign()).isEqualTo("TypeError")
    evaluateScript("expo.packages['expo-font'].FontLoader")
    Truth.assertThat(assign()).isEqualTo("TypeError")
  }
}
