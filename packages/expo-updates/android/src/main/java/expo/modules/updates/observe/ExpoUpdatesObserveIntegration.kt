package expo.modules.updates.observe

import expo.modules.observeinterface.ObserveAttributeValue
import expo.modules.observeinterface.ObserveClient
import expo.modules.observeinterface.ObserveErrorReport
import expo.modules.observeinterface.ObserveIntegration
import expo.modules.observeinterface.ObserveWarningReport
import expo.modules.updatesinterface.UpdatesLogEntryListener
import expo.modules.updatesinterface.UpdatesLogEntryListenerRegistry
import expo.modules.updatesinterface.UpdatesLogMessage

/**
 * The Expo Observe integration of expo-updates. It reports the errors that expo-updates logs, and
 * its warnings when `reportWarnings` is set. It listens to [UpdatesLogEntryListenerRegistry], which
 * gets each entry at the warning level or higher as expo-updates logs it. `UpdatesPackage` registers
 * it, and expo-observe runs it when `Observe.configure` enables `integrations['expo-updates']`.
 */
internal class ExpoUpdatesObserveIntegration : ObserveIntegration {
  override val name = "expo-updates"

  override fun setup(config: Map<String, Any?>, observe: ObserveClient): (() -> Unit)? {
    val listener = ExpoUpdatesLogListener(config, observe)
    UpdatesLogEntryListenerRegistry.add(listener)
    return {
      UpdatesLogEntryListenerRegistry.remove(listener)
    }
  }
}

internal class ExpoUpdatesLogListener(
  config: Map<String, Any?>,
  private val observe: ObserveClient
) : UpdatesLogEntryListener {
  private val reportWarnings = config["reportWarnings"] as? Boolean ?: false
  private val ignoredKeys: Set<String> =
    (config["ignoredKeys"] as? List<*>)?.filterIsInstance<String>()?.toSet() ?: emptySet()

  override fun onLogEntry(entry: Map<String, Any>) {
    val message = entry["message"] as? String ?: return
    val code = entry["code"] as? String ?: return
    val level = entry["level"] as? String ?: return
    val key = entry["key"] as? String
    if (key != null && (key == ERROR_RECOVERY_CRASH_KEY || key in ignoredKeys)) {
      return
    }
    if (level == "error" || level == "fatal") {
      if (key == ERROR_RECOVERY_KEY) {
        observe.reportError(
          ObserveErrorReport(type = ERROR_RECOVERY_TYPE, message = message, code = code, persistImmediately = true)
        )
        return
      }
      // The code leads the message, so the error list in the dashboard shows it.
      observe.reportError(ObserveErrorReport(type = ERROR_TYPE, message = "$code: $message", code = code))
      return
    }
    if (level == "warn" && reportWarnings) {
      val attributes = buildMap<String, ObserveAttributeValue> {
        key?.let { put("key", ObserveAttributeValue.StringValue(it)) }
        (entry["updateId"] as? String)?.let { put("updateId", ObserveAttributeValue.StringValue(it)) }
        (entry["assetId"] as? String)?.let { put("assetId", ObserveAttributeValue.StringValue(it)) }
      }
      observe.reportWarning(
        ObserveWarningReport(
          name = WARNING_NAME,
          displayName = "Updates warning",
          message = message,
          code = code,
          attributes = attributes
        )
      )
    }
  }

  companion object {
    const val ERROR_TYPE = "updates.error"
    const val ERROR_RECOVERY_TYPE = "updates.error_recovery"
    const val WARNING_NAME = "updates.warning"

    /**
     * The key of the entry that expo-updates logs for a JS error that error recovery handles. Error
     * recovery can end the process right after this entry, so the error is written to disk at once.
     *
     * A fatal JS error that the global error handler records also gets this entry, so it has two
     * records. This record is kept, because it is the only record of an error before expo-observe
     * loads, or while `errorHandlingEnabled` is `false`.
     */
    val ERROR_RECOVERY_KEY = UpdatesLogMessage.ErrorRecoveryJsException.key

    /**
     * The key of the entry that expo-updates logs just before error recovery crashes the app.
     * Observe reports the crash, and the entry of [ERROR_RECOVERY_KEY] reports the error that
     * started error recovery, so this entry is not reported.
     */
    val ERROR_RECOVERY_CRASH_KEY = UpdatesLogMessage.ErrorRecoveryCrash.key
  }
}
