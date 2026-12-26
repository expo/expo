package expo.modules.webbrowser

import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Browser
import androidx.browser.customtabs.CustomTabsIntent
import androidx.browser.customtabs.CustomTabsSession
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.errorCodeOf
import expo.modules.test.core.legacy.ModuleMock
import expo.modules.test.core.legacy.ModuleMockHolder
import expo.modules.test.core.legacy.assertCodedException
import io.mockk.every
import io.mockk.slot
import io.mockk.verify
import junit.framework.ComparisonFailure
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

import org.robolectric.RobolectricTestRunner

private const val KEEP_ALIVE_EXTRA = "android.support.customtabs.extra.KEEP_ALIVE"

private fun assertSetsEqual(first: Set<*>, second: Set<*>, message: String = "") {
  if (!first.all { second.contains(it) }) {
    throw ComparisonFailure(message, first.toString(), second.toString())
  }
}

private fun assertStringValueNull(bundle: Bundle, key: String) {
  assertTrue(bundle.containsKey(key))
  assertEquals(null, bundle.getString(key))
}

private fun assertListsEqual(first: List<*>?, second: List<*>?, message: String = "") {
  if (first == second) {
    return
  }

  if (first == null || second == null) {
    throw throw ComparisonFailure(message, first.toString(), second.toString())
  }

  if (!first.toTypedArray().contentDeepEquals(second.toTypedArray())) {
    throw ComparisonFailure(message, first.toString(), second.toString())
  }
}

private interface WebBrowserModuleTestInterface {
  @Throws(CodedException::class)
  fun openBrowserAsync(url: String, options: OpenBrowserOptions): Bundle

  fun getCustomTabsSupportingBrowsersAsync(): Bundle

  fun warmUpAsync(browserPackage: String?): Bundle

  fun coolDownAsync(browserPackage: String?): Bundle
}

private inline fun withWebBrowserMock(
  block: ModuleMockHolder<WebBrowserModuleTestInterface, WebBrowserModule>.() -> Unit
) = ModuleMock.createMock(
  WebBrowserModuleTestInterface::class,
  WebBrowserModule(),
  block = block,
  autoOnCreate = false
)

@RunWith(RobolectricTestRunner::class)
internal class WebBrowserModuleTest {

  @Test
  fun testOpenBrowserAsync() = withWebBrowserMock {
    // given
    val mock = mockkCustomTabsActivitiesHelper()
    every { mock.canResolveIntent(any()) } returns true
    initialize(moduleSpy, customTabsActivitiesHelper = mock)

    // when
    val result = module.openBrowserAsync("http://expo.dev", OpenBrowserOptions())

    // then
    result.let {
      assertSetsEqual(setOf("type"), it.keySet())
      assertEquals("opened", it.getString("type"))
    }
  }

  @Test
  fun `authentication headers use the verified session and origin`() = withWebBrowserMock {
    val intentSlot = slot<CustomTabsIntent>()
    val activities = mockkCustomTabsActivitiesHelper(
      preferredActivity = "com.preferred.browser",
      startIntentSlot = intentSlot,
      defaultCanResolveIntent = true
    )
    val connection = mockkCustomTabsConnectionHelper()
    val session = CustomTabsSession.createMockSessionForTesting(
      ComponentName("com.preferred.browser", "CustomTabsService")
    )
    every {
      connection.openWithHeaders(
        "com.preferred.browser",
        Uri.parse("https://auth.example"),
        any(),
        any()
      )
    } answers {
      thirdArg<Promise>().resolve(arg<(CustomTabsSession) -> Bundle>(3)(session))
    }
    initialize(moduleSpy, activities, connection)

    val result = module.openBrowserAsync(
      "https://auth.example/start?prompt=login#fragment",
      OpenBrowserOptions(additionalHeaderFields = mapOf("X-Test" to "example"))
    )

    assertEquals("opened", result.getString("type"))
    assertEquals("example", intentSlot.captured.intent.getBundleExtra(Browser.EXTRA_HEADERS)?.getString("X-Test"))
    assertEquals("com.preferred.browser", intentSlot.captured.intent.`package`)
    assertEquals(Uri.parse("https://auth.example/start?prompt=login#fragment"), intentSlot.captured.intent.data)
  }

