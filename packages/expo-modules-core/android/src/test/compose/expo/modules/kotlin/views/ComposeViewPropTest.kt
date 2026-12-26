package expo.modules.kotlin.views

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.mutableStateOf
import androidx.test.core.app.ApplicationProvider
import com.facebook.react.bridge.Dynamic
import com.facebook.react.bridge.DynamicFromObject
import com.facebook.react.bridge.JavaOnlyArray
import com.facebook.react.bridge.JavaOnlyMap
import com.google.common.truth.Truth.assertThat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.exception.CollectionElementCastException
import expo.modules.kotlin.exception.PropSetException
import expo.modules.kotlin.types.testConverterContext
import io.mockk.mockk
import org.junit.Assert.assertThrows
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@OptimizedComposeProps
internal data class OptimizedTestProps(
  val modifiers: List<Map<String, Dynamic>> = emptyList(),
  val enabled: Boolean = true,
  val label: String? = null
) : ComposeProps

internal data class ReflectionTestProps(
  val modifiers: List<Map<String, Dynamic>> = emptyList(),
  val enabled: Boolean = true,
  val label: String? = null
) : ComposeProps

@OptimizedComposeProps
internal data class WrappedTestProps(
  val modifiers: MutableState<List<Map<String, Dynamic>>> = mutableStateOf(emptyList()),
  val enabled: MutableState<Boolean> = mutableStateOf(true),
  val label: MutableState<String?> = mutableStateOf(null)
) : ComposeProps

