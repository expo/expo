package expo.modules.intentlauncher

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.records.Required
import expo.modules.kotlin.types.OptimizedRecord

@OptimizedRecord
data class IntentLauncherParams(
  @Field
  val type: String?,

  @Field
  val category: String?,

  @Field
  val extra: Map<String, Any>?,

  @Field
  val data: String?,

  @Field
  val flags: Int?,

  @Field
  val packageName: String?,

  @Field
  val className: String?
) : Record

@OptimizedRecord
internal data class IntentChooserParams(
  @Field
  @Required
  val intent: IntentLauncherParams,

  @Field
  val title: String?,

  @Field
  val excludedComponents: List<IntentChooserComponent>?
) : Record

@OptimizedRecord
internal data class IntentChooserComponent(
  @Field
  @Required
  val packageName: String,

  @Field
  @Required
  val className: String
) : Record
