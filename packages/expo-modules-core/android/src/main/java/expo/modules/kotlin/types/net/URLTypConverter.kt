package expo.modules.kotlin.types.net

import com.facebook.react.bridge.Dynamic
import expo.modules.kotlin.jni.CppType
import expo.modules.kotlin.jni.ExpectedType
import expo.modules.kotlin.types.ConverterContext
import expo.modules.kotlin.types.DynamicAwareTypeConverters
import java.net.URL

class URLTypConverter : DynamicAwareTypeConverters<URL>() {
  override fun convertFromDynamic(value: Dynamic, context: ConverterContext, forceConversion: Boolean): URL {
    val stringURL = value.asString()?.normalizeSpecialSchemeUrl()
    return URL(stringURL)
  }

  override fun convertFromAny(value: Any, context: ConverterContext, forceConversion: Boolean): URL {
    val stringURL = (value as String).normalizeSpecialSchemeUrl()
    return URL(stringURL)
  }

  override fun getCppRequiredTypes(): ExpectedType = ExpectedType(CppType.STRING)

  override fun isTrivial() = false
}
