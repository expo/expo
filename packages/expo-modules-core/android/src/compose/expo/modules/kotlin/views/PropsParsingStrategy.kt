package expo.modules.kotlin.views

import android.util.Log
import androidx.compose.runtime.MutableState
import expo.modules.kotlin.types.AnyType
import expo.modules.kotlin.types.descriptors.TypeDescriptor
import expo.modules.kotlin.types.descriptors.toRawTypeDescriptor
import expo.modules.kotlin.types.descriptors.toTypeDescriptor
import io.github.expo.pika.PIntrospectionData
import io.github.expo.pika.PTypeDescriptor
import io.github.expo.pika.introspectionOf
import io.github.expo.pika.isIntrospectable
import kotlin.reflect.KClass
import kotlin.reflect.full.memberProperties

@PublishedApi
internal inline fun <reified Props : ComposeProps> toPropsParsingStrategy(): PropsParsingStrategy<Props> {
  return if (isIntrospectable<Props>()) {
    PropsParsingStrategy.Introspection(introspectionOf<Props>())
  } else {
    Log.w("ExpoModulesCore", "Props class ${Props::class.java} is not introspectable. Falling back to reflection-based props parsing, which may have performance implications. To fix this, annotate the props class with @OptimizedComposeProps.")
    PropsParsingStrategy.Reflection(Props::class)
  }
}

/**
 * Defines a strategy for parsing data class to props. We have two implementations:
 * 1. Introspection - uses Pika to introspect the properties of the props class
 * 2. Reflection - uses Kotlin reflection to get the properties of the props class
 */
sealed interface PropsParsingStrategy<Props : ComposeProps> {
  fun createNewInstance(): Props
  fun props(): Map<String, ComposeViewProp>

  // Used with props that are represented as MutableState<T> - in this case, we need to unwrap the type to get T
  fun unwrappedProps(): Map<String, ComposeViewProp>

  @JvmInline
  value class Introspection<Props : ComposeProps>(
    private val introspectableData: PIntrospectionData<Props>
  ) : PropsParsingStrategy<Props> {
    override fun createNewInstance(): Props {
      @Suppress("UNCHECKED_CAST")
      return introspectableData.jClass.getDeclaredConstructor().newInstance() as Props
    }

    override fun props(): Map<String, ComposeViewProp> {
      val defaultProps = lazy { runCatching { createNewInstance() }.getOrNull() }
      return introspectableData.properties.associate { prop ->
        val propType = TypeDescriptor(
          typeInfo = prop.type.toRawTypeDescriptor(),
          kTypeProvider = { error("KType is not available for introspected properties, should not be accessed") }
        )

        @Suppress("UNCHECKED_CAST")
        val getter = prop::get as (Any) -> Any?
        prop.name to ComposeViewProp(
          prop.name,
          AnyType(propType),
          getter,
          defaultValueProvider = { defaultProps.value?.let(getter) }
        )
      }
    }

    override fun unwrappedProps(): Map<String, ComposeViewProp> {
      val defaultProps = lazy { runCatching { createNewInstance() }.getOrNull() }
      return introspectableData.properties.associate { prop ->
        val mutableStateType = (prop.type as? PTypeDescriptor.Concrete.Parameterized)
        requireNotNull(mutableStateType) {
          "Wrapped props must be of type MutableState<T>. Property ${prop.name} is not a valid wrapped prop because its return type is not parameterized."
        }
        val propTypeDescriptor = requireNotNull(mutableStateType.parameters.firstOrNull()) { "Can't unwrap prop type" }

        val propType = TypeDescriptor(
          typeInfo = propTypeDescriptor.toRawTypeDescriptor(),
          kTypeProvider = { error("KType is not available for introspected properties, should not be accessed") }
        )

        @Suppress("UNCHECKED_CAST")
        val getter = prop::get as (Any) -> Any?
        prop.name to ComposeViewProp(
          prop.name,
          AnyType(propType),
          getter,
          defaultValueProvider = { (defaultProps.value?.let(getter) as? MutableState<*>)?.value }
        )
      }
    }
  }

  @JvmInline
  value class Reflection<Props : ComposeProps>(
    private val propsClass: KClass<*>
  ) : PropsParsingStrategy<Props> {
    override fun createNewInstance(): Props {
      @Suppress("UNCHECKED_CAST")
      return propsClass.java.getDeclaredConstructor().newInstance() as Props
    }

    override fun props(): Map<String, ComposeViewProp> {
      val defaultProps = lazy { runCatching { createNewInstance() }.getOrNull() }
      return propsClass.memberProperties.associate { prop ->
        val kType = prop.returnType
        val getter: (Any) -> Any? = { self -> prop.getter.call(self) }
        prop.name to ComposeViewProp(
          prop.name,
          AnyType(kType.toTypeDescriptor()),
          propertyGetter = getter,
          defaultValueProvider = { defaultProps.value?.let(getter) }
        )
      }
    }

    override fun unwrappedProps(): Map<String, ComposeViewProp> {
      val defaultProps = lazy { runCatching { createNewInstance() }.getOrNull() }
      return propsClass.memberProperties.associate { prop ->
        val kType = prop.returnType.arguments.first().type
        requireNotNull(kType) {
          "Wrapped props must be of type MutableState<T>. Property ${prop.name} is not a valid wrapped prop because its return type is not parameterized."
        }
        val getter: (Any) -> Any? = { self -> prop.getter.call(self) }
        prop.name to ComposeViewProp(
          prop.name,
          AnyType(kType.toTypeDescriptor()),
          propertyGetter = getter,
          defaultValueProvider = { (defaultProps.value?.let(getter) as? MutableState<*>)?.value }
        )
      }
    }
  }
}