  @Test
  fun `authentication headers reject an insecure origin before opening`() = withWebBrowserMock {
    val activities = mockkCustomTabsActivitiesHelper(defaultCanResolveIntent = true)
    initialize(moduleSpy, customTabsActivitiesHelper = activities)

    val exception = runCatching {
      module.openBrowserAsync(
        "http://auth.example/start",
        OpenBrowserOptions(additionalHeaderFields = mapOf("X-Test" to "example"))
      )
    }.exceptionOrNull()

    assertCodedException(exception) {
      assertEquals(errorCodeOf<BrowserHeadersException>(), it.code)
    }
    verify(exactly = 0) { activities.startCustomTabs(any(), any()) }
  }

  @Test
  fun `test browser not opened when no resolving activity found`() = withWebBrowserMock {
    // given
    val mock = mockkCustomTabsActivitiesHelper()
    every { mock.canResolveIntent(any()) } returns false
    initialize(moduleSpy, customTabsActivitiesHelper = mock)

    // when
    val exception = runCatching {
      module.openBrowserAsync("http://expo.dev", OpenBrowserOptions())
    }.exceptionOrNull()

    // then
    assertCodedException(exception) {
      assertEquals(errorCodeOf<NoMatchingActivityException>(), it.code)
    }
  }

  @Test
  fun `test no exception thrown when no package manager found`() = withWebBrowserMock {
    // given
    val mock = mockkCustomTabsActivitiesHelper()
    every { mock.canResolveIntent(any()) } throws PackageManagerNotFoundException()
    initialize(moduleSpy, customTabsActivitiesHelper = mock)

    // when
    val exception = runCatching {
      module.openBrowserAsync("http://expo.io", OpenBrowserOptions())
    }.exceptionOrNull()

    // then
    assertCodedException(exception) {
      assertEquals(errorCodeOf<PackageManagerNotFoundException>(), it.code)
    }
  }

  @Test
  fun testArgumentsCorrectlyPassedToIntent() = withWebBrowserMock {
    // given
    val intentSlot = slot<CustomTabsIntent>()
    val mock = mockkCustomTabsActivitiesHelper(defaultCanResolveIntent = true, startIntentSlot = intentSlot)
    initialize(moduleSpy, customTabsActivitiesHelper = mock)

    // when
    module.openBrowserAsync(
      "http://expo.io",
      OpenBrowserOptions(
        toolbarColor = 0,
        browserPackage = "com.browser.package",
        enableBarCollapsing = true,
        enableDefaultShareMenuItem = true,
        showInRecents = true,
        showTitle = true
      )
    )

    assertEquals("com.browser.package", intentSlot.captured.intent.`package`)
  }

  @Test
  fun `test intent asks the browser to keep the app alive when a session is available`() = withWebBrowserMock {
    // given
    val intentSlot = slot<CustomTabsIntent>()
    val activitiesHelper = mockkCustomTabsActivitiesHelper(defaultCanResolveIntent = true, startIntentSlot = intentSlot)
    val session = CustomTabsSession.createMockSessionForTesting(
      ComponentName("com.browser.package", "CustomTabsService")
    )
    val connectionHelper = mockkCustomTabsConnectionHelper(keepAliveSession = session)
    initialize(moduleSpy, customTabsActivitiesHelper = activitiesHelper, customTabsConnectionHelper = connectionHelper)

    // when
    module.openBrowserAsync("http://expo.io", OpenBrowserOptions(browserPackage = "com.browser.package"))

    // then
    val keepAlive = intentSlot.captured.intent.getParcelableExtra<Intent>(KEEP_ALIVE_EXTRA)
    assertEquals(KeepAliveService::class.java.name, keepAlive?.component?.className)
    assertNotNull(intentSlot.captured.intent.extras?.getBinder(CustomTabsIntent.EXTRA_SESSION))
  }

