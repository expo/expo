package expo.modules.image

import com.bumptech.glide.load.Options
import com.bumptech.glide.load.ResourceDecoder
import com.bumptech.glide.load.engine.Resource
import com.bumptech.glide.load.resource.bitmap.DownsampleStrategy
import com.bumptech.glide.load.resource.gif.GifDrawable
import com.bumptech.glide.request.target.Target
import java.nio.ByteBuffer

/**
 * Glide's GIF decoder ignores [DownsampleStrategy] and samples the frames by the requested size.
 * This decoder requests the original size when the strategy is [DownsampleStrategy.NONE],
 * so `allowDownscaling={false}` also applies to GIFs.
 */
internal class GifDownsampleStrategyDecoder(
  private val delegate: ResourceDecoder<ByteBuffer, GifDrawable>
) : ResourceDecoder<ByteBuffer, GifDrawable> {
  override fun handles(source: ByteBuffer, options: Options) = delegate.handles(source, options)

  override fun decode(source: ByteBuffer, width: Int, height: Int, options: Options): Resource<GifDrawable>? {
    if (options.get(DownsampleStrategy.OPTION) === DownsampleStrategy.NONE) {
      return delegate.decode(source, Target.SIZE_ORIGINAL, Target.SIZE_ORIGINAL, options)
    }
    return delegate.decode(source, width, height, options)
  }
}
