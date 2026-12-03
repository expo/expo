// Copyright 2025-present 650 Industries. All rights reserved.

package expo.modules.observe.shared.networkrequests

import org.json.JSONArray
import org.json.JSONObject

/**
 * Which network requests get recorded as spans. Unlike the dispatch-side gates, a request
 * rejected here never reaches disk.
 *
 * Persisted, so requests observed before JS configures anything follow the last-applied setting.
 * Mirrors the iOS `NetworkTracesConfiguration`, except for how a partially corrupt blob decodes:
 * this side recovers the readable fields, while iOS falls back to the default wholesale.
 */
internal data class NetworkTracesConfiguration(
  val enabled: Boolean = false,
  /**
   * Allowed hosts from a configuration that SDK 58 persisted, before `filter` existed. New
   * configurations leave it `null` and use `filter`.
   */
  val hosts: List<String>? = null,
  /** Allowed HTTP methods from a configuration that SDK 58 persisted. See `hosts`. */
  val methods: List<String>? = null,
  /** The include and exclude rules. `null` records every request that `hosts` and `methods` allow. */
  val filter: List<NetworkRequestFilterRule>? = null
) {
  /**
   * Whether a completed request should be recorded. A matching exclude rule wins, whatever its
   * position. Without include rules, every other request is recorded. Otherwise, a request is
   * recorded only when an include rule matches it.
   */
  fun allows(request: NetworkRequest): Boolean {
    if (!enabled) {
      return false
    }
    val rules = filter ?: return legacyFilter.matches(request.url, request.method)
    if (rules.any { it.exclude && it.matches(request) }) {
      return false
    }
    return rules.none { !it.exclude } || rules.any { !it.exclude && it.matches(request) }
  }

  // `persist` gates on the OkHttp dispatcher thread, before the hop to the database queue, so this
  // is built once instead of per request. The instance is immutable, so the filter is too.
  private val legacyFilter by lazy { NetworkRequestFilter(hosts = hosts, methods = methods) }

  /** JSON form for the preferences store. */
  fun toJson(): String {
    val json = JSONObject()
    json.put("enabled", enabled)
    hosts?.let { json.put("hosts", JSONArray(it)) }
    methods?.let { json.put("methods", JSONArray(it)) }
    filter?.let { rules -> json.put("filter", JSONArray(rules.map { it.toJson() })) }
    return json.toString()
  }

  companion object {
    /** Parses the preferences-store form; a malformed blob falls back to the default policy. */
    fun fromJson(json: String): NetworkTracesConfiguration {
      return runCatching {
        val obj = JSONObject(json)
        NetworkTracesConfiguration(
          enabled = obj.optBoolean("enabled", false),
          hosts = obj.optJSONArray("hosts")?.toStringList(),
          methods = obj.optJSONArray("methods")?.toStringList(),
          filter = obj.optJSONArray("filter")?.let { array ->
            List(array.length()) { index -> ruleFromJson(array.getJSONObject(index)) }
          }
        )
      }.getOrDefault(NetworkTracesConfiguration())
    }

    private fun ruleFromJson(obj: JSONObject): NetworkRequestFilterRule {
      val filters = obj.getJSONArray("filters")
      return NetworkRequestFilterRule(
        exclude = obj.getBoolean("exclude"),
        filters = List(filters.length()) { index -> filterFromJson(filters.getJSONObject(index)) }
      )
    }

    private fun filterFromJson(obj: JSONObject): NetworkRequestFilter {
      return NetworkRequestFilter(
        hosts = obj.optJSONArray("hosts")?.toStringList(),
        methods = obj.optJSONArray("methods")?.toStringList(),
        failed = obj.opt("failed") as? Boolean,
        statusCodes = obj.optJSONArray("statusCodes")?.let { array ->
          List(array.length()) { index ->
            val range = array.getJSONArray(index)
            range.getInt(0)..range.getInt(1)
          }
        },
        slowerThanMs = (obj.opt("slowerThanMs") as? Number)?.toDouble(),
        not = obj.optJSONObject("not")?.let { filterFromJson(it) }
      )
    }

    private fun JSONArray.toStringList(): List<String> {
      return List(length()) { index -> getString(index) }
    }
  }
}

private fun NetworkRequestFilterRule.toJson(): JSONObject {
  val json = JSONObject()
  json.put("exclude", exclude)
  json.put("filters", JSONArray(filters.map { it.toJson() }))
  return json
}

private fun NetworkRequestFilter.toJson(): JSONObject {
  val json = JSONObject()
  hosts?.let { json.put("hosts", JSONArray(it)) }
  methods?.let { json.put("methods", JSONArray(it)) }
  failed?.let { json.put("failed", it) }
  statusCodes?.let { ranges ->
    json.put("statusCodes", JSONArray(ranges.map { JSONArray(listOf(it.first, it.last)) }))
  }
  slowerThanMs?.let { json.put("slowerThanMs", it) }
  not?.let { json.put("not", it.toJson()) }
  return json
}