  @Test
  fun `test intent is pinned to preferred browser when no package given`() = withWebBrowserMock {
    // given
    val intentSlot = slot<CustomTabsIntent>()
    val mock = mockkCustomTabsActivitiesHelper(
      preferredActivity = "com.preferred.browser",
      startIntentSlot = intentSlot,
      defaultCanResolveIntent = true
    )
    initialize(moduleSpy, customTabsActivitiesHelper = mock)

    // when
    module.openBrowserAsync("http://expo.io", OpenBrowserOptions())

    // then
    assertEquals("com.preferred.browser", intentSlot.captured.intent.`package`)
  }

  @Test
  fun `test intent is not pinned when preferred browser cannot open the URL`() = withWebBrowserMock {
    // given
    val intentSlot = slot<CustomTabsIntent>()
    val mock = mockkCustomTabsActivitiesHelper(
      preferredActivity = "com.preferred.browser",
      startIntentSlot = intentSlot
    )
    every { mock.canResolveIntent(any()) } answers {
      firstArg<CustomTabsIntent>().intent.`package` != "com.preferred.browser"
    }
    initialize(moduleSpy, customTabsActivitiesHelper = mock)

    // when
    val result = module.openBrowserAsync("bareexpo://message", OpenBrowserOptions())

    // then
    assertEquals("opened", result.getString("type"))
    assertEquals(null, intentSlot.captured.intent.`package`)
  }

  @Test
  fun `test explicit package is not overridden by preferred browser`() = withWebBrowserMock {
    // given
    val intentSlot = slot<CustomTabsIntent>()
    val mock = mockkCustomTabsActivitiesHelper(
      preferredActivity = "com.preferred.browser",
      startIntentSlot = intentSlot,
      defaultCanResolveIntent = true
    )
    initialize(moduleSpy, customTabsActivitiesHelper = mock)

    // when
    module.openBrowserAsync("http://expo.io", OpenBrowserOptions(browserPackage = "com.browser.package"))

    // then
    assertEquals("com.browser.package", intentSlot.captured.intent.`package`)
  }

  @Test
  fun testToolbarColorsCorrectlyPassedToIntent() = withWebBrowserMock {
    // given
    val toolbarColor = 0xFF361030.toInt()
    val secondaryToolbarColor = 0xFF1B5E20.toInt()
    val intentSlot = slot<CustomTabsIntent>()
    val mock = mockkCustomTabsActivitiesHelper(defaultCanResolveIntent = true, startIntentSlot = intentSlot)
    initialize(moduleSpy, customTabsActivitiesHelper = mock)

    // when
    module.openBrowserAsync(
      "http://expo.io",
      OpenBrowserOptions(
        toolbarColor = toolbarColor,
        secondaryToolbarColor = secondaryToolbarColor
      )
    )

    // then
    val colorSchemeParams = CustomTabsIntent.getColorSchemeParams(
      intentSlot.captured.intent,
      CustomTabsIntent.COLOR_SCHEME_LIGHT
    )
    assertEquals(toolbarColor, colorSchemeParams.toolbarColor)
    assertEquals(secondaryToolbarColor, colorSchemeParams.secondaryToolbarColor)
  }

  @Test
  fun testActivitiesAndServicesReturnedForValidKeys() = withWebBrowserMock {
    // given
    val services = arrayListOf("service1", "service2")
    val activities = arrayListOf("activity1", "activity2")
    initialize(moduleSpy, customTabsActivitiesHelper = mockkCustomTabsActivitiesHelper(services, activities))

    // when
    val result = module.getCustomTabsSupportingBrowsersAsync()

    // then
    result.let {
      assertSetsEqual(setOf("browserPackages", "servicePackages", "preferredBrowserPackage", "defaultBrowserPackage"), it.keySet())
      assertListsEqual(activities, it.getStringArrayList("browserPackages"))
      assertListsEqual(services, it.getStringArrayList("servicePackages"))
      assertStringValueNull(it, "preferredBrowserPackage")
      assertStringValueNull(it, "defaultBrowserPackage")
    }
  }

