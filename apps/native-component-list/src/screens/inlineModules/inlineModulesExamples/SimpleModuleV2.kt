package inlineModulesExamples

import io.github.expo.modules.v2.ExpoModule
import io.github.expo.modules.v2.JS
import io.github.expo.modules.v2.Module

@ExpoModule
object SimpleModuleV2 : Module() {
  @JS
  val test = "Kotlin constant 4721"

  @JS
  fun add(a: Int, b: Int): Int = a + b
}
