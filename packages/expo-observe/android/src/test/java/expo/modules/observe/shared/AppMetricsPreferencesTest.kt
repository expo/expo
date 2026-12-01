package expo.modules.observe.shared

import org.junit.Rule
import android.content.Context
import android.content.SharedPreferences
import androidx.test.core.app.ApplicationProvider
import expo.modules.observe.shared.networkrequests.NetworkTracesConfiguration
import io.mockk.every
import io.mockk.mockkObject
import io.mockk.unmockkAll
import org.junit.After
import expo.modules.observe.BuildConfig
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class AppMetricsPreferencesTest {
  @get:Rule
  val observeConsent = ObserveConsentGrantedRule()

  private lateinit var context: Context

  @Before
  fun setUp() {
    context = ApplicationProvider.getApplicationContext()
    context
      .getSharedPreferences("dev.expo.app-metrics", Context.MODE_PRIVATE)
      .edit()
      .clear()
      .commit()
  }

  @After
  fun tearDown() {
    unmockkAll()
  }

  @Test
  fun `setters save nothing while consent is not granted and the values stay in memory`() {
    mockkObject(ObserveConsent)
    every { ObserveConsent.isGranted } returns false
    val configured = NetworkTracesConfiguration(enabled = true, hosts = listOf("api.example.com"))

    AppMetricsPreferences.setEnvironment(context, "staging")
    AppMetricsPreferences.setNetworkTracesConfiguration(context, configured)

    assertEquals("staging", AppMetricsPreferences.getEnvironment(context))
    assertEquals(configured, AppMetricsPreferences.getNetworkTracesConfiguration(context))
    assertTrue(context.getSharedPreferences("dev.expo.app-metrics", Context.MODE_PRIVATE).all.isEmpty())
  }

  @Test
  fun `network traces configuration round-trips and defaults to disabled`() {
    assertEquals(
      expo.modules.observe.shared.networkrequests.NetworkTracesConfiguration(),
      AppMetricsPreferences.getNetworkTracesConfiguration(context)
    )
    val configured = expo.modules.observe.shared.networkrequests.NetworkTracesConfiguration(
      enabled = true,
      hosts = listOf("api.example.com")
    )
    AppMetricsPreferences.setNetworkTracesConfiguration(context, configured)
    assertEquals(configured, AppMetricsPreferences.getNetworkTracesConfiguration(context))
  }

  @Test
  fun `getEnvironment returns default environment when nothing saved`() {
    val expected = if (BuildConfig.DEBUG) {
      "development"
    } else {
      null
    }
    assertEquals(expected, AppMetricsPreferences.getEnvironment(context))
  }

  @Test
  fun `getEnvironment returns saved environment over default`() {
    AppMetricsPreferences.setEnvironment(context, "production")
    assertEquals("production", AppMetricsPreferences.getEnvironment(context))
  }

  @Test
  fun `setEnvironment persists value`() {
    AppMetricsPreferences.setEnvironment(context, "staging")
    assertEquals("staging", AppMetricsPreferences.getEnvironment(context))
  }

  @Test
  fun `getDefaultEnvironment matches build variant`() {
    val expected = if (BuildConfig.DEBUG) {
      "development"
    } else {
      null
    }
    assertEquals(expected, AppMetricsPreferences.getDefaultEnvironment())
  }

  @Test
  fun `last processed exit timestamp defaults to zero`() {
    assertEquals(0L, AppMetricsPreferences.getLastProcessedExitTimestampMillis(context))
  }

  @Test
  fun `last processed exit timestamp round-trips`() {
    AppMetricsPreferences.setLastProcessedExitTimestampMillis(context, 1_700_000_000_500)
    assertEquals(1_700_000_000_500, AppMetricsPreferences.getLastProcessedExitTimestampMillis(context))
  }

  @Test
  fun `saving only the exit cursor preserves the consent source`() {
    assertTrue(AppMetricsPreferences.saveObserveConsent(context, null, lastProcessedExitMillis = 100))
    assertEquals(100L, AppMetricsPreferences.getLastProcessedExitTimestampMillis(context))
    assertNull(AppMetricsPreferences.getObserveConsent(context))

    AppMetricsPreferences.saveObserveConsent(context, "not-granted")
    assertTrue(AppMetricsPreferences.saveObserveConsent(context, null, lastProcessedExitMillis = 200))
    assertEquals("not-granted", AppMetricsPreferences.getObserveConsent(context))
  }

  @Test
  fun `a failed consent commit restores the previous consent and cursor`() {
    val settings = context.getSharedPreferences("dev.expo.app-metrics", Context.MODE_PRIVATE)
    val listener = SharedPreferences.OnSharedPreferenceChangeListener { prefs, key ->
      if (key == "lastProcessedExitMillis" && prefs.contains(key)) {
        throw IllegalStateException("commit listener failed")
      }
    }
    settings.registerOnSharedPreferenceChangeListener(listener)
    try {
      assertThrows(IllegalStateException::class.java) {
        AppMetricsPreferences.saveObserveConsent(context, "granted", lastProcessedExitMillis = 15_000)
      }
    } finally {
      settings.unregisterOnSharedPreferenceChangeListener(listener)
    }
    assertTrue(settings.all.isEmpty())
  }
}
