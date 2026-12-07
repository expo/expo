package expo.modules.kotlin.activityresult

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Looper
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import expo.modules.kotlin.providers.CurrentActivityProvider
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSystemClock
import java.io.Serializable
import java.time.Duration

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class AppContextActivityResultRegistryTest {
  private val activityControllers = mutableListOf<ActivityController<TestActivity>>()
  private val activity = buildActivity().get()
  private val provider = object : CurrentActivityProvider {
    override var currentActivity: Activity? = activity
  }
  private val contract = object : AppContextActivityResultContract<String, String> {
    override fun createIntent(context: Context, input: String) = Intent("test.activity.result")
    override fun parseResult(input: String, resultCode: Int, intent: Intent?): String = "$input:$resultCode"
  }
  private val managers = mutableListOf<ActivityResultsManager>()
  private val registries = mutableListOf<AppContextActivityResultRegistry>()
  private var coldCode = 500000

  @After
  fun tearDown() {
    managers.forEach { it.onDestroy() }
    registries.forEach { it.destroy() }
    for (controller in activityControllers) {
      when (controller.get().lifecycle.currentState) {
        Lifecycle.State.INITIALIZED -> controller.create().destroy()
        Lifecycle.State.STARTED -> controller.stop().destroy()
        Lifecycle.State.CREATED -> controller.destroy()
        else -> Unit
      }
    }
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(EXPIRATION_TIME))
  }

  @Test
  fun `cold raw capture delivers before or after registration`() {
    for (registerFirst in listOf(true, false)) {
      val registry = newRegistry()
      val results = mutableListOf<String>()
      val code = saveColdLaunch()
      val register = { registry.register("picker", startedOwner(), contract) { _, result -> results.add(result) } }
      if (registerFirst) {
        register()
      }
      ActivityResultsManager.captureActivityResult(activity, code, Activity.RESULT_OK, null)
      if (!registerFirst) {
        assertTrue(results.isEmpty())
        assertTrue(registry.dispatchResult(activity, code, Activity.RESULT_CANCELED, null))
        register()
      }
      assertEquals(listOf("photo:-1"), results)
      assertFalse(registry.dispatchResult(code, Activity.RESULT_OK, null))
      registry.destroy()
    }
  }

  @Test
  fun `cold forwarding delivers before or after registration`() {
    for (registerFirst in listOf(true, false)) {
      val registry = newRegistry()
      val results = mutableListOf<String>()
      val code = saveColdLaunch()
      val register = { registry.register("picker", startedOwner(), contract) { _, result -> results.add(result) } }
      if (registerFirst) {
        register()
      }
      assertTrue(registry.dispatchResult(activity, code, Activity.RESULT_OK, null))
      if (!registerFirst) {
        assertTrue(results.isEmpty())
        ActivityResultsManager.captureActivityResult(activity, code, Activity.RESULT_CANCELED, null)
        register()
      }
      assertEquals(listOf("photo:-1"), results)
      assertFalse(registry.dispatchResult(code, Activity.RESULT_OK, null))
      registry.destroy()
    }
  }

  @Test
  fun `raw capture before manager creation keeps the returned Intent for the receiving Activity`() {
    val rawContract = object : AppContextActivityResultContract<String, String> by contract {
      override fun parseResult(input: String, resultCode: Int, intent: Intent?): String =
        "${contract.parseResult(input, resultCode, intent)}:${intent?.getStringExtra("marker")}"
    }
    val code = saveColdLaunch(rawContract.javaClass.name)
    val store = ActivityResultStore(activity)
    val data = Intent().putExtra("marker", "raw")
    ActivityResultsManager.captureActivityResult(activity, code, Activity.RESULT_OK, data)
    assertEquals("photo", store.load(code, ActivityResultOrigin(activity))?.input)

    val registry = newRegistry()
    val results = mutableListOf<String>()
    registry.register("picker", startedOwner(), rawContract) { _, result -> results.add(result) }
    assertEquals(listOf("photo:-1:raw"), results)
    assertFalse(store.contains(code))
  }

  @Test
  fun `an unrelated legacy notification leaves a buffered return with its receiving Activity`() {
    val receiver = startedActivity().get()
    val unrelated = startedActivity().get().apply { hostTaskId = 2 }
    val code = saveColdLaunch(host = receiver)
    val results = mutableListOf<String>()
    ActivityResultsManager.captureActivityResult(receiver, code, Activity.RESULT_OK, null)

    provider.currentActivity = unrelated
    val unrelatedRegistry = newRegistry(unrelated)
    unrelatedRegistry.register("picker", unrelated, contract) { _, result -> results.add("unrelated:$result") }
    unrelatedRegistry.dispatchResult(code, Activity.RESULT_CANCELED, null)

    provider.currentActivity = receiver
    val receivingRegistry = newRegistry(receiver)
    receivingRegistry.register("picker", receiver, contract) { _, result -> results.add("receiver:$result") }
    receivingRegistry.dispatchResult(receiver, code, Activity.RESULT_CANCELED, null)
    assertEquals(listOf("receiver:photo:-1"), results)
    assertFalse(receivingRegistry.dispatchResult(receiver, code, Activity.RESULT_OK, null))
  }

  @Test
  fun `a cold legacy return leaves the descriptor for an explicit receiver when two instances are live`() {
    val receiver = startedActivity().get()
    val foreground = startedActivity().get()
    val code = saveColdLaunch(host = receiver)
    val results = mutableListOf<String>()
    val receivingRegistry = newRegistry(receiver)
    receivingRegistry.register("picker", receiver, contract) { _, result -> results.add("receiver:$result") }
    provider.currentActivity = foreground
    val foregroundRegistry = newRegistry(foreground)
    foregroundRegistry.register("picker", foreground, contract) { _, result -> results.add("foreground:$result") }

    foregroundRegistry.dispatchResult(code, Activity.RESULT_OK, null)
    assertEquals(emptyList<String>(), results)
    assertTrue(ActivityResultStore(receiver).contains(code))

    assertTrue(receivingRegistry.dispatchResult(receiver, code, Activity.RESULT_OK, null))
    assertEquals(listOf("receiver:photo:-1"), results)
    assertFalse(ActivityResultStore(receiver).contains(code))
  }

  @Test
  fun `a cold legacy return waits for the actual receiver even before it registers`() {
    val receiver = startedActivity().get()
    val foreground = startedActivity().get()
    val code = saveColdLaunch(host = receiver)
    val results = mutableListOf<String>()
    provider.currentActivity = foreground
    val foregroundRegistry = newRegistry(foreground)
    foregroundRegistry.register("picker", foreground, contract) { _, result -> results.add("foreground:$result") }

    foregroundRegistry.dispatchResult(code, Activity.RESULT_OK, null)
    assertEquals(emptyList<String>(), results)
    assertTrue(ActivityResultStore(receiver).contains(code))

    val receivingRegistry = newRegistry(receiver)
    assertTrue(receivingRegistry.dispatchResult(receiver, code, Activity.RESULT_OK, null))
    assertTrue(results.isEmpty())
    receivingRegistry.register("picker", receiver, contract) { _, result -> results.add("receiver:$result") }
    assertEquals(listOf("receiver:photo:-1"), results)
    assertFalse(receivingRegistry.dispatchResult(receiver, code, Activity.RESULT_OK, null))
    assertFalse(ActivityResultStore(receiver).contains(code))
  }

  @Test
  fun `an orphan waits for explicit delivery when replacements have different registries`() {
    val original = startedActivity()
    provider.currentActivity = original.get()
    val originalRegistry = newRegistry(original.get())
    originalRegistry.register("picker", original.get(), contract) { _, _ -> error("Unexpected original fallback") }
      .launch("photo") { error("Destroyed Activity callback") }
    val code = original.get().requestCode
    original.stop().destroy()
    originalRegistry.destroy()

    val receiver = startedActivity().get()
    val foreground = startedActivity().get()
    val results = mutableListOf<String>()
    val receivingRegistry = newRegistry(receiver)
    receivingRegistry.register("picker", receiver, contract) { _, result -> results.add("receiver:$result") }
    provider.currentActivity = foreground
    val foregroundRegistry = newRegistry(foreground)
    foregroundRegistry.register("picker", foreground, contract) { _, result -> results.add("foreground:$result") }

    foregroundRegistry.dispatchResult(code, Activity.RESULT_OK, null)
    assertEquals(emptyList<String>(), results)
    assertTrue(ActivityResultStore(receiver).contains(code))

    assertTrue(receivingRegistry.dispatchResult(receiver, code, Activity.RESULT_OK, null))
    assertEquals(listOf("receiver:photo:-1"), results)
    assertFalse(receivingRegistry.dispatchResult(receiver, code, Activity.RESULT_OK, null))
    assertFalse(ActivityResultStore(receiver).contains(code))
  }

  @Test
  fun `a saved launch is recovered only by its originating task`() {
    val code = saveColdLaunch()
    val otherActivity = buildActivity().get().apply { hostTaskId = 2 }
    val other = newRegistry(otherActivity)
    assertFalse(other.dispatchResult(otherActivity, code, Activity.RESULT_OK, null))

    val results = mutableListOf<String>()
    val own = newRegistry()
    own.register("picker", startedOwner(), contract) { _, result -> results.add(result) }
    assertTrue(own.dispatchResult(activity, code, Activity.RESULT_OK, null))
    assertEquals(listOf("photo:-1"), results)
  }

  @Test
  fun `the live owner wins regardless of which registry sees the result first`() {
    for (otherFirst in listOf(true, false)) {
      val results = mutableListOf<String>()
      val original = newRegistry()
      original.register("picker", activity, contract) { _, _ -> error("Unexpected fallback") }
        .launch("photo") { results.add("live:$it") }
      val code = activity.requestCode
      val other = newRegistry()
      other.register("picker", startedOwner(), contract) { _, result -> results.add("restored:$result") }

      val (first, second) = if (otherFirst) {
        other to original
      } else {
        original to other
      }
      assertTrue(first.dispatchResult(activity, code, Activity.RESULT_OK, null))
      assertFalse(second.dispatchResult(activity, code, Activity.RESULT_OK, null))
      assertEquals(listOf("live:photo:-1"), results)
      original.destroy()
      other.destroy()
    }
  }

  @Test
  @Config(instrumentedPackages = ["expo.modules.kotlin.activityresult"])
  fun `raw capture settles a live suspended launch after the recovery deadline`() = runBlocking {
    val registry = newRegistry()
    val launcher = registry.register("picker", activity, contract) { _, _ -> error("Unexpected fallback") }
    val waiting = async(start = CoroutineStart.UNDISPATCHED) { launcher.launch("photo") }
    try {
      ShadowSystemClock.advanceBy(Duration.ofMillis(EXPIRATION_TIME))
      val code = activity.requestCode
      assertNull(ActivityResultStore(activity).load(code, ActivityResultOrigin(activity)))
      ActivityResultsManager.captureActivityResult(activity, code, Activity.RESULT_OK, null)
      assertEquals("photo:-1", withTimeout(1000) { waiting.await() })
    } finally {
      waiting.cancel()
    }
  }

  @Test
  fun `one manager preserves registrations and live launches when switching from A to B and back`() {
    val hostA = activity
    val hostB = buildActivity().get().apply { hostTaskId = 2 }
    val manager = newManager()
    val results = mutableListOf<String>()
    manager.onHostResume(hostA)
    val launcherA = runBlocking { manager.registerForActivityResult("picker", contract) { _, _ -> error("Unexpected fallback A") } }
    launcherA.launch("first") { results.add(it) }

    provider.currentActivity = hostB
    manager.onHostResume(hostB)
    val launcherB = runBlocking { manager.registerForActivityResult("picker", contract) { _, _ -> error("Unexpected fallback B") } }
    launcherB.launch("second") { results.add(it) }

    provider.currentActivity = hostA
    manager.onHostResume(hostA)
    manager.onActivityResult(hostA, hostA.requestCode, Activity.RESULT_OK, null)
    assertEquals(listOf("first:-1"), results)
    manager.onActivityResult(hostB, hostB.requestCode, Activity.RESULT_OK, null)
    assertEquals(listOf("first:-1", "second:-1"), results)
  }

  @Test
  fun `a surviving suspending launch completes after recreation and another pick starts`() = runBlocking {
    val original = startedActivity()
    val manager = newManager()
    provider.currentActivity = original.get()
    manager.onHostResume(original.get())
    val launcher = manager.registerForActivityResult("picker", contract) { _, _ -> error("Unexpected fallback") }
    val waiting = async(start = CoroutineStart.UNDISPATCHED) { launcher.launch("photo") }
    try {
      val firstCode = original.get().requestCode
      original.stop().destroy()
      val replacement = startedActivity().get()
      provider.currentActivity = replacement
      manager.onHostResume(replacement)
      val nextLauncher = manager.registerForActivityResult("picker", contract) { _, _ -> error("Unexpected fallback") }
      manager.onActivityResult(replacement, firstCode, Activity.RESULT_OK, null)
      assertEquals("photo:-1", withTimeout(1000) { waiting.await() })

      val next = async(start = CoroutineStart.UNDISPATCHED) { nextLauncher.launch("next") }
      try {
        assertNotEquals(0, replacement.requestCode)
        assertNotEquals(firstCode, replacement.requestCode)
        manager.onActivityResult(replacement, replacement.requestCode, Activity.RESULT_OK, null)
        assertEquals("next:-1", withTimeout(1000) { next.await() })
      } finally {
        next.cancel()
      }
    } finally {
      waiting.cancel()
    }
  }

  @Test
  fun `the public callback remains Activity bound`() {
    val original = startedActivity()
    val registry = newRegistry(original.get())
    provider.currentActivity = original.get()
    val launcher = registry.register("picker", original.get(), contract) { _, _ -> error("Unexpected original fallback") }
    launcher.launch("photo") { error("Destroyed Activity callback") }
    val code = original.get().requestCode
    original.stop().destroy()

    val replacement = startedActivity().get()
    provider.currentActivity = replacement
    val results = mutableListOf<String>()
    registry.register("picker", replacement, contract) { _, result -> results.add(result) }
    assertTrue(registry.dispatchResult(replacement, code, Activity.RESULT_OK, null))
    assertEquals(listOf("photo:-1"), results)
  }

  @Test
  fun `destroying a supplied lifecycle owner releases its callback while the Activity stays started`() {
    val host = startedActivity().get()
    provider.currentActivity = host
    val registry = newRegistry(host)
    val results = mutableListOf<String>()
    val viewOwner = startedOwner()
    val launcher = registry.register("picker", viewOwner, contract) { _, result -> results.add("fallback:$result") }
    launcher.launch("photo") { results.add("callback:$it") }
    viewOwner.lifecycle.currentState = Lifecycle.State.DESTROYED

    assertTrue(host.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED))
    registry.register("picker", host, contract) { _, result -> results.add("fallback:$result") }
    assertTrue(registry.dispatchResult(host, host.requestCode, Activity.RESULT_OK, null))
    assertEquals(listOf("fallback:photo:-1"), results)
  }

  @Test
  fun `a cross-host launch keeps its view callback and waits for an independent fallback after view destruction`() {
    val original = startedActivity().get()
    val foreground = startedActivity().get()
    provider.currentActivity = original
    val registry = newRegistry(original)
    val viewOwner = startedOwner()
    val results = mutableListOf<String>()
    val launcher = registry.register("picker", viewOwner, contract) { _, result -> results.add("old-view:$result") }

    provider.currentActivity = foreground
    launcher.launch("live") { results.add("callback:$it") }
    assertTrue(registry.dispatchResult(foreground, foreground.requestCode, Activity.RESULT_OK, null))
    assertEquals(listOf("callback:live:-1"), results)

    launcher.launch("photo") { results.add("callback:$it") }
    val code = foreground.requestCode
    assertNotEquals(0, code)
    viewOwner.lifecycle.currentState = Lifecycle.State.DESTROYED

    assertTrue(foreground.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED))
    assertTrue(registry.dispatchResult(foreground, code, Activity.RESULT_OK, null))
    val preservedForReplacement = ActivityResultStore(foreground).contains(code)
    registry.register("picker", foreground, contract) { _, result -> results.add("replacement:$result") }
    assertEquals(listOf("callback:live:-1", "replacement:photo:-1"), results)
    assertTrue(preservedForReplacement)
    assertFalse(registry.dispatchResult(foreground, code, Activity.RESULT_OK, null))
  }

  @Test
  fun `a replacement registry receives the orphan when raw capture arrives first`() {
    assertReplacementReceivesOrphan(captureFirst = true)
  }

  @Test
  fun `a replacement registry receives the orphan when React forwarding arrives first`() {
    assertReplacementReceivesOrphan(captureFirst = false)
  }

  private fun assertReplacementReceivesOrphan(captureFirst: Boolean) {
    val original = startedActivity()
    provider.currentActivity = original.get()
    val originalRegistry = newRegistry(original.get())
    originalRegistry.register("picker", original.get(), contract) { _, _ -> error("Unexpected original fallback") }
      .launch("photo") { error("Destroyed Activity callback") }
    val code = original.get().requestCode
    original.stop().destroy()

    val replacement = startedActivity().get()
    provider.currentActivity = replacement
    val results = mutableListOf<String>()
    val replacementRegistry = newRegistry(replacement)
    replacementRegistry.register("picker", replacement, contract) { _, result -> results.add(result) }
    if (captureFirst) {
      ActivityResultsManager.captureActivityResult(replacement, code, Activity.RESULT_OK, null)
      replacementRegistry.dispatchResult(replacement, code, Activity.RESULT_CANCELED, null)
    } else {
      replacementRegistry.dispatchResult(replacement, code, Activity.RESULT_OK, null)
      ActivityResultsManager.captureActivityResult(replacement, code, Activity.RESULT_CANCELED, null)
    }
    assertEquals(listOf("photo:-1"), results)
    originalRegistry.destroy()
    assertEquals(listOf("photo:-1"), results)
  }

  @Test
  fun `tearing down an old registry retries a buffered orphan when the receiver becomes unambiguous`() {
    val original = startedActivity()
    provider.currentActivity = original.get()
    val originalRegistry = newRegistry(original.get())
    originalRegistry.register("picker", original.get(), contract) { _, _ -> error("Unexpected original fallback") }
      .launch("photo") { error("Destroyed Activity callback") }
    val code = original.get().requestCode
    original.stop().destroy()

    val replacement = startedActivity().get()
    provider.currentActivity = replacement
    originalRegistry.restoreInstanceState(replacement)
    val results = mutableListOf<String>()
    newRegistry(replacement).register("picker", replacement, contract) { _, result -> results.add(result) }
    ActivityResultsManager.captureActivityResult(replacement, code, Activity.RESULT_OK, null)
    assertTrue(results.isEmpty())

    originalRegistry.destroy()
    assertEquals(listOf("photo:-1"), results)
  }

  @Test
  fun `same component Activity instances in the same task receive only their own request`() {
    val other = buildActivity().get()
    val registry = newRegistry()
    val results = mutableListOf<String>()
    registry.register("picker", activity, contract) { _, _ -> error("Unexpected fallback") }.launch("a") { results.add(it) }
    val first = activity.requestCode
    provider.currentActivity = other
    registry.register("picker", other, contract) { _, _ -> error("Unexpected fallback") }.launch("b") { results.add(it) }
    val second = other.requestCode

    assertFalse(registry.dispatchResult(other, first, Activity.RESULT_OK, null))
    assertFalse(registry.dispatchResult(activity, second, Activity.RESULT_OK, null))
    assertTrue(registry.dispatchResult(activity, first, Activity.RESULT_OK, null))
    assertTrue(registry.dispatchResult(other, second, Activity.RESULT_OK, null))
    assertEquals(listOf("a:-1", "b:-1"), results)
  }

  @Test
  fun `coroutine cancellation racing a result skips parsing and removes the launch`() = runBlocking {
    val registry = newRegistry()
    var parsed = false
    val observing = object : AppContextActivityResultContract<String, String> by contract {
      override fun parseResult(input: String, resultCode: Int, intent: Intent?): String {
        parsed = true
        return contract.parseResult(input, resultCode, intent)
      }
    }
    val launcher = registry.register("picker", activity, observing) { _, _ -> error("Unexpected fallback") }
    val waiting = async(start = CoroutineStart.UNDISPATCHED) { launcher.launch("photo") }
    val code = activity.requestCode
    Thread { waiting.cancel() }.apply {
      start()
      join()
    }
    registry.dispatchResult(code, Activity.RESULT_OK, null)
    assertFalse(parsed)
    assertFalse(ActivityResultStore(activity).contains(code))
    shadowOf(Looper.getMainLooper()).idle()
    assertFalse(registry.dispatchResult(code, Activity.RESULT_OK, null))
  }

  @Test
  fun `worker cancellation before AppContext teardown cannot become a recovered result`() = runBlocking {
    val host = startedActivity().get()
    provider.currentActivity = host
    val manager = newManager()
    manager.onHostResume(host)
    val launcher = manager.registerForActivityResult("picker", contract) { _, _ -> error("Unexpected original fallback") }
    val waiting = async(start = CoroutineStart.UNDISPATCHED) { launcher.launch("photo") }
    val code = host.requestCode
    Thread { waiting.cancel() }.apply {
      start()
      join()
    }
    manager.onDestroy()
    shadowOf(Looper.getMainLooper()).idle()
    val persistedAfterTeardown = ActivityResultStore(host).contains(code)

    val results = mutableListOf<String>()
    val replacement = newManager()
    replacement.onHostResume(host)
    replacement.registerForActivityResult("picker", contract) { _, output -> results.add(output) }
    replacement.onActivityResult(host, code, Activity.RESULT_OK, null)
    assertEquals(emptyList<String>(), results)
    assertFalse(persistedAfterTeardown)
  }

  @Test
  fun `a parse failure settles an active suspending caller with its error`() = runBlocking {
    val registry = newRegistry()
    val parser = object : AppContextActivityResultContract<String, String> by contract {
      override fun parseResult(input: String, resultCode: Int, intent: Intent?): String =
        throw IllegalStateException("Bad result")
    }
    val launcher = registry.register("picker", activity, parser) { _, _ -> error("Unexpected fallback") }
    val waiting = async(start = CoroutineStart.UNDISPATCHED) { runCatching { launcher.launch("photo") } }
    try {
      assertTrue(registry.dispatchResult(activity.requestCode, Activity.RESULT_OK, null))
      assertEquals("Bad result", withTimeout(1000) { waiting.await() }.exceptionOrNull()?.message)
    } finally {
      waiting.cancel()
    }
  }

  @Test
  fun `destroying the AppContext owner cancels its waiter and releases the result to a replacement`() = runBlocking {
    val host = startedActivity().get()
    provider.currentActivity = host
    val manager = newManager()
    manager.onHostResume(host)
    val launcher = manager.registerForActivityResult("picker", contract) { _, _ -> error("Unexpected fallback") }
    val waiting = async(start = CoroutineStart.UNDISPATCHED) { launcher.launch("photo") }
    try {
      manager.onDestroy()
      withTimeout(1000) { waiting.join() }
      assertTrue(waiting.isCancelled)
      val results = mutableListOf<String>()
      val replacement = newManager()
      replacement.onHostResume(host)
      replacement.registerForActivityResult("picker", contract) { _, output -> results.add(output) }
      replacement.onActivityResult(host, host.requestCode, Activity.RESULT_OK, null)
      assertEquals(listOf("photo:-1"), results)
    } finally {
      waiting.cancel()
    }
  }

  @Test
  fun `the no Activity overload delivers a uniquely identified request`() {
    val manager = newManager()
    manager.onHostResume(activity)
    val launcher = runBlocking { manager.registerForActivityResult(contract) }
    val results = mutableListOf<String>()
    launcher.launch("photo") { results.add(it) }
    provider.currentActivity = null
    manager.onActivityResult(activity.requestCode, Activity.RESULT_OK, null)
    assertEquals(listOf("photo:-1"), results)
  }

  @Test
  fun `the no Activity overload finds the originating Activity when another is foreground`() = runBlocking {
    val original = startedActivity().get()
    val foreground = startedActivity().get()
    provider.currentActivity = original
    val manager = newManager()
    manager.onHostResume(original)
    val results = mutableListOf<String>()
    manager.registerForActivityResult("picker", contract) { _, _ -> error("Unexpected fallback") }
      .launch("photo") { results.add(it) }
    provider.currentActivity = foreground
    manager.onHostResume(foreground)

    manager.onActivityResult(original.requestCode, Activity.RESULT_OK, null)
    assertEquals(listOf("photo:-1"), results)
  }

  @Test
  fun `the no Activity overload cannot choose a foreground Activity among ambiguous replacements`() = runBlocking {
    val original = startedActivity()
    provider.currentActivity = original.get()
    val manager = newManager()
    manager.onHostResume(original.get())
    val launcher = manager.registerForActivityResult("picker", contract) { _, _ -> error("Unexpected fallback") }
    val waiting = async(start = CoroutineStart.UNDISPATCHED) { launcher.launch("photo") }
    try {
      val code = original.get().requestCode
      original.stop().destroy()
      val first = startedActivity().get()
      val second = startedActivity().get()
      provider.currentActivity = first
      manager.onHostResume(first)
      manager.onHostResume(second)

      manager.onActivityResult(code, Activity.RESULT_CANCELED, null)
      assertTrue(ActivityResultStore(first).contains(code))
      manager.onActivityResult(second, code, Activity.RESULT_OK, null)
      assertEquals("photo:-1", withTimeout(1000) { waiting.await() })
    } finally {
      waiting.cancel()
    }
  }

  @Test
  fun `the no Activity overload leaves an ambiguous replacement unclaimed`() = runBlocking {
    val original = startedActivity()
    val manager = newManager()
    provider.currentActivity = original.get()
    manager.onHostResume(original.get())
    val launcher = manager.registerForActivityResult("picker", contract) { _, _ -> error("Unexpected fallback") }
    val waiting = async(start = CoroutineStart.UNDISPATCHED) { launcher.launch("photo") }
    try {
      val code = original.get().requestCode
      original.stop().destroy()
      val first = startedActivity().get()
      val second = startedActivity().get()
      manager.onHostResume(first)
      manager.onHostResume(second)
      provider.currentActivity = null
      manager.onActivityResult(code, Activity.RESULT_CANCELED, null)
      assertTrue(ActivityResultStore(first).contains(code))

      manager.onActivityResult(first, code, Activity.RESULT_OK, null)
      assertEquals("photo:-1", withTimeout(1000) { waiting.await() })
    } finally {
      waiting.cancel()
    }
  }

  @Test
  fun `the public persistence API retains its JVM methods and stores caller data`() {
    val persistorClass = DataPersistor::class.java
    val persistor = persistorClass.getConstructor(Context::class.java).newInstance(activity)
    val addBundle = persistorClass.getMethod("addBundle", String::class.java, Bundle::class.java)
    val retrieveBundle = persistorClass.getMethod("retrieveBundle", String::class.java)
    val persist = persistorClass.getMethod("persist")
    val onHostDestroy = ActivityResultsManager::class.java.getMethod("onHostDestroy", AppCompatActivity::class.java)
    val persistRegistry = AppContextActivityResultRegistry::class.java.getMethod("persistInstanceState", Context::class.java)
    val data = Bundle().apply { putString("marker", "saved") }

    addBundle.invoke(persistor, "state", data)
    persist.invoke(persistor)
    onHostDestroy.invoke(ActivityResultsManager(provider), activity)
    persistRegistry.invoke(newRegistry(), activity)
    val restored = persistorClass.getConstructor(Context::class.java).newInstance(activity)
    val state = retrieveBundle.invoke(restored, "state") as Bundle
    assertEquals("saved", state.getString("marker"))
  }

  @Test
  fun `a mismatched restored contract cannot parse the result`() {
    val code = saveColdLaunch()
    val replacement = object : AppContextActivityResultContract<ReplacementInput, String> {
      override fun createIntent(context: Context, input: ReplacementInput) = Intent("test.replacement.result")
      override fun parseResult(input: ReplacementInput, resultCode: Int, intent: Intent?): String = input.value
    }
    val registry = newRegistry()
    registry.register("picker", startedOwner(), replacement) { _, _ -> error("Unexpected callback") }
    assertTrue(registry.dispatchResult(activity, code, Activity.RESULT_OK, null))
    assertFalse(registry.dispatchResult(activity, code, Activity.RESULT_OK, null))
  }

  @Test
  fun `a cold Android cancellation consumes only its own descriptor`() {
    val cancelled = saveColdLaunch()
    val other = saveColdLaunch()
    val registry = newRegistry()
    val results = mutableListOf<String>()
    registry.register("picker", startedOwner(), contract) { _, result -> results.add(result) }
    assertTrue(registry.dispatchResult(activity, cancelled, Activity.RESULT_CANCELED, null))
    assertFalse(registry.dispatchResult(activity, cancelled, Activity.RESULT_CANCELED, null))
    assertTrue(ActivityResultStore(activity).contains(other))
    assertTrue(registry.dispatchResult(activity, other, Activity.RESULT_OK, null))
    assertEquals(listOf("photo:0", "photo:-1"), results)
  }

  @Test
  fun `saves the descriptor before starting and rolls back a failed start`() {
    val registry = newRegistry()
    val launcher = registry.register("picker", activity, contract) { _, _ -> }
    val store = ActivityResultStore(activity)
    activity.onLaunch = {
      assertEquals("failed", store.load(activity.requestCode, ActivityResultOrigin(activity))?.input)
      throw ActivityNotFoundException()
    }
    assertThrows(ActivityNotFoundException::class.java) {
      launcher.launch("failed") { }
    }
    assertFalse(store.contains(activity.requestCode))
    assertFalse(registry.dispatchResult(activity.requestCode, Activity.RESULT_OK, null))
  }

  @Test
  fun `does not restore an expired launch`() {
    val registry = newRegistry()
    val code = saveColdLaunch(expiresAt = 1)
    assertFalse(registry.dispatchResult(activity, code, Activity.RESULT_OK, null))
    assertFalse(ActivityResultStore(activity).contains(code))
  }

  private fun saveColdLaunch(
    contractClassName: String = contract.javaClass.name,
    expiresAt: Long = System.currentTimeMillis() + EXPIRATION_TIME,
    host: Activity = activity
  ): Int = coldCode++.also {
    ActivityResultStore(host).save(
      it,
      ActivityResultLaunch(ActivityResultOrigin(host), "picker", contractClassName, "photo", expiresAt)
    )
  }

  private fun newRegistry(host: Activity = activity) = AppContextActivityResultRegistry(provider).also {
    registries.add(it)
    it.restoreInstanceState(host)
  }

  private fun newManager() = ActivityResultsManager(provider).also { managers.add(it) }

  private fun buildActivity() = Robolectric.buildActivity(TestActivity::class.java).apply {
    get().setTheme(androidx.appcompat.R.style.Theme_AppCompat)
    activityControllers.add(this)
  }

  private fun startedActivity() = buildActivity().create().start()

  private fun startedOwner() = object : LifecycleOwner {
    override val lifecycle = LifecycleRegistry(this).apply { currentState = Lifecycle.State.STARTED }
  }

  private data class ReplacementInput(val value: String) : Serializable

  class TestActivity : AppCompatActivity() {
    var hostTaskId = 1
    var requestCode = 0
    var onLaunch: () -> Unit = {}

    override fun getTaskId() = hostTaskId

    @Suppress("OVERRIDE_DEPRECATION")
    override fun startActivityForResult(intent: Intent, requestCode: Int, options: Bundle?) {
      this.requestCode = requestCode
      onLaunch()
    }
  }
}
