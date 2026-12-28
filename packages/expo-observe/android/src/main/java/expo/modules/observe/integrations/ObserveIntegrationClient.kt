package expo.modules.observe.integrations

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.sharedobjects.SharedObject
import expo.modules.observeinterface.ObserveAttributeValue
import expo.modules.observeinterface.ObserveErrorReport
import expo.modules.observeinterface.ObserveEvent
import expo.modules.observeinterface.ObserveSeverity
import expo.modules.observeinterface.ObserveWarningReport

/**
 * The client that a JavaScript integration gets in `setup`. `registerObserveIntegration` in
 * expo-observe-interface wraps it in an `ObserveClient` object.
 */
internal class ObserveIntegrationClient(val client: IntegrationClient) : SharedObject()

internal class JsObserveErrorReport(
  @Field val type: String = "",
  @Field val message: String = "",
  @Field val stacktrace: String? = null,
  @Field val code: String? = null,
  @Field val persistImmediately: Boolean = false
) : Record {
  fun toReport() = ObserveErrorReport(
    type = type,
    message = message,
    stacktrace = stacktrace,
    code = code,
    persistImmediately = persistImmediately
  )
}

internal class JsObserveWarningReport(
  @Field val name: String = "",
  @Field val displayName: String? = null,
  @Field val message: String = "",
  @Field val code: String? = null,
  @Field val attributes: Map<String, Any?>? = null
) : Record {
  fun toReport() = ObserveWarningReport(
    name = name,
    displayName = displayName,
    message = message,
    code = code,
    attributes = attributeValues(attributes)
  )
}

internal class JsObserveEvent(
  @Field val name: String = "",
  @Field val displayName: String? = null,
  @Field val body: String? = null,
  @Field val attributes: Map<String, Any?>? = null,
  @Field val severity: String? = null
) : Record {
  fun toEvent() = ObserveEvent(
    name = name,
    displayName = displayName,
    body = body,
    attributes = attributeValues(attributes),
    severity = ObserveSeverity.entries.firstOrNull { it.rawValue == severity } ?: ObserveSeverity.INFO
  )
}

/**
 * Converts the attributes from JavaScript. A value of another type than a string, a number or a
 * boolean throws, as the type check of the iOS client does, and the JavaScript wrapper turns the
 * error into `false`.
 */
private fun attributeValues(attributes: Map<String, Any?>?): Map<String, ObserveAttributeValue> =
  attributes.orEmpty().mapValues { (key, value) ->
    when (value) {
      is String -> ObserveAttributeValue.StringValue(value)
      is Boolean -> ObserveAttributeValue.BooleanValue(value)
      is Number -> ObserveAttributeValue.NumberValue(value.toDouble())
      else -> throw IllegalArgumentException("The attribute '$key' must be a string, a number or a boolean.")
    }
  }
