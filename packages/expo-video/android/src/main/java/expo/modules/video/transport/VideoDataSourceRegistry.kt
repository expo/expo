package expo.modules.video.transport

import android.content.Context
import expo.modules.video.records.VideoSource

/**
 * Stores and resolves the [VideoDataSourceProvider]s used by `expo-video`, the
 * counterpart of `VideoAssetTransportRegistry` on iOS.
 *
 * Modules register providers at startup. When `expo-video` builds a media
 * source, it asks the providers, by priority, for a [VideoDataSourceLoadPlan];
 * the first one returned is used. Providers are identified by `identifier`:
 * registering one with an existing identifier replaces it in place. When
 * priorities are equal, the earlier registration wins.
 *
 * The built-in cache takes part at [BUILT_IN_CACHE_PRIORITY], as it does on iOS:
 * a source that requests caching is loaded through the cache before providers at
 * that priority or lower are asked.
 */
object VideoDataSourceRegistry {
  /** The priority of `expo-video`'s built-in cache. */
  const val BUILT_IN_CACHE_PRIORITY = -100

  private class Entry(val registrationOrder: Int, var provider: VideoDataSourceProvider)

  private val lock = Any()
  private val entries = ArrayList<Entry>()
  private var nextRegistrationOrder = 0

  /** Registers or replaces a provider. */
  @JvmStatic
  fun registerProvider(provider: VideoDataSourceProvider) {
    synchronized(lock) {
      val existing = entries.firstOrNull { it.provider.identifier == provider.identifier }
      if (existing != null) {
        existing.provider = provider
        return
      }
      entries.add(Entry(nextRegistrationOrder++, provider))
    }
  }

  /** Removes the provider with the matching identifier. */
  @JvmStatic
  fun unregisterProvider(identifier: String) {
    synchronized(lock) {
      entries.removeAll { it.provider.identifier == identifier }
    }
  }

  internal fun resolveLoadPlan(context: Context, videoSource: VideoSource): VideoDataSourceLoadPlan? {
    val descriptor = VideoDataSourceDescriptor.from(videoSource) ?: return null
    return resolveLoadPlan(descriptor, context)
  }

  internal fun resolveLoadPlan(source: VideoDataSourceDescriptor, context: Context): VideoDataSourceLoadPlan? {
    // Providers are asked outside the lock, so one may register or unregister providers.
    val ordered = synchronized(lock) {
      entries.sortedWith(
        compareByDescending<Entry> { it.provider.priority }.thenBy { it.registrationOrder }
      ).map { it.provider }
    }
    for (provider in ordered) {
      if (source.usesCaching && provider.priority <= BUILT_IN_CACHE_PRIORITY) {
        // The built-in cache loads the source.
        return null
      }
      provider.makeLoadPlan(source, context)?.let { return it }
    }
    return null
  }
}
