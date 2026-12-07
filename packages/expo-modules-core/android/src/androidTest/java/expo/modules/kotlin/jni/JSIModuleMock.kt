@file:OptIn(ExperimentalCoroutinesApi::class)

package expo.modules.kotlin.jni

import android.view.View
import com.facebook.react.bridge.ReactContext
import com.facebook.react.common.annotations.FrameworkAPI
import com.google.common.truth.Truth
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModuleHolder
import expo.modules.kotlin.ModuleRegistry
import expo.modules.kotlin.defaultmodules.CoreModule
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.jni.tests.RuntimeHolder
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.modules.ModuleDefinitionBuilder
import expo.modules.kotlin.runtime.MainRuntime
import expo.modules.kotlin.sharedobjects.ClassRegistry
import expo.modules.kotlin.sharedobjects.SharedObjectRegistry
import expo.modules.kotlin.weak
import io.mockk.clearMocks
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope

internal class JSIInteropState(
  val methodQueue: TestScope,
  val classRegistry: ClassRegistry,
  val jniDeallocator: JNIDeallocator
) {
  lateinit var coreModule: ModuleHolder<CoreModule>
  lateinit var registry: ModuleRegistry
  lateinit var sharedObjectRegistry: SharedObjectRegistry
  lateinit var jsiContext: JSIContext
}

// Creating MockK proxies on ART costs ~0.6–0.9s per call; reuse them with fresh per-test state.
internal object SharedJSIInteropMocks {
  @Volatile
  var currentState: JSIInteropState? = null

  private val state: JSIInteropState
    get() = checkNotNull(currentState) { "JSIInteropState accessed outside withJSIInterop" }

  private val viewMock: View = mockk()

  val reactContextMock: ReactContext = mockk<ReactContext>().apply {
    every { isBridgeless } returns false
    every { hasCatalystInstance() } returns true
    every { hasActiveReactInstance() } returns true
  }

  val appContextMock: AppContext = mockk<AppContext>()
  val runtimeContext: MainRuntime = mockk<MainRuntime>()

  init {
    every { appContextMock.findView<View>(any()) } answers { viewMock }
    every { appContextMock.runtime } answers { runtimeContext }
    every { appContextMock.modulesQueue } answers { state.methodQueue }
    every { appContextMock.mainQueue } answers { state.methodQueue }
    every { appContextMock.backgroundCoroutineScope } answers { state.methodQueue }
    every { appContextMock.reactContext } answers { reactContextMock }
    every { appContextMock.assertMainThread() } answers { }
    every { appContextMock.registry } answers { state.registry }

    every { runtimeContext.classRegistry } answers { state.classRegistry }
    every { runtimeContext.appContext } answers { appContextMock }
    every { runtimeContext.coreModule } answers { state.coreModule }
    every { runtimeContext.sharedObjectRegistry } answers { state.sharedObjectRegistry }
    every { runtimeContext.deallocator } answers { state.jniDeallocator }
    every { runtimeContext.jsiContext } answers { state.jsiContext }
  }

  fun clearRecordedCalls() {
    clearMocks(
      appContextMock,
      runtimeContext,
      reactContextMock,
      answers = false,
      recordedCalls = true,
      childMocks = false,
      verificationMarks = false,
      exclusionRules = false
    )
  }
}

/**
 * Sets up a test jsi environment with provided modules.
 */
