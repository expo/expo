package expo.modules.easclient

import expo.modules.kotlin.modules.LazyModuleDefinition
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class EASClientModule : Module(), LazyModuleDefinition {
  private val context
    get() = requireNotNull(appContext.reactContext) {
      "React Application Context is null"
    }

  override fun definition() = ModuleDefinition {
    Name("EASClient")

    Constant("clientID") { EASClientID(context).uuid.toString() }

    Constant("deterministicUniformValue") { EASClientID.deterministicUniformValue(EASClientID(context).uuid) }
  }
}