  @Test
  fun testActivitiesAndServicesWorkForNulls() = withWebBrowserMock {
    // given
    initialize(moduleSpy)

    // when
    val result = module.getCustomTabsSupportingBrowsersAsync()

    // then
    result.let {
      assertSetsEqual(setOf("browserPackages", "servicePackages", "preferredBrowserPackage", "defaultBrowserPackage"), it.keySet())
      assertListsEqual(emptyList<String>(), it.getStringArrayList("browserPackages"))
      assertListsEqual(emptyList<String>(), it.getStringArrayList("servicePackages"))
      assertStringValueNull(it, "preferredBrowserPackage")
      assertStringValueNull(it, "defaultBrowserPackage")
    }
  }

  @Test
  fun testWarmUpWithGivenPackage() = withWebBrowserMock {
    // given
    val connectionHelper: CustomTabsConnectionHelper = mockkCustomTabsConnectionHelper()
    initialize(moduleSpy, customTabsConnectionHelper = connectionHelper)

    // when
    module.warmUpAsync(browserPackage = "com.browser.package")

    // then
    verify(exactly = 1) {
      connectionHelper.warmUp(any())
    }
    verify {
      connectionHelper.warmUp(eq("com.browser.package"))
    }
  }

  @Test
  fun testWarmUpWithoutPackage() = withWebBrowserMock {
    // given
    val connectionHelper: CustomTabsConnectionHelper = mockkCustomTabsConnectionHelper()
    val customTabsHelper = mockkCustomTabsActivitiesHelper(preferredActivity = "com.browser.package")
    initialize(moduleSpy, customTabsConnectionHelper = connectionHelper, customTabsActivitiesHelper = customTabsHelper)

    // when
    module.warmUpAsync(browserPackage = null)

    // then
    verify(exactly = 1) {
      connectionHelper.warmUp(any())
    }
    verify {
      connectionHelper.warmUp(eq("com.browser.package"))
    }
  }

  @Test
  fun testCoolDownWithGivenPackage() = withWebBrowserMock {
    // given
    val connectionHelper: CustomTabsConnectionHelper = mockkCustomTabsConnectionHelper()
    initialize(moduleSpy, customTabsConnectionHelper = connectionHelper)

    // when
    module.coolDownAsync(browserPackage = "com.browser.package")

    // then
    verify(exactly = 1) {
      connectionHelper.coolDown(any())
    }
    verify {
      connectionHelper.coolDown(eq("com.browser.package"))
    }
  }

  @Test
  fun testCoolDownWithoutPackage() = withWebBrowserMock {
    // given
    val connectionHelper = mockkCustomTabsConnectionHelper()
    val customTabsHelper = mockkCustomTabsActivitiesHelper(preferredActivity = "com.browser.package")
    initialize(moduleSpy, customTabsConnectionHelper = connectionHelper, customTabsActivitiesHelper = customTabsHelper)

    // when
    module.coolDownAsync(browserPackage = null)

    // then
    verify(exactly = 1) {
      connectionHelper.coolDown(any())
    }
    verify {
      connectionHelper.coolDown(eq("com.browser.package"))
    }
  }

  private fun initialize(
    moduleSpy: WebBrowserModule,
    customTabsActivitiesHelper: CustomTabsActivitiesHelper = mockkCustomTabsActivitiesHelper(),
    customTabsConnectionHelper: CustomTabsConnectionHelper = mockkCustomTabsConnectionHelper()
  ) {
    every { moduleSpy.customTabsResolver } returns customTabsActivitiesHelper
    every { moduleSpy.connectionHelper } returns customTabsConnectionHelper
  }
}