@OptIn(ExperimentalCoroutinesApi::class, FrameworkAPI::class)
internal inline fun withJSIInterop(
  vararg modules: Module,
  numberOfReloads: Int = 1,
  jsHeapAccessExecutor: JSHeapAccessExecutor? = null,
  block: JSIContext.(methodQueue: TestScope) -> Unit
) {
  val appContextMock = SharedJSIInteropMocks.appContextMock
  val runtimeContext = SharedJSIInteropMocks.runtimeContext
  val methodQueue = TestScope()
  val jniDeallocator = JNIDeallocator(shouldCreateDestructorThread = false)
  val interopState = JSIInteropState(
    methodQueue = methodQueue,
    classRegistry = ClassRegistry(),
    jniDeallocator = jniDeallocator
  )

  val previousState = SharedJSIInteropMocks.currentState
  SharedJSIInteropMocks.currentState = interopState
  try {
    repeat(numberOfReloads) {
      interopState.coreModule = run {
        val module = CoreModule()
        module._appContextHolder = appContextMock.weak()
        ModuleHolder(module, "CoreModule")
      }

      interopState.registry = ModuleRegistry(appContextMock.weak()).apply {
        modules.forEach {
          register(it, null)
        }
      }
      interopState.sharedObjectRegistry = SharedObjectRegistry(appContextMock.runtime)

      val runtimeHolder = RuntimeHolder()
      val runtimePtr = runtimeHolder.createRuntime()
      val callInvokerHolder = runtimeHolder.createCallInvoker()

      val jsiContext = MainRuntimeInstaller(runtimeContext)
        .install(
          runtimePtr,
          callInvokerHolder
        )
      jsiContext.setJSHeapAccessExecutor(jsHeapAccessExecutor)
      interopState.jsiContext = jsiContext

      jniDeallocator.use {
        block(jsiContext, methodQueue)
      }

      // We aim to closely replicate the lifecycle of each part as it functions in the real app.
      // That’s why the JSIContext outlives the JS runtime.
      runtimeHolder.close()
      jsiContext.close()
      callInvokerHolder.resetNative()
    }
  } finally {
    SharedJSIInteropMocks.currentState = previousState
    if (previousState == null) {
      SharedJSIInteropMocks.clearRecordedCalls()
    }
  }
  Truth.assertWithMessage("Memory leak detected").that(jniDeallocator.inspectMemory()).isEmpty()
}

open class TestContext(
  val jsiInterop: JSIContext,
  val methodQueue: TestScope
) {
  fun global() = jsiInterop.global()
  fun evaluateScript(script: String) = jsiInterop.evaluateScript(script)
  fun evaluateScript(vararg script: String) =
    jsiInterop.evaluateScript(script.joinToString(separator = "\n"))

  fun waitForAsyncFunction(jsCode: String) = jsiInterop.waitForAsyncFunction(methodQueue, jsCode)
}

class SingleTestContext(
  moduleName: String,
  jsiInterop: JSIContext,
  methodQueue: TestScope
) : TestContext(jsiInterop, methodQueue) {
  val moduleRef = "expo.modules.$moduleName"

  fun property(propertyName: String) =
    jsiInterop.evaluateScript("$moduleRef.$propertyName")

  fun property(propertyName: String, newValue: String) {
    jsiInterop.evaluateScript("$moduleRef.$propertyName = $newValue")
  }

  fun call(functionName: String, args: String = "") = jsiInterop.evaluateScript(
    "$moduleRef.$functionName($args)"
  )

  fun callVoid(functionName: String, args: String = "") = jsiInterop.evaluateVoidScript(
    "$moduleRef.$functionName($args)"
  )

  fun callClass(className: String, functionName: String? = null, args: String = ""): JavaScriptValue {
    if (functionName == null) {
      return jsiInterop.evaluateScript("new $moduleRef.$className()")
    }

    return jsiInterop.evaluateScript("(new $moduleRef.$className()).$functionName($args)")
  }

  fun callClassStatic(className: String, functionName: String, args: String = "") =
    jsiInterop.evaluateScript(
      "$moduleRef.$className.$functionName($args)"
    )

  fun callClassStaticAsync(className: String, functionName: String, args: String = "", shouldBeResolved: Boolean = true) =
    jsiInterop.waitForAsyncFunction(
      methodQueue,
      "$moduleRef.$className.$functionName($args)",
      shouldBeResolved
    )

  fun classProperty(className: String, propertyName: String) =
    jsiInterop.evaluateScript("(new $moduleRef.$className()).$propertyName")

  fun callAsync(functionName: String, args: String = "", shouldBeResolved: Boolean = true) =
    jsiInterop.waitForAsyncFunction(
      methodQueue,
      "$moduleRef.$functionName($args)",
      shouldBeResolved
    )

  fun clearLastPromise() = jsiInterop.clearPendingPromise()

  fun getLastPromiseResult() = jsiInterop.getPendingPromise()

  fun callClassAsync(className: String, functionName: String? = null, args: String = ""): JavaScriptValue? {
    if (functionName == null) {
      return jsiInterop.evaluateScript("new $moduleRef.$className()")
    }

    return jsiInterop.waitForAsyncFunction(methodQueue, "(new $moduleRef.$className()).$functionName($args)")
  }

  fun callViewAsync(viewName: String, functionName: String, args: String = "", shouldBeResolved: Boolean = true): JavaScriptValue {
    return jsiInterop.waitForAsyncFunction(methodQueue, "$moduleRef.$viewName.$functionName($args)", shouldBeResolved)
  }
}

