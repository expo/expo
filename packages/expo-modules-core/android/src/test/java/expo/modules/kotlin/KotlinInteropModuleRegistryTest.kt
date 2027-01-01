package expo.modules.kotlin

import android.view.View
import com.facebook.react.bridge.JavaOnlyArray
import com.facebook.react.bridge.JavaOnlyMap
import com.google.common.truth.Truth
import expo.modules.PromiseMock
import expo.modules.PromiseState
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.LazyModuleDefinition
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import io.mockk.mockk
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.lang.ref.WeakReference
import java.util.concurrent.atomic.AtomicInteger
import expo.modules.kotlin.types.OptimizedRecord

private class TestException : CodedException("Something went wrong")

@OptimizedRecord
private class TestRecord : Record {
  @Field
  lateinit var string: String
}

private class TestModule1 : Module() {
  override fun definition() = ModuleDefinition {
    Name("test-1")
    AsyncFunction("f1") {
      throw NullPointerException()
    }
    @Suppress("UNUSED_ANONYMOUS_PARAMETER")
    AsyncFunction<Int, TestRecord>("f2") { record ->
      throw NullPointerException()
    }
    Constants {
      mapOf(
        "c1" to 123,
        "c2" to "123"
      )
    }
  }
}

private class TestModule2 : Module() {
  override fun definition() = ModuleDefinition {
    Name("test-2")
    AsyncFunction("f1") {
      throw TestException()
    }
    AsyncFunction("f2") { arg1: Int ->
      arg1
    }
    View(View::class) {
    }
  }
}

private class LazyTestModule : Module(), LazyModuleDefinition {
  override fun definition() = ModuleDefinition {
    builds.incrementAndGet()
    Name("lazy-test")
    AsyncFunction("f1") { 42 }
  }

  companion object {
    val builds = AtomicInteger()
  }
}

private val provider = object : ModulesProvider {
  override fun getModulesMap(): Map<Class<out Module>, String?> {
    return mapOf(
      TestModule1::class.java to null,
      TestModule2::class.java to null
    )
  }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class KotlinInteropModuleRegistryTest {
  private val interopModuleRegistry = KotlinInteropModuleRegistry(
    provider,
    mockk(relaxed = true),
    WeakReference(mockk(relaxed = true))
  )

  @Test
  fun `should register modules from provider`() {
    interopModuleRegistry.hasModule("test-1")
    interopModuleRegistry.hasModule("test-2")
  }

  @Test
  fun `call method should reject if something goes wrong`() {
    val mockedPromise = PromiseMock()
    val mockedPromise2 = PromiseMock()

    interopModuleRegistry.callMethod("test-1", "f1", JavaOnlyArray(), mockedPromise)
    interopModuleRegistry.callMethod("test-2", "f1", JavaOnlyArray(), mockedPromise2)

    Truth.assertThat(mockedPromise.state).isEqualTo(PromiseState.REJECTED)
    Truth.assertThat(mockedPromise.rejectMessage).isEqualTo(
      """
      Call to function 'test-1.f1' has been rejected.
      → Caused by: java.lang.NullPointerException
      """.trimIndent()
    )

    Truth.assertThat(mockedPromise2.state).isEqualTo(PromiseState.REJECTED)
    Truth.assertThat(mockedPromise2.rejectMessage).isEqualTo(
      """
      Call to function 'test-2.f1' has been rejected.
      → Caused by: Something went wrong
      """.trimIndent()
    )
  }

  @Test
  fun `call method should reject if method was called with incorrect arguments`() {
    val testCases = listOf(
      Triple(
        "test-1",
        "f10",
        JavaOnlyArray()
      ) to """
        Call to function 'test-1.f10' has been rejected.
        → Caused by: Method does not exist.
      """.trimIndent(),
      Triple(
        "test-1",
        "f1",
        JavaOnlyArray().apply { pushInt(1) }
      ) to """
        Call to function 'test-1.f1' has been rejected.
        → Caused by: Received 1 arguments, but 0 was expected
      """.trimIndent(),
      Triple(
        "test-2",
        "f2",
        JavaOnlyArray()
      ) to """
        Call to function 'test-2.f2' has been rejected.
        → Caused by: Received 0 arguments, but 1 was expected
      """.trimIndent(),
      Triple(
        "test-1",
        "f2",
        JavaOnlyArray().apply { pushMap(JavaOnlyMap().apply { putInt("string", 10) }) }
      ) to """
        Call to function 'test-1.f2' has been rejected.
        → Caused by: The 1st argument cannot be cast to type class expo.modules.kotlin.TestRecord (received class com.facebook.react.bridge.JavaOnlyMap)
        → Caused by: Cannot cast value for field 'string' ('class java.lang.String') in record 'class expo.modules.kotlin.TestRecord'.
        → Caused by: java.lang.ClassCastException: class java.lang.Double cannot be cast to class java.lang.String (java.lang.Double and java.lang.String are in module java.base of loader 'bootstrap')
      """.trimIndent()
    )

    testCases.forEach {
      val callValues = it.first
      val expected = it.second
      val promise = PromiseMock()

      interopModuleRegistry.callMethod(callValues.first, callValues.second, callValues.third, promise)

      Truth.assertThat(promise.state).isEqualTo(PromiseState.REJECTED)
      Truth.assertThat(promise.rejectMessage).contains(expected)
    }
  }

  @Test
  fun `should not build lazy definitions to export view managers`() {
    LazyTestModule.builds.set(0)
    val registry = KotlinInteropModuleRegistry(
      object : ModulesProvider {
        override fun getModulesMap(): Map<Class<out Module>, String?> = mapOf(
          TestModule2::class.java to null,
          LazyTestModule::class.java to "lazy-test"
        )
      },
      mockk(relaxed = true),
      WeakReference(mockk(relaxed = true))
    )

    Truth.assertThat(registry.hasModule("lazy-test")).isTrue()
    Truth.assertThat(registry.exportViewManagerDelegates().map { it.moduleHolder.name }).contains("test-2")
    Truth.assertThat(registry.exportViewManagerDelegates().map { it.moduleHolder.name }).doesNotContain("lazy-test")
    Truth.assertThat(registry.viewManagersMetadata().keys).contains("test-2")
    Truth.assertThat(LazyTestModule.builds.get()).isEqualTo(0)

    val promise = PromiseMock()
    registry.callMethod("lazy-test", "f1", JavaOnlyArray(), promise)
    registry.callMethod("lazy-test", "f1", JavaOnlyArray(), PromiseMock())

    Truth.assertThat(promise.state).isEqualTo(PromiseState.RESOLVED)
    Truth.assertThat(promise.resolveValue).isEqualTo(42)
    Truth.assertThat(LazyTestModule.builds.get()).isEqualTo(1)
  }
}
