package expo.modules.video.transport

import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import expo.modules.video.enums.ContentType

/**
 * Describes how `expo-video` loads a source that a [VideoDataSourceProvider]
 * handles, the counterpart of `VideoAssetLoadPlan` on iOS.
 *
 * A plan is created with the [DataSource.Factory] that reads the source. Options
 * are added with the `with…` methods, and any option left unset keeps the
 * default `expo-video` behavior. New options are added as new methods, so
 * existing providers keep compiling and linking.
 */
@OptIn(UnstableApi::class)
class VideoDataSourceLoadPlan private constructor(
  /** The factory Media3 reads the source through. */
  val dataSourceFactory: DataSource.Factory,
  /** The source's effective playback format, or `null` to use the source's own. */
  val reportedContentTypeHint: ContentType?
) {
  constructor(dataSourceFactory: DataSource.Factory) : this(dataSourceFactory, null)

  /**
   * Returns a copy of this plan that reports [contentType] as the source's
   * playback format. Set it when the URI doesn't show the format, for example an
   * HLS playlist served from a custom scheme without an `.m3u8` extension, or
   * when the provider changes the format.
   */
  fun withReportedContentTypeHint(contentType: ContentType): VideoDataSourceLoadPlan =
    VideoDataSourceLoadPlan(dataSourceFactory, contentType)
}