internal inline fun withSingleModule(
  module: Module,
  numberOfReloads: Int = 1,
  block: SingleTestContext.() -> Unit
) {
  withJSIInterop(
    module,
    numberOfReloads = numberOfReloads,
    block = { methodQueue ->
      val appContext = runtimeHolder.get()?.appContext
        ?: throw IllegalStateException("AppContext is not available")
      val moduleList = appContext.registry.registry.toList()
      if (moduleList.size != 1) {
        throw IllegalStateException("Module list should contain only one module")
      }
      val (moduleName) = moduleList.first()
      val testContext = SingleTestContext(moduleName, this, methodQueue)
      block.invoke(testContext)
    }
  )
}

internal inline fun withSingleModule(
  crossinline definition: ModuleDefinitionBuilder.() -> Unit = {},
  numberOfReloads: Int = 1,
  block: SingleTestContext.() -> Unit
) {
  var moduleName = "TestModule"
  withJSIInterop(
    object : Module() {
      override fun definition() = ModuleDefinition {
        Name(moduleName)
        definition()

        name?.let {
          moduleName = it
        }
      }
    },
    numberOfReloads = numberOfReloads,
    block = { methodQueue ->
      val testContext = SingleTestContext(moduleName, this, methodQueue)
      block.invoke(testContext)
    }
  )
}

/**
 * A syntax sugar that creates a new module from the definition block.
 */
internal inline fun inlineModule(
  crossinline block: ModuleDefinitionBuilder.() -> Unit
) = object : Module() {
  override fun definition() = ModuleDefinition { block.invoke(this) }
}

@Throws(PromiseException::class)
internal fun JSIContext.getPendingPromise(
  shouldBeResolved: Boolean = true
): JavaScriptValue = with(global()) {
  if (hasProperty("promiseError")) {
    val jsError = getProperty("promiseError").getObject()
    val code = jsError.getProperty("code").getString()
    val errorMessage = jsError.getProperty("message").getString()
    throw PromiseException(code, errorMessage)
  }

  if (!hasProperty("promiseResult")) {
    if (shouldBeResolved == true) {
      throw PromiseException("ERR_PROMISE", "Promise wasn't resolved, but it should be.")
    }
  }

  return getProperty("promiseResult")
}

private fun JSIContext.clearPendingPromise() {
  evaluateScript(
    """
    delete global.promiseResult
    delete global.promiseError
    """.trimIndent()
  )
}

@Suppress("NOTHING_TO_INLINE")
@OptIn(ExperimentalCoroutinesApi::class)
@Throws(PromiseException::class)
internal inline fun JSIContext.waitForAsyncFunction(
  methodQueue: TestScope,
  jsCode: String,
  shouldBeResolved: Boolean = true
): JavaScriptValue {
  clearPendingPromise()
  evaluateScript(
    """
    $jsCode.then(r => global.promiseResult = r).catch(e => global.promiseError = e)
    """.trimIndent()
  )

  methodQueue.testScheduler.advanceUntilIdle()
  drainJSEventLoop()

  return getPendingPromise(shouldBeResolved)
}

class PromiseException(code: String, message: String) : CodedException(code, message, null)
