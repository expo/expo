package expo.modules.video.transport

import android.content.Context

/**
 * Lets external modules customize how `expo-video` loads specific sources on
 * Android, the counterpart of `VideoAssetTransportProvider` on iOS.
 *
 * A provider inspects a [VideoDataSourceDescriptor] and, when it recognizes the
 * source, returns a [VideoDataSourceLoadPlan] with the Media3 `DataSource.Factory`
 * the player reads it through: a custom URI scheme, an authenticated or pinned
 * transport, decryption, or storage the module owns. A source a provider loads
 * doesn't go through `expo-video`'s built-in cache.
 */
interface VideoDataSourceProvider {
  /** A stable identifier used to register, replace, and unregister the provider. */
  val identifier: String

  /**
   * Selection order when several providers match the same source. Higher values
   * take precedence. The built-in cache sits at
   * [VideoDataSourceRegistry.BUILT_IN_CACHE_PRIORITY].
   */
  val priority: Int

  /**
   * The plan to load the source with, or `null` when this provider doesn't
   * handle it. [context] is for building Media3 factories that need one.
   */
  fun makeLoadPlan(source: VideoDataSourceDescriptor, context: Context): VideoDataSourceLoadPlan?
}
