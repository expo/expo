package expo.modules.kotlin.activityresult

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import expo.modules.kotlin.providers.CurrentActivityProvider
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSystemClock
import java.io.Serializable
import java.time.Duration

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class AppContextActivityResultRegistryTest {
  private val activity = Robolectric.buildActivity(TestActivity::class.java).get()
  private val lifecycleOwner = object : LifecycleOwner {
    override val lifecycle = LifecycleRegistry(this)
  }
  private val provider = object : CurrentActivityProvider {
    override var currentActivity: Activity? = activity
  }
  private val contract = object : AppContextActivityResultContract<String, String> {
    override fun createIntent(context: Context, input: String) = Intent("test.activity.result")

    override fun parseResult(input: String, resultCode: Int, intent: Intent?): String = "$input:$resultCode"
  }

  @After
  fun tearDown() {
    EarlyActivityResults.takeAll(activity)
  }

  @Test
  fun `replays a raw result that arrived before the manager existed`() {
    val intentContract = object : AppContextActivityResultContract<String, String> by contract {
      override fun parseResult(input: String, resultCode: Int, intent: Intent?): String =
        "$input:$resultCode:${intent?.getStringExtra("marker")}"
    }
    val launcher = newRegistry().register("picker", activity, intentContract) { _, _ -> error("Unexpected fallback") }
    launcher.launch("photo") { error("Original callback should be gone") }
    val requestCode = activity.requestCode

    val data = Intent().putExtra("marker", "raw")
    ActivityResultsManager.captureActivityResult(activity, requestCode, Activity.RESULT_OK, data)
    val manager = ActivityResultsManager(provider)
    manager.onHostResume(activity)

    val results = mutableListOf<String>()
    newRegistry().register("picker", lifecycleOwner, intentContract) { _, result -> results.add(result) }
    lifecycleOwner.lifecycle.currentState = Lifecycle.State.STARTED
    assertEquals(listOf("photo:-1:raw"), results)
    assertFalse(newRegistry().dispatchResult(requestCode, Activity.RESULT_OK, null))
  }

  @Test
  fun `restores a result received before registration and delivers it once`() {
    val launcher = newRegistry().register("picker", activity, contract) { _, _ -> error("Unexpected fallback") }
    launcher.launch("first") { error("Original callback should be gone") }
    val firstRequestCode = activity.requestCode

    val earlyRegistry = newRegistry()
    assertTrue(earlyRegistry.dispatchResult(firstRequestCode, Activity.RESULT_OK, null))

    val registry = newRegistry()
    val results = mutableListOf<String>()
    val secondLauncher = registry.register("picker", lifecycleOwner, contract) { _, result -> results.add(result) }
    lifecycleOwner.lifecycle.currentState = Lifecycle.State.STARTED
    assertEquals(listOf("first:-1"), results)

    secondLauncher.launch("second") { results.add(it) }
    val secondRequestCode = activity.requestCode
    assertNotEquals(firstRequestCode, secondRequestCode)
    assertFalse(registry.dispatchResult(firstRequestCode, Activity.RESULT_OK, null))
    assertTrue(registry.dispatchResult(secondRequestCode, Activity.RESULT_OK, null))
    assertEquals(listOf("first:-1", "second:-1"), results)
  }

  @Test
  fun `only the originating host can deliver a saved result`() {
    newRegistry().register("picker", activity, contract) { _, _ -> error("Unexpected fallback") }
      .launch("photo") { error("Original callback should be gone") }
    val requestCode = activity.requestCode
    assertTrue(newRegistry().dispatchResult(requestCode, Activity.RESULT_OK, null))

    val otherActivity = Robolectric.buildActivity(TestActivity::class.java).get().apply { hostTaskId = 2 }
    val otherResults = mutableListOf<String>()
    newRegistry(otherActivity).register("picker", startedOwner(), contract) { _, result -> otherResults.add(result) }
    assertEquals(emptyList<String>(), otherResults)

    val ownResults = mutableListOf<String>()
    val recreated = Robolectric.buildActivity(TestActivity::class.java).get()
    newRegistry(recreated).register("picker", startedOwner(), contract) { _, result -> ownResults.add(result) }
    assertEquals(listOf("photo:-1"), ownResults)
    assertFalse(newRegistry(recreated).dispatchResult(requestCode, Activity.RESULT_OK, null))
  }

  @Test
  fun `two registries that restored a queued result can deliver it only once`() {
    newRegistry().register("picker", activity, contract) { _, _ -> error("Unexpected fallback") }
      .launch("photo") { error("Original callback should be gone") }
    assertTrue(newRegistry().dispatchResult(activity.requestCode, Activity.RESULT_OK, null))

    val first = newRegistry()
    val second = newRegistry()
    val results = mutableListOf<String>()
    first.register("picker", startedOwner(), contract) { _, result -> results.add(result) }
    second.register("picker", startedOwner(), contract) { _, result -> results.add(result) }
    assertEquals(listOf("photo:-1"), results)
  }

  @Test
  fun `mixed live and restored registries deliver only once in either order`() {
    for (restoreFirst in listOf(true, false)) {
      val results = mutableListOf<String>()
      val original = newRegistry()
      original.register("picker", activity, contract) { _, _ -> error("Unexpected fallback") }
        .launch("photo") { results.add("live:$it") }
      val requestCode = activity.requestCode
      val restored = newRegistry()
      restored.register("picker", startedOwner(), contract) { _, result -> results.add("restored:$result") }

      val (first, second) = if (restoreFirst) {
        restored to original
      } else {
        original to restored
      }
      assertTrue(first.dispatchResult(requestCode, Activity.RESULT_OK, null))
      second.dispatchResult(requestCode, Activity.RESULT_OK, null)
      val expected = if (restoreFirst) {
        "restored:photo:-1"
      } else {
        "live:photo:-1"
      }
      assertEquals(listOf(expected), results)
    }
  }

  @Test
  @Config(instrumentedPackages = ["expo.modules.kotlin.activityresult"])
  fun `expiry cleanup preserves a long running live launch but does not recover it`() {
    val original = newRegistry()
    val results = mutableListOf<String>()
    original.register("picker", activity, contract) { _, _ -> error("Unexpected fallback") }
      .launch("photo") { results.add(it) }
    val requestCode = activity.requestCode
    ShadowSystemClock.advanceBy(Duration.ofMillis(EXPIRATION_TIME))

    val restored = newRegistry()
    assertFalse(restored.dispatchResult(requestCode, Activity.RESULT_OK, null))
    assertTrue(original.dispatchResult(requestCode, Activity.RESULT_OK, null))
    assertEquals(listOf("photo:-1"), results)
  }

  @Test
  fun `one manager preserves registrations and live launches when switching from A to B and back`() {
    val hostA = activity
    val hostB = Robolectric.buildActivity(TestActivity::class.java).get().apply { hostTaskId = 2 }
    val manager = ActivityResultsManager(provider)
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
  fun `a pending launch uses the fallback after its Activity is destroyed`() {
    val original = Robolectric.buildActivity(TestActivity::class.java).apply {
      get().setTheme(androidx.appcompat.R.style.Theme_AppCompat)
      create().start()
    }
    provider.currentActivity = original.get()
    val registry = newRegistry(original.get())
    val results = mutableListOf<String>()
    registry.register("picker", original.get(), contract) { _, result -> results.add("previous fallback:$result") }
      .launch("photo") { results.add("previous callback:$it") }
    val requestCode = original.get().requestCode
    original.stop().destroy()

    val recreated = Robolectric.buildActivity(TestActivity::class.java).apply {
      get().setTheme(androidx.appcompat.R.style.Theme_AppCompat)
      create().start()
    }.get()
    provider.currentActivity = recreated
    registry.register("picker", recreated, contract) { _, result -> results.add("fallback:$result") }
    assertTrue(registry.dispatchResult(requestCode, Activity.RESULT_OK, null))
    assertFalse(registry.dispatchResult(requestCode, Activity.RESULT_OK, null))
    assertEquals(listOf("fallback:photo:-1"), results)
  }

  @Test
  fun `the existing result overload dispatches when the provider has no current Activity`() {
    val manager = ActivityResultsManager(provider)
    manager.onHostResume(activity)
    val launcher = runBlocking { manager.registerForActivityResult(contract) }
    val results = mutableListOf<String>()
    launcher.launch("photo") { results.add(it) }
    provider.currentActivity = null

    manager.onActivityResult(activity.requestCode, Activity.RESULT_OK, null)
    assertEquals(listOf("photo:-1"), results)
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
  fun `discards a restored launch when its key now identifies a different contract`() {
    val original = newRegistry()
    val launcher = original.register("picker#0", activity, contract) { _, _ -> error("Unexpected fallback") }
    launcher.launch("photo") { error("Original callback should be gone") }
    val requestCode = activity.requestCode
    original.unregister("picker#0")

    val replacement = object : AppContextActivityResultContract<ReplacementInput, String> {
      override fun createIntent(context: Context, input: ReplacementInput) = Intent("test.replacement.result")

      override fun parseResult(input: ReplacementInput, resultCode: Int, intent: Intent?): String = input.value
    }
    val registry = newRegistry()
    registry.register("picker#0", lifecycleOwner, replacement) { _, _ -> error("Unexpected replacement callback") }
    lifecycleOwner.lifecycle.currentState = Lifecycle.State.STARTED

    registry.dispatchResult(requestCode, Activity.RESULT_OK, null)
    assertFalse(newRegistry().dispatchResult(requestCode, Activity.RESULT_OK, null))
  }

  @Test
  fun `removes a cancelled launch without affecting another launch`() {
    val launcher = newRegistry().register("picker", activity, contract) { _, _ -> }
    launcher.launch("cancelled") { }
    val cancelledRequestCode = activity.requestCode
    launcher.launch("other") { }
    val otherRequestCode = activity.requestCode

    val registry = newRegistry()
    val results = mutableListOf<String>()
    registry.register("picker", lifecycleOwner, contract) { _, result -> results.add(result) }
    lifecycleOwner.lifecycle.currentState = Lifecycle.State.STARTED
    assertTrue(registry.dispatchResult(cancelledRequestCode, Activity.RESULT_CANCELED, null))
    assertEquals(listOf("cancelled:0"), results)

    val restarted = newRegistry()
    assertFalse(restarted.dispatchResult(cancelledRequestCode, Activity.RESULT_CANCELED, null))
    assertTrue(restarted.dispatchResult(otherRequestCode, Activity.RESULT_OK, null))
  }

  @Test
  fun `saves before starting the Activity and rolls back a failed start`() {
    val launcher = newRegistry().register("picker", activity, contract) { _, _ -> }
    activity.onLaunch = {
      assertTrue(newRegistry().dispatchResult(activity.requestCode, Activity.RESULT_OK, null))
      throw ActivityNotFoundException()
    }
    assertThrows(ActivityNotFoundException::class.java) {
      launcher.launch("failed") {}
    }
    assertFalse(newRegistry().dispatchResult(activity.requestCode, Activity.RESULT_OK, null))
  }

  @Test
  @Config(instrumentedPackages = ["expo.modules.kotlin.activityresult"])
  fun `does not restore an expired launch`() {
    val launcher = newRegistry().register("picker", activity, contract) { _, _ -> }
    launcher.launch("expired") { }
    val requestCode = activity.requestCode
    assertTrue(newRegistry().dispatchResult(requestCode, Activity.RESULT_OK, null))
    ShadowSystemClock.advanceBy(Duration.ofMillis(EXPIRATION_TIME))
    assertFalse(newRegistry().dispatchResult(requestCode, Activity.RESULT_OK, null))
  }

  private fun newRegistry(host: Activity = activity) = AppContextActivityResultRegistry(provider).apply {
    restoreInstanceState(host)
  }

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
