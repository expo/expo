package expo.modules.observe.shared.dispatch

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import expo.modules.observe.shared.ObserveConsent
import io.mockk.every
import io.mockk.mockkObject
import io.mockk.unmockkAll
import kotlinx.serialization.json.Json
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class ObservePreferencesTest {
  private lateinit var context: Context

  @Before
  fun setUp() {
    mockkObject(ObserveConsent)
    every { ObserveConsent.isGranted } returns true
    context = ApplicationProvider.getApplicationContext()
    // Clear preferences before each test
    context
      .getSharedPreferences("dev.expo.observe", Context.MODE_PRIVATE)
      .edit()
      .clear()
      .commit()
  }

  @Test
  fun `integration values are kept per integration and removed by null`() {
    assertNull(ObservePreferences.getIntegrationValue(context, "a", "cursor"))
    ObservePreferences.setIntegrationValue(context, "a", "cursor", "1")
    ObservePreferences.setIntegrationValue(context, "b", "cursor", "2")
    assertEquals("1", ObservePreferences.getIntegrationValue(context, "a", "cursor"))
    assertEquals("2", ObservePreferences.getIntegrationValue(context, "b", "cursor"))
    ObservePreferences.setIntegrationValue(context, "a", "cursor", null)
    assertNull(ObservePreferences.getIntegrationValue(context, "a", "cursor"))
  }

  @Test
  fun `getConfig returns null by default`() {
    assertNull(ObservePreferences.getConfig(context))
  }

  @Test
  fun `setConfig with dispatchingEnabled false persists false`() {
    ObservePreferences.setConfig(context, PersistedConfig(dispatchingEnabled = false))
    assertEquals(false, ObservePreferences.getConfig(context)?.dispatchingEnabled)
  }

  @Test
  fun `setConfig overwrites previous value`() {
    ObservePreferences.setConfig(context, PersistedConfig(dispatchingEnabled = false))
    assertEquals(false, ObservePreferences.getConfig(context)?.dispatchingEnabled)
    ObservePreferences.setConfig(context, PersistedConfig(dispatchingEnabled = true))
    assertEquals(true, ObservePreferences.getConfig(context)?.dispatchingEnabled)
  }

  @Test
  fun `setConfig with null field clears previously set value`() {
    ObservePreferences.setConfig(context, PersistedConfig(dispatchingEnabled = false))
    assertEquals(false, ObservePreferences.getConfig(context)?.dispatchingEnabled)
    ObservePreferences.setConfig(context, PersistedConfig(dispatchingEnabled = null))
    assertNotNull(ObservePreferences.getConfig(context))
    assertNull(ObservePreferences.getConfig(context)?.dispatchingEnabled)
  }

  @Test
  fun `getConfig sampleRate is null by default`() {
    assertNull(ObservePreferences.getConfig(context)?.sampleRate)
  }

  @Test
  fun `setConfig with sampleRate persists value`() {
    ObservePreferences.setConfig(context, PersistedConfig(sampleRate = 0.25))
    assertEquals(0.25, ObservePreferences.getConfig(context)?.sampleRate!!, 0.0001)
  }

  @Test
  fun `setConfig sampleRate 0_0 is distinct from null`() {
    ObservePreferences.setConfig(context, PersistedConfig(sampleRate = 0.0))
    assertEquals(0.0, ObservePreferences.getConfig(context)?.sampleRate!!, 0.0001)
  }

  @Test
  fun `setConfig sampleRate null clears previously set value`() {
    ObservePreferences.setConfig(context, PersistedConfig(sampleRate = 0.5))
    assertEquals(0.5, ObservePreferences.getConfig(context)?.sampleRate!!, 0.0001)
    ObservePreferences.setConfig(context, PersistedConfig(sampleRate = null))
    assertNull(ObservePreferences.getConfig(context)?.sampleRate)
  }

  @Test
  fun `ignored names persist and omitted lists reset them`() {
    ObservePreferences.setConfig(
      context,
      PersistedConfig(
        ignoredMetrics = listOf("expo.app_startup.tti"),
        ignoredEvents = listOf("custom.event")
      )
    )
    assertEquals(listOf("expo.app_startup.tti"), ObservePreferences.getConfig(context)?.ignoredMetrics)
    assertEquals(listOf("custom.event"), ObservePreferences.getConfig(context)?.ignoredEvents)
    ObservePreferences.setConfig(context, PersistedConfig())
    assertEquals(emptyList<String>(), ObservePreferences.getConfig(context)?.ignoredMetrics)
    assertEquals(emptyList<String>(), ObservePreferences.getConfig(context)?.ignoredEvents)
  }

  @Test
  fun `old persisted JSON decodes with empty ignored lists`() {
    val config = Json.decodeFromString<PersistedConfig>("""{"dispatchingEnabled":true,"sampleRate":0.5}""")
    assertEquals(emptyList<String>(), config.ignoredMetrics)
    assertEquals(emptyList<String>(), config.ignoredEvents)
  }

  // region PersistedBundleDefaults

  @Test
  fun `getBundleDefaults returns null by default`() {
    assertNull(ObservePreferences.getBundleDefaults(context))
  }

  @Test
  fun `setBundleDefaults persists environment and isJsDev`() {
    ObservePreferences.setBundleDefaults(
      context,
      PersistedBundleDefaults(environment = "development", isJsDev = true)
    )
    val defaults = ObservePreferences.getBundleDefaults(context)
    assertEquals("development", defaults?.environment)
    assertEquals(true, defaults?.isJsDev)
  }

  @Test
  fun `setBundleDefaults overwrites previous record`() {
    ObservePreferences.setBundleDefaults(
      context,
      PersistedBundleDefaults(environment = "development", isJsDev = true)
    )
    ObservePreferences.setBundleDefaults(
      context,
      PersistedBundleDefaults(environment = "production", isJsDev = false)
    )
    val defaults = ObservePreferences.getBundleDefaults(context)
    assertEquals("production", defaults?.environment)
    assertEquals(false, defaults?.isJsDev)
  }

  @Test
  fun `setBundleDefaults does not affect getConfig`() {
    ObservePreferences.setConfig(
      context,
      PersistedConfig(dispatchingEnabled = false, sampleRate = 0.5)
    )
    ObservePreferences.setBundleDefaults(
      context,
      PersistedBundleDefaults(environment = "production", isJsDev = false)
    )
    val config = ObservePreferences.getConfig(context)
    assertEquals(false, config?.dispatchingEnabled)
    assertEquals(0.5, config?.sampleRate!!, 0.0001)
  }

  @Test
  fun `setConfig does not affect getBundleDefaults`() {
    ObservePreferences.setBundleDefaults(
      context,
      PersistedBundleDefaults(environment = "development", isJsDev = true)
    )
    ObservePreferences.setConfig(context, PersistedConfig(dispatchingEnabled = true))
    val defaults = ObservePreferences.getBundleDefaults(context)
    assertEquals("development", defaults?.environment)
    assertEquals(true, defaults?.isJsDev)
  }

  // endregion

  // region Dispatch cursors

  @Test
  fun `dispatch cursors default to -1`() {
    assertEquals(-1L, ObservePreferences.getLastDispatchedMetricId(context))
    assertEquals(-1L, ObservePreferences.getLastDispatchedLogId(context))
  }

  @Test
  fun `metric dispatch cursor round trips`() {
    ObservePreferences.setLastDispatchedMetricId(context, 42)

    assertEquals(42L, ObservePreferences.getLastDispatchedMetricId(context))
  }

  @Test
  fun `log dispatch cursor round trips`() {
    ObservePreferences.setLastDispatchedLogId(context, 84)

    assertEquals(84L, ObservePreferences.getLastDispatchedLogId(context))
  }

  @Test
  fun `dispatch cursor keys are independent`() {
    ObservePreferences.setLastDispatchedMetricId(context, 42)
    ObservePreferences.setLastDispatchedLogId(context, 84)
    ObservePreferences.setLastDispatchedMetricId(context, 126)

    assertEquals(126L, ObservePreferences.getLastDispatchedMetricId(context))
    assertEquals(84L, ObservePreferences.getLastDispatchedLogId(context))
  }

  // endregion

  // region Consent

  @After
  fun tearDown() {
    unmockkAll()
  }

  private fun storedSettings() = context.getSharedPreferences("dev.expo.observe", Context.MODE_PRIVATE).all

  @Test
  fun `setters save nothing while consent is not granted and the values stay in memory`() {
    mockkObject(ObserveConsent)
    every { ObserveConsent.isGranted } returns false

    ObservePreferences.setConfig(context, PersistedConfig(sampleRate = 0.5))
    ObservePreferences.setBundleDefaults(context, PersistedBundleDefaults(environment = "staging", isJsDev = true))
    ObservePreferences.setLastDispatchedMetricId(context, 42)
    ObservePreferences.setLastDispatchedLogId(context, 84)

    assertEquals(0.5, ObservePreferences.getConfig(context)?.sampleRate)
    assertEquals(PersistedBundleDefaults(environment = "staging", isJsDev = true), ObservePreferences.getBundleDefaults(context))
    assertEquals(42L, ObservePreferences.getLastDispatchedMetricId(context))
    assertEquals(84L, ObservePreferences.getLastDispatchedLogId(context))
    assertTrue(storedSettings().isEmpty())
  }

  @Test
  fun `deleteStoredSettings removes every Observe setting`() {
    ObservePreferences.setConfig(context, PersistedConfig(sampleRate = 0.5))
    ObservePreferences.setLastDispatchedMetricId(context, 42)

    ObservePreferences.deleteStoredSettings(context)

    assertTrue(storedSettings().isEmpty())
  }

  // endregion
}
