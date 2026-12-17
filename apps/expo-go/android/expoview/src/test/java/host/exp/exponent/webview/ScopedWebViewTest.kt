package host.exp.exponent.webview

import android.net.Uri
import android.view.View
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BridgeReactContext
import com.facebook.react.bridge.JavaOnlyMap
import com.facebook.react.bridge.JavaScriptModule
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.events.EventDispatcher
import com.reactnativecommunity.webview.RNCWebView
import com.reactnativecommunity.webview.RNCWebViewWrapper
import com.reactnativecommunity.webview.events.TopLoadingErrorEvent
import host.exp.exponent.TestApplication
import host.exp.exponent.kernel.ExperienceKey
import host.exp.exponent.utils.ScopedContext
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkStatic
import io.mockk.unmockkAll
import io.mockk.verify
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import versioned.host.exp.exponent.modules.api.webview.ScopedRNCWebViewClient
import versioned.host.exp.exponent.modules.api.webview.ScopedRNCWebViewManager
import versioned.host.exp.exponent.modules.api.webview.ScopedRNCWebViewModule
import versioned.host.exp.exponent.modules.api.webview.ScopedWebViewFileAccessPolicy
import java.io.File
import java.lang.reflect.Proxy
import java.nio.file.Files
import java.util.UUID

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class ScopedWebViewTest {
  @Before
  fun setUp() {
    mockkStatic(UIManagerHelper::class)
    every { UIManagerHelper.getSurfaceId(any<View>()) } returns 1
  }

  @After
  fun tearDown() {
    unmockkAll()
  }

  private data class MockedWebViewSetup(
    val wrapper: RNCWebViewWrapper,
    val webView: RNCWebView,
    val eventDispatcher: EventDispatcher,
    val rctLogCalls: MutableList<Pair<String, List<Any?>>>
  )

  private fun createMockedWebViewSetup(
    hasBoundProfile: Boolean = false
  ): MockedWebViewSetup {
    val rctLogCalls = mutableListOf<Pair<String, List<Any?>>>()
    val rctLogClass = Class.forName("com.facebook.react.util.RCTLog")
    val rctLogProxy = Proxy.newProxyInstance(rctLogClass.classLoader, arrayOf(rctLogClass)) { _, method, args ->
      rctLogCalls += method.name to (args?.toList() ?: emptyList())
      null
    }
    val reactContext = mockk<ThemedReactContext>(relaxed = true) {
      every { hasActiveReactInstance() } returns true
      every { getJSModule(any<Class<JavaScriptModule>>()) } answers {
        if (firstArg<Class<*>>() == rctLogClass) {
          rctLogProxy as JavaScriptModule
        } else {
          mockk(relaxed = true)
        }
      }
    }
    val eventDispatcher = mockk<EventDispatcher>(relaxed = true)
    every { UIManagerHelper.getEventDispatcherForReactTag(reactContext, any()) } returns eventDispatcher

    val settings = mockk<WebSettings>(relaxed = true)
    val cookieManager = mockk<CookieManager>(relaxed = true)
    val wrapper = mockk<RNCWebViewWrapper>(relaxed = true) {
      every { getTag() } returns null
      every { getTag(any()) } returns null
    }
    var profile: String? = null
    var incognito = false
    var initialPropsApplied = false

    val webView = mockk<RNCWebView>(relaxed = true) {
      every { parent } returns wrapper
      every { this@mockk.settings } returns settings
      every { this@mockk.cookieManager } returns cookieManager
      every { themedReactContext } returns reactContext
      every { hasBoundProfile() } returns hasBoundProfile
      every { this@mockk.profile } answers { profile }
      every { this@mockk.profile = any() } answers { profile = firstArg() }
      every { isIncognito } answers { incognito }
      every { isIncognito = any() } answers { incognito = firstArg() }
      every { isInitialPropsApplied } answers { initialPropsApplied }
      every { isInitialPropsApplied = any() } answers { initialPropsApplied = firstArg() }
    }
    val filterClass = Class.forName("com.reactnativecommunity.webview.RNCWebView\$ProgressChangedFilter")
    val filterConstructor = filterClass.getDeclaredConstructor().apply { isAccessible = true }
    setProtectedField(webView, "progressChangedFilter", filterConstructor.newInstance())
    every { wrapper.webView } returns webView
    every { wrapper.id } returns 42
    return MockedWebViewSetup(wrapper, webView, eventDispatcher, rctLogCalls)
  }

  private fun setProtectedField(target: Any, name: String, value: Any?) {
    val field = RNCWebView::class.java.getDeclaredField(name)
    field.isAccessible = true
    field.set(target, value)
  }

  private fun getPendingSource(webView: RNCWebView): ReadableMap? {
    val field = RNCWebView::class.java.getDeclaredField("pendingSource")
    field.isAccessible = true
    return field.get(webView) as? ReadableMap
  }

  @Test
  fun `profileNameFor namespaces default, custom, and incognito profiles per project`() {
    val defaultA = ScopedRNCWebViewManager.profileNameFor("@expo/app-a", null, false)
    val defaultA2 = ScopedRNCWebViewManager.profileNameFor("@expo/app-a", "", false)
    val defaultB = ScopedRNCWebViewManager.profileNameFor("@expo/app-b", null, false)

    assertEquals(defaultA, defaultA2)
    assertNotEquals("Default", defaultA)
    assertNotEquals(defaultA, defaultB)

    val customDefaultA = ScopedRNCWebViewManager.profileNameFor("@expo/app-a", "Default", false)
    val customDefaultB = ScopedRNCWebViewManager.profileNameFor("@expo/app-b", "Default", false)
    val customOtherA = ScopedRNCWebViewManager.profileNameFor("@expo/app-a", "other", false)
    assertNotEquals("Default", customDefaultA)
    assertNotEquals(defaultA, customDefaultA)
    assertNotEquals(customDefaultA, customDefaultB)
    assertNotEquals(customDefaultA, customOtherA)

    val incognitoA = ScopedRNCWebViewManager.profileNameFor("@expo/app-a", null, true)
    val incognitoWithProfileA = ScopedRNCWebViewManager.profileNameFor("@expo/app-a", "Default", true)
    val incognitoB = ScopedRNCWebViewManager.profileNameFor("@expo/app-b", null, true)
    assertEquals(incognitoA, incognitoWithProfileA)
    assertNotEquals(defaultA, incognitoA)
    assertNotEquals(customDefaultA, incognitoA)
    assertNotEquals(incognitoA, incognitoB)
  }

  @Test
  fun `fileAccessPolicy confines file URLs to the project scope`() {
    val context = RuntimeEnvironment.getApplication()
    val suffix = UUID.randomUUID().toString()
    val keyA = ExperienceKey("@test/webview-a-$suffix")
    val keyB = ExperienceKey("@test/webview-b-$suffix")
    val scopedA = ScopedContext(context, keyA)
    val scopedB = ScopedContext(context, keyB)
    val policyA = ScopedWebViewFileAccessPolicy(scopedA, keyA)

    val externalDirA = context.getExternalFilesDir(null)?.let {
      File(it, "ExperienceData/${keyA.getUrlEncodedScopeKey()}").apply { mkdirs() }
    }
    val externalDirB = context.getExternalFilesDir(null)?.let {
      File(it, "ExperienceData/${keyB.getUrlEncodedScopeKey()}").apply { mkdirs() }
    }

    assertTrue(policyA.isUrlAllowed(null))
    assertTrue(policyA.isUrlAllowed(""))
    assertTrue(policyA.isUrlAllowed("https://expo.dev"))
    assertTrue(policyA.isUrlAllowed("about:blank"))
    assertTrue(policyA.isUrlAllowed("data:text/html,hi"))
    assertTrue(policyA.isUrlAllowed("file:///android_asset/index.html"))
    assertTrue(policyA.isUrlAllowed("file:///android_res/raw/page.html"))

    val allowedFiles = listOfNotNull(
      File(scopedA.filesDir, "index.html"),
      File(scopedA.cacheDir, "cached.html"),
      File(scopedA.noBackupFilesDir, "nobackup.html"),
      externalDirA?.let { File(it, "photo.jpg") }
    )
    for (file in allowedFiles) {
      assertTrue("Expected allowed file URL: ${file.absolutePath}", policyA.isUrlAllowed(file.toURI().toString()))
    }

    assertFalse(policyA.isUrlAllowed("file:///android_asset/../etc/hosts"))
    assertFalse(policyA.isUrlAllowed("file:///"))
    assertFalse(policyA.isUrlAllowed("file:///etc/hosts"))
    assertFalse(policyA.isUrlAllowed("file://localhost/etc/hosts"))
    assertFalse(policyA.isUrlAllowed("file:"))

    val peerFile = File(scopedB.filesDir, "secret.html")
    val sharedPrefsFile = File(context.applicationInfo.dataDir, "shared_prefs/auth.xml")
    val dotDotEscape = "${scopedA.filesDir.absolutePath}/../../${keyB.getUrlEncodedScopeKey()}/secret.html"
    assertFalse(policyA.isUrlAllowed(peerFile.toURI().toString()))
    assertFalse(policyA.isUrlAllowed(sharedPrefsFile.toURI().toString()))
    assertFalse(policyA.isUrlAllowed("file://$dotDotEscape"))
    if (externalDirB != null) {
      assertFalse(policyA.isUrlAllowed(File(externalDirB, "secret.jpg").toURI().toString()))
    }

    val symlink = File(scopedA.filesDir, "peer-link-$suffix").toPath()
    Files.deleteIfExists(symlink)
    Files.createSymbolicLink(symlink, scopedB.filesDir.toPath())
    try {
      val escapedFile = File(symlink.toFile(), "secret.html")
      assertFalse(policyA.isUrlAllowed(symlink.toUri().toString()))
      assertFalse(policyA.isUrlAllowed(escapedFile.toURI().toString()))
    } finally {
      Files.deleteIfExists(symlink)
    }
  }

  @Test
  fun `fileAccessPolicy enforces exact-file update assets, whitespace, hosts, and Expo Go content providers`() {
    val context = RuntimeEnvironment.getApplication()
    val suffix = UUID.randomUUID().toString()
    val keyA = ExperienceKey("@test/assets-a-$suffix")
    val keyB = ExperienceKey("@test/assets-b-$suffix")
    val scopedA = ScopedContext(context, keyA)
    val scopedB = ScopedContext(context, keyB)

    val expoInternalDir = File(context.cacheDir, "expo-internal-$suffix").apply { mkdirs() }
    val assetA = File(expoInternalDir, "asset-a.html").apply { writeText("<a>ok</a>") }
    val assetB = File(expoInternalDir, "asset-b.html").apply { writeText("<b>secret</b>") }
    try {
      val allowedFiles = ScopedWebViewFileAccessPolicy.filesFromLocalAssetMap(
        mapOf(
          "a" to assetA.toURI().toString(),
          "res" to "android.resource://${context.packageName}/123",
          "blank" to "   "
        )
      )
      assertEquals(1, allowedFiles.size)

      val policy = ScopedWebViewFileAccessPolicy(scopedA, keyA, allowedFiles)
      assertTrue(policy.isUrlAllowed(assetA.toURI().toString()))
      assertFalse(policy.isUrlAllowed(assetB.toURI().toString()))
      assertFalse(policy.isUrlAllowed(expoInternalDir.toURI().toString()))

      val scopedIndex = File(scopedA.filesDir, "index.html")
      val peerSecret = File(scopedB.filesDir, "secret.html")
      assertTrue(policy.isUrlAllowed("file://localhost${scopedIndex.toURI().rawPath}"))
      assertFalse(policy.isUrlAllowed("file://evilhost${scopedIndex.toURI().rawPath}"))
      assertFalse(policy.isUrlAllowed(" file:///etc/hosts"))
      assertFalse(policy.isUrlAllowed(" ${peerSecret.toURI()} "))

      val pkg = context.packageName
      assertFalse(policy.isUrlAllowed("content://$pkg/item"))
      assertFalse(policy.isUrlAllowed("content://$pkg.provider/file.html"))
      assertFalse(policy.isUrlAllowed("content://$pkg.FileSystemFileProvider/file.html"))
      assertFalse(policy.isUrlAllowed("CONTENT://${pkg.uppercase()}.fileprovider/file.html"))
      assertTrue(policy.isUrlAllowed("content://com.thirdparty.docs/document/1"))
    } finally {
      expoInternalDir.deleteRecursively()
    }
  }

  @Test
  fun `scopedRNCWebViewClient blocks out-of-scope requests and emits loading errors`() {
    val context = RuntimeEnvironment.getApplication()
    val suffix = UUID.randomUUID().toString()
    val keyA = ExperienceKey("@test/client-a-$suffix")
    val keyB = ExperienceKey("@test/client-b-$suffix")
    val scopedA = ScopedContext(context, keyA)
    val scopedB = ScopedContext(context, keyB)
    val policy = ScopedWebViewFileAccessPolicy(scopedA, keyA)
    val client = ScopedRNCWebViewClient(policy)

    val (_, webView, eventDispatcher) = createMockedWebViewSetup()
    val allowedUri = File(scopedA.filesDir, "page.html").toURI().toString()
    val peerUri = File(scopedB.filesDir, "secret.html").toURI().toString()

    val blockedRequest = mockk<WebResourceRequest> {
      every { url } returns Uri.parse(peerUri)
    }
    val contentRequest = mockk<WebResourceRequest> {
      every { url } returns Uri.parse("content://${context.packageName}.FileSystemFileProvider/secret.txt")
    }
    val allowedRequest = mockk<WebResourceRequest> {
      every { url } returns Uri.parse(allowedUri)
    }
    val httpsRequest = mockk<WebResourceRequest> {
      every { url } returns Uri.parse("https://expo.dev")
    }

    assertEquals(403, client.shouldInterceptRequest(webView, blockedRequest)?.statusCode)
    assertEquals(403, client.shouldInterceptRequest(webView, contentRequest)?.statusCode)
    assertNull(client.shouldInterceptRequest(webView, allowedRequest))
    assertNull(client.shouldInterceptRequest(webView, httpsRequest))

    mockkStatic(Arguments::class)
    every { Arguments.createMap() } answers { JavaOnlyMap() }
    assertTrue(client.shouldOverrideUrlLoading(webView, peerUri))
    verify(exactly = 1) {
      eventDispatcher.dispatchEvent(match<TopLoadingErrorEvent> { it.eventName == "topLoadingError" })
    }
  }

  @Test
  fun `scopedRNCWebViewManager enforces prop ordering, source filtering, loadUrl, and unbound incognito guard`() {
    val context = RuntimeEnvironment.getApplication()
    val suffix = UUID.randomUUID().toString()
    val keyA = ExperienceKey("@test/manager-a-$suffix")
    val keyB = ExperienceKey("@test/manager-b-$suffix")
    val scopedA = ScopedContext(context, keyA)
    val scopedB = ScopedContext(context, keyB)
    val policy = ScopedWebViewFileAccessPolicy(scopedA, keyA)

    mockkStatic(Arguments::class)
    every { Arguments.createMap() } answers { JavaOnlyMap() }

    val expectedIncognitoProfile = ScopedRNCWebViewManager.profileNameFor(keyA.scopeKey, "Default", true)

    // Order 1: profile set before incognito, unbound MULTI_PROFILE must warn and skip global cookie wipe.
    val manager1 = ScopedRNCWebViewManager(keyA, policy)
    val (wrapper1, webView1, eventDispatcher1, rctLogCalls1) = createMockedWebViewSetup(hasBoundProfile = false)
    val cookieManager1 = webView1.cookieManager
    val settings1 = webView1.settings
    manager1.setProfile(wrapper1, "Default")
    manager1.setIncognito(wrapper1, true)
    manager1.onAfterUpdateTransaction(wrapper1)
    assertEquals(expectedIncognitoProfile, webView1.profile)
    verify(exactly = 0) { cookieManager1.removeAllCookies(any()) }
    verify(exactly = 0) { webView1.clearCache(true) }
    verify { settings1.cacheMode = WebSettings.LOAD_NO_CACHE }
    verify { webView1.clearHistory() }
    verify { webView1.clearFormData() }
    verify { settings1.saveFormData = false }
    assertTrue(
      rctLogCalls1.any { (method, args) ->
        method == "logIfNoNativeHook" &&
          args.getOrNull(0) == "warn" &&
          (args.getOrNull(1) as? String)?.contains("MULTI_PROFILE") == true
      }
    )
    assertTrue(
      rctLogCalls1.any { (method, args) ->
        method == "logIfNoNativeHook" &&
          args.getOrNull(0) == "warn" &&
          (args.getOrNull(1) as? String)?.contains("incognito") == true
      }
    )

    // Order 2: incognito set before profile produces the same scoped :incognito profile.
    val manager2 = ScopedRNCWebViewManager(keyA, policy)
    val (wrapper2, webView2, _, _) = createMockedWebViewSetup(hasBoundProfile = false)
    manager2.setIncognito(wrapper2, true)
    manager2.setProfile(wrapper2, "Default")
    manager2.onAfterUpdateTransaction(wrapper2)
    assertEquals(expectedIncognitoProfile, webView2.profile)

    // When a profile IS bound, applyIncognito clears the profile-isolated cookies and cache.
    val manager3 = ScopedRNCWebViewManager(keyA, policy)
    val (wrapper3, webView3, _, rctLogCalls3) = createMockedWebViewSetup(hasBoundProfile = true)
    val cookieManager3 = webView3.cookieManager
    manager3.setIncognito(wrapper3, true)
    manager3.onAfterUpdateTransaction(wrapper3)
    verify(exactly = 1) { cookieManager3.removeAllCookies(null) }
    verify(exactly = 1) { webView3.clearCache(true) }
    assertTrue(rctLogCalls3.isEmpty())

    // setNewSource and loadUrl enforcement.
    val allowedUri = File(scopedA.filesDir, "allowed.html").toURI().toString()
    val peerUri = File(scopedB.filesDir, "secret.html").toURI().toString()

    manager1.setNewSource(
      wrapper1,
      JavaOnlyMap().apply { putString("uri", peerUri) }
    )
    assertNull(getPendingSource(webView1))
    verify(exactly = 1) {
      eventDispatcher1.dispatchEvent(match<TopLoadingErrorEvent> { it.eventName == "topLoadingError" })
    }

    manager1.setNewSource(
      wrapper1,
      JavaOnlyMap().apply { putString("uri", allowedUri) }
    )
    assertEquals(allowedUri, getPendingSource(webView1)?.getString("uri"))

    manager1.setNewSource(
      wrapper1,
      JavaOnlyMap().apply {
        putString("html", "<h1>Hi</h1>")
        putString("baseUrl", peerUri)
      }
    )
    assertEquals("", getPendingSource(webView1)?.getString("baseUrl"))

    manager1.loadUrl(wrapper1, peerUri)
    verify(exactly = 0) { webView1.loadUrl(peerUri) }
    verify(exactly = 2) {
      eventDispatcher1.dispatchEvent(match<TopLoadingErrorEvent> { it.eventName == "topLoadingError" })
    }

    manager1.loadUrl(wrapper1, allowedUri)
    verify(exactly = 1) { webView1.loadUrl(allowedUri) }
  }

  @Test
  fun `scopedRNCWebViewModule places captured files in per-project external dirs`() {
    val context = RuntimeEnvironment.getApplication()
    val suffix = UUID.randomUUID().toString()
    val keyA = ExperienceKey("@test/capture-a-$suffix")
    val keyB = ExperienceKey("@test/capture-b-$suffix")
    val moduleA = ScopedRNCWebViewModule(BridgeReactContext(context), keyA)
    val moduleB = ScopedRNCWebViewModule(BridgeReactContext(context), keyB)

    val imageA = moduleA.createCapturedImageFileForTesting()
    val videoA = moduleA.createCapturedVideoFileForTesting()
    val imageB = moduleB.createCapturedImageFileForTesting()

    try {
      val baseExternalDir = context.getExternalFilesDir(null)!!
      val expectedDirA = File(baseExternalDir, "ExperienceData/${keyA.getUrlEncodedScopeKey()}").canonicalPath
      val expectedDirB = File(baseExternalDir, "ExperienceData/${keyB.getUrlEncodedScopeKey()}").canonicalPath

      assertEquals(expectedDirA, imageA.parentFile?.canonicalPath)
      assertEquals(expectedDirA, videoA.parentFile?.canonicalPath)
      assertEquals(expectedDirB, imageB.parentFile?.canonicalPath)
      assertTrue(imageA.name.startsWith("image-") && imageA.name.endsWith(".jpg"))
      assertTrue(videoA.name.startsWith("video-") && videoA.name.endsWith(".mp4"))
      assertNotEquals(imageA.parentFile?.canonicalPath, imageB.parentFile?.canonicalPath)
    } finally {
      imageA.delete()
      videoA.delete()
      imageB.delete()
    }
  }
}