internal class TestWrappedComposeView(
  context: Context,
  appContext: AppContext
) : ExpoComposeView<WrappedTestProps>(context, appContext) {
  override val props = WrappedTestProps()

  @Composable
  override fun ComposableScope.Content() = Unit
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class ComposeViewPropTest {
  private val context: Context = ApplicationProvider.getApplicationContext()
  private val appContext: AppContext = mockk(relaxed = true)

  private fun paddingModifierArray(): JavaOnlyArray {
    return JavaOnlyArray.of(
      JavaOnlyMap.of("\$type", "paddingAll", "all", 24.0)
    )
  }

  private fun dynamicNullFromMap(key: String): Dynamic {
    return JavaOnlyMap().apply { putNull(key) }.getDynamic(key)
  }

  @Test
  fun `resets modifiers to default empty list when receiving Dynamic null from map or Kotlin null on ComposeFunctionHolder`() {
    val strategy = toPropsParsingStrategy<OptimizedTestProps>()
    assertThat(strategy).isInstanceOf(PropsParsingStrategy.Introspection::class.java)
    val propsMap = strategy.props()
    val holder = ComposeFunctionHolder(
      context = context,
      appContext = appContext,
      name = "ColumnView",
      composableContent = { _ -> },
      props = strategy.createNewInstance(),
      callbacksDefinition = null
    )

    propsMap.getValue("label").set(DynamicFromObject("hello"), holder, testConverterContext)
    propsMap.getValue("modifiers").set(DynamicFromObject(paddingModifierArray()), holder, testConverterContext)

    assertThat(holder.propsMutableState.value.modifiers).hasSize(1)
    assertThat(holder.propsMutableState.value.label).isEqualTo("hello")

    // Simulates React Native sending { modifiers: null } via ReadableMap.getDynamic("modifiers")
    propsMap.getValue("modifiers").set(dynamicNullFromMap("modifiers"), holder, testConverterContext)

    assertThat(holder.propsMutableState.value.modifiers).isEmpty()
    assertThat(holder.propsMutableState.value.label).isEqualTo("hello")

    propsMap.getValue("modifiers").set(DynamicFromObject(paddingModifierArray()), holder, testConverterContext)
    assertThat(holder.propsMutableState.value.modifiers).hasSize(1)

    propsMap.getValue("modifiers").set(null as Any?, holder, testConverterContext)
    assertThat(holder.propsMutableState.value.modifiers).isEmpty()
  }

  @Test
  fun `resets non-nullable primitive prop to its Kotlin default when receiving Dynamic null`() {
    val strategy = toPropsParsingStrategy<OptimizedTestProps>()
    val propsMap = strategy.props()
    val holder = ComposeFunctionHolder(
      context = context,
      appContext = appContext,
      name = "TestView",
      composableContent = { _ -> },
      props = strategy.createNewInstance(),
      callbacksDefinition = null
    )

    propsMap.getValue("enabled").set(DynamicFromObject(false), holder, testConverterContext)
    assertThat(holder.propsMutableState.value.enabled).isFalse()

    propsMap.getValue("enabled").set(dynamicNullFromMap("enabled"), holder, testConverterContext)
    assertThat(holder.propsMutableState.value.enabled).isTrue()

    propsMap.getValue("enabled").set(DynamicFromObject(false), holder, testConverterContext)
    propsMap.getValue("enabled").set(DynamicFromObject(null), holder, testConverterContext)
    assertThat(holder.propsMutableState.value.enabled).isTrue()
  }

  @Test
  fun `sets nullable prop to null when receiving Dynamic null`() {
    val strategy = toPropsParsingStrategy<OptimizedTestProps>()
    val propsMap = strategy.props()
    val holder = ComposeFunctionHolder(
      context = context,
      appContext = appContext,
      name = "TestView",
      composableContent = { _ -> },
      props = strategy.createNewInstance(),
      callbacksDefinition = null
    )

    propsMap.getValue("label").set(DynamicFromObject("hello"), holder, testConverterContext)
    assertThat(holder.propsMutableState.value.label).isEqualTo("hello")

    propsMap.getValue("label").set(dynamicNullFromMap("label"), holder, testConverterContext)
    assertThat(holder.propsMutableState.value.label).isNull()
  }

  @Test
  fun `still throws PropSetException for invalid non-null modifiers element`() {
    val strategy = toPropsParsingStrategy<OptimizedTestProps>()
    val propsMap = strategy.props()
    val holder = ComposeFunctionHolder(
      context = context,
      appContext = appContext,
      name = "ColumnView",
      composableContent = { _ -> },
      props = strategy.createNewInstance(),
      callbacksDefinition = null
    )

    val invalidArray = JavaOnlyArray().apply { pushString("invalid") }
    val exception = assertThrows(PropSetException::class.java) {
      propsMap.getValue("modifiers").set(DynamicFromObject(invalidArray), holder, testConverterContext)
    }

    assertThat(exception.cause).isInstanceOf(CollectionElementCastException::class.java)
  }

  @Test
  fun `resets non-nullable props using Reflection strategy`() {
    val strategy = PropsParsingStrategy.Reflection<ReflectionTestProps>(ReflectionTestProps::class)
    val propsMap = strategy.props()
    val holder = ComposeFunctionHolder(
      context = context,
      appContext = appContext,
      name = "ReflectionView",
      composableContent = { _ -> },
      props = strategy.createNewInstance(),
      callbacksDefinition = null
    )

    propsMap.getValue("modifiers").set(DynamicFromObject(paddingModifierArray()), holder, testConverterContext)
    propsMap.getValue("enabled").set(DynamicFromObject(false), holder, testConverterContext)
    assertThat(holder.propsMutableState.value.modifiers).hasSize(1)
    assertThat(holder.propsMutableState.value.enabled).isFalse()

    propsMap.getValue("modifiers").set(dynamicNullFromMap("modifiers"), holder, testConverterContext)
    propsMap.getValue("enabled").set(dynamicNullFromMap("enabled"), holder, testConverterContext)
    assertThat(holder.propsMutableState.value.modifiers).isEmpty()
    assertThat(holder.propsMutableState.value.enabled).isTrue()
  }

  @Test
  fun `resets MutableState wrapped non-nullable props to default on class-based ExpoComposeView`() {
    val strategy = toPropsParsingStrategy<WrappedTestProps>()
    assertThat(strategy).isInstanceOf(PropsParsingStrategy.Introspection::class.java)
    val propsMap = strategy.unwrappedProps()
    val view = TestWrappedComposeView(context, appContext)

    propsMap.getValue("modifiers").set(DynamicFromObject(paddingModifierArray()), view, testConverterContext)
    propsMap.getValue("enabled").set(DynamicFromObject(false), view, testConverterContext)
    assertThat(view.props.modifiers.value).hasSize(1)
    assertThat(view.props.enabled.value).isFalse()

    propsMap.getValue("modifiers").set(dynamicNullFromMap("modifiers"), view, testConverterContext)
    propsMap.getValue("enabled").set(dynamicNullFromMap("enabled"), view, testConverterContext)
    assertThat(view.props.modifiers.value).isEmpty()
    assertThat(view.props.enabled.value).isTrue()
  }

  @Test
  fun `createComposeProps resets non-nullable modifiers prop when map contains null`() {
    val rawProps = JavaOnlyMap().apply {
      putNull("modifiers")
      putString("label", "hi")
    }

    val props = createComposeProps<OptimizedTestProps>(rawProps, testConverterContext)

    assertThat(props.modifiers).isEmpty()
    assertThat(props.label).isEqualTo("hi")
  }
}
