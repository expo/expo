package expo.modules.observe.shared.utils

import android.util.Log
import expo.modules.observe.shared.TAG
import expo.modules.observe.shared.frames.FrameMetricsRecord
import expo.modules.observe.shared.networkrequests.NetworkRequestSummary

/**
 * Single source of truth for the `expo.*` keys we attach to metrics. Takes
 * typed inputs (`DeviceState`, `NetworkState`, `FrameMetricsRecord`) and
 * produces the flat `Map<String, Any>` map the metric envelope expects.
 *
 * `expo.*` is reserved for the SDK.
 */
internal object MetricParamsBuilder {
  private const val RESERVED_PREFIX = "expo."

  fun build(
    userParams: Map<String, Any>? = null,
    frameMetrics: FrameMetricsRecord? = null,
    deviceState: DeviceState? = null,
    networkState: NetworkState? = null,
    networkRequests: NetworkRequestSummary? = null
  ): Map<String, Any> {
    val params = sanitizeUserParams(userParams).toMutableMap()
    if (frameMetrics != null && frameMetrics.expectedFrames > 0) {
      params["expo.frameRate.slowFrames"] = frameMetrics.slowFrames
      params["expo.frameRate.frozenFrames"] = frameMetrics.frozenFrames
      params["expo.frameRate.totalDelay"] = frameMetrics.freezeTimeMs.toDouble() / 1000.0
    }
    if (deviceState != null) {
      deviceState.lowPowerMode?.let { params["expo.device.lowPowerMode"] = it }
      deviceState.thermalState?.let { params["expo.device.thermalState"] = thermalStateString(it) }
      deviceState.batteryLevel?.let { params["expo.device.batteryLevel"] = it }
      deviceState.batteryCharging?.let { params["expo.device.batteryCharging"] = it }
    }
    if (networkState != null) {
      params["expo.network.connected"] = networkState.connected
      params["expo.network.type"] = networkTransportString(networkState.transport)
      networkState.isExpensive?.let { params["expo.network.isExpensive"] = it }
      // Not `expo.network.isConstrained`: that key carries iOS Low Data Mode, which is per-path,
      // while Data Saver is a process-wide setting. See `NetworkState.dataSaverEnabled`.
      networkState.dataSaverEnabled?.let { params["expo.network.dataSaverEnabled"] = it }
    }
    if (networkRequests != null && !networkRequests.isEmpty) {
      params["expo.network.requests.count"] = networkRequests.count
      params["expo.network.requests.failed"] = networkRequests.failed
      params["expo.network.requests.bytesReceived"] = networkRequests.bytesReceived
      params["expo.network.requests.bytesSent"] = networkRequests.bytesSent
      params["expo.network.requests.totalDuration"] = networkRequests.totalDuration
      networkRequests.slowest?.let { slowest ->
        params["expo.network.requests.slowest.duration"] = slowest.duration
        slowest.host?.let { params["expo.network.requests.slowest.host"] = it }
        slowest.statusCode?.let { params["expo.network.requests.slowest.statusCode"] = it }
        slowest.timeToFirstByte?.let {
          params["expo.network.requests.slowest.timeToFirstByte"] = it
        }
        slowest.bytesReceived?.let { params["expo.network.requests.slowest.bytesReceived"] = it }
      }
      // Omitted rather than zeroed when unavailable: a window of cache hits never measured this, and
      // a 0 would read as "instant" on a dashboard.
      networkRequests.throughputBytesPerSecond?.let {
        params["expo.network.requests.throughputBytesPerSecond"] = it
      }
    }
    return params
  }

  private fun sanitizeUserParams(userParams: Map<String, Any>?): Map<String, Any> {
    if (userParams == null) {
      return emptyMap()
    }
    val reservedKeys = userParams.keys.filter { it.startsWith(RESERVED_PREFIX) }
    if (reservedKeys.isEmpty()) {
      return userParams
    }
    val formattedKeys = reservedKeys.sorted().joinToString(", ") { "`$it`" }
    Log.w(
      TAG,
      "[Expo Observe] Dropped metric params that use the reserved `expo.` namespace: $formattedKeys. Rename these params to keep them."
    )
    return userParams - reservedKeys.toSet()
  }

  private fun thermalStateString(state: ThermalState): String {
    return when (state) {
      ThermalState.NOMINAL -> "nominal"
      ThermalState.FAIR -> "fair"
      ThermalState.SERIOUS -> "serious"
      ThermalState.CRITICAL -> "critical"
      ThermalState.UNKNOWN -> "unknown"
    }
  }

  private fun networkTransportString(transport: NetworkTransport): String {
    return when (transport) {
      NetworkTransport.WIFI -> "wifi"
      NetworkTransport.CELLULAR -> "cellular"
      NetworkTransport.ETHERNET -> "ethernet"
      NetworkTransport.OTHER -> "other"
      NetworkTransport.NONE -> "none"
    }
  }
}
