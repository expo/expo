package expo.modules.updates.observe

import expo.modules.observeinterface.ObserveAttributeValue
import expo.modules.observeinterface.ObserveClient
import expo.modules.observeinterface.ObserveErrorReport
import expo.modules.observeinterface.ObserveEvent
import expo.modules.observeinterface.ObserveWarningReport
import expo.modules.updatesinterface.UpdatesLogEntryListenerRegistry
import expo.modules.updatesinterface.UpdatesLogMessage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class ExpoUpdatesObserveIntegrationTest {
  private val client = RecordingClient()

  private fun listener(config: Map<String, Any?> = emptyMap()) = ExpoUpdatesLogListener(config, client)

  private fun entry(
    level: String,
    key: String? = "update.failedToLoad",
    message: String = "Failed to load",
    code: String = "UpdateFailedToLoad",
    extra: Map<String, Any> = emptyMap()
  ): Map<String, Any> = buildMap {
    put("message", message)
    put("code", code)
    put("level", level)
    key?.let { put("key", it) }
    putAll(extra)
  }

  @Test
  fun `reports an error entry as updates error with the code at the start of the message`() {
    listener().onLogEntry(entry("error"))

    val report = client.errors.single()
    assertEquals("updates.error", report.type)
    assertEquals("UpdateFailedToLoad: Failed to load", report.message)
    assertEquals("UpdateFailedToLoad", report.code)
    assertEquals(false, report.persistImmediately)
  }

  @Test
  fun `reports a fatal entry as an error`() {
    listener().onLogEntry(entry("fatal"))

    assertEquals(1, client.errors.size)
  }

  @Test
  fun `reports the JS error that error recovery handles as updates error_recovery, written to disk at once`() {
    listener().onLogEntry(
      entry("error", key = UpdatesLogMessage.ErrorRecoveryJsException.key, message = "boom", code = "JSRuntimeError")
    )

    val report = client.errors.single()
    assertEquals("updates.error_recovery", report.type)
    assertEquals("boom", report.message)
    assertEquals(true, report.persistImmediately)
  }

  @Test
  fun `does not report the entry that error recovery logs before it crashes the app`() {
    listener().onLogEntry(entry("error", key = UpdatesLogMessage.ErrorRecoveryCrash.key))

    assertTrue(client.errors.isEmpty())
  }

  @Test
  fun `reports warnings only when reportWarnings is set`() {
    listener().onLogEntry(entry("warn"))
    assertTrue(client.warnings.isEmpty())

    listener(mapOf("reportWarnings" to true)).onLogEntry(
      entry("warn", extra = mapOf("updateId" to "u1", "assetId" to "a1"))
    )

    val warning = client.warnings.single()
    assertEquals("updates.warning", warning.name)
    assertEquals("Updates warning", warning.displayName)
    assertEquals("UpdateFailedToLoad", warning.code)
    assertEquals(
      mapOf(
        "key" to ObserveAttributeValue.StringValue("update.failedToLoad"),
        "updateId" to ObserveAttributeValue.StringValue("u1"),
        "assetId" to ObserveAttributeValue.StringValue("a1")
      ),
      warning.attributes
    )
  }

  @Test
  fun `does not report the entries whose key the config ignores`() {
    listener(mapOf("ignoredKeys" to listOf("update.failedToLoad"))).onLogEntry(entry("error"))

    assertTrue(client.errors.isEmpty())
  }

  @Test
  fun `ignores an entry without a message, a code or a level`() {
    val listener = listener()
    listener.onLogEntry(mapOf("code" to "C", "level" to "error"))
    listener.onLogEntry(mapOf("message" to "m", "level" to "error"))
    listener.onLogEntry(mapOf("message" to "m", "code" to "C"))

    assertTrue(client.errors.isEmpty())
  }

  @Test
  fun `listens to expo-updates only while the integration is set up`() {
    val teardown = ExpoUpdatesObserveIntegration().setup(emptyMap(), client)

    UpdatesLogEntryListenerRegistry.notify(entry("error"))
    teardown?.invoke()
    UpdatesLogEntryListenerRegistry.notify(entry("error"))

    assertEquals(1, client.errors.size)
  }
}

private class RecordingClient : ObserveClient {
  val errors = mutableListOf<ObserveErrorReport>()
  val warnings = mutableListOf<ObserveWarningReport>()

  override fun reportError(report: ObserveErrorReport): Boolean = errors.add(report)

  override fun reportWarning(report: ObserveWarningReport): Boolean = warnings.add(report)

  override fun logEvent(event: ObserveEvent): Boolean = true
}
